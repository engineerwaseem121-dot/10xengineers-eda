'use strict';
/* Thin wrapper around slang, Verilator (--lint-only) and Icarus Verilog (-t null).
 * auto prefers slang, including an OSS CAD Suite install that is not on PATH. */
const cp = require('child_process');
const os = require('os');
const path = require('path');

function run(cmd, args, cwd, timeout = 30000) {
  if (String(cmd).startsWith('ctr:')) {
    // container toolchain: same output, paths inside it are the Linux form of the host paths
    return require('./dv/container').execAsync(cmd.slice(4), args, cwd, timeout + 30000).then(r => ({ err: r.code ? { code: r.code } : null, out: r.out + '\n' + r.err }));
  }
  return new Promise(resolve => {
    cp.execFile(cmd, args, { cwd, timeout, windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ err, out: (stdout || '') + '\n' + (stderr || '') });
    });
  });
}

const availCache = new Map();
async function available(cmd, flag) {
  const k = cmd + ' ' + flag;
  if (!availCache.has(k)) {
    const r = await run(cmd, [flag], undefined, 8000);
    availCache.set(k, !(r.err && (r.err.code === 'ENOENT' || r.err.code === 'EACCES')));
  }
  return availCache.get(k);
}

function samePath(a, b) {
  const n = p => path.resolve(p).replace(/\\/g, '/').toLowerCase();
  return n(a) === n(b) || path.basename(a).toLowerCase() === path.basename(b).toLowerCase();
}

function slangCandidates(cfg) {
  const exe = process.platform === 'win32' ? 'slang.exe' : 'slang';
  const set = [];
  const add = p => { if (p && !set.includes(p)) set.push(p); };
  add(cfg.get('lint.slangPath', 'slang'));
  const yosys = cfg.get('netlist.yosysPath', '');
  if (yosys && yosys !== 'yosys') add(path.join(path.dirname(yosys), exe));
  const home = os.homedir();
  add(path.join(home, '.dvflow', 'tools', 'slang', exe));
  const roots = [
    process.env.OSS_CAD_SUITE && path.join(process.env.OSS_CAD_SUITE, 'bin'),
    path.join(home, 'oss-cad-suite', 'bin'),
    path.join(home, 'Documents', 'oss-cad-suite', 'bin'),
    process.platform === 'win32' ? 'C:\\oss-cad-suite\\bin' : '/opt/oss-cad-suite/bin',
    '/usr/local/oss-cad-suite/bin'
  ];
  roots.forEach(r => { if (r) add(path.join(r, exe)); });
  return set;
}

function parseSlang(out, file, cwd) {
  const items = [];
  const re = /^(.+?):(\d+):(?:(\d+):)?\s*(error|warning|note):\s*(.*?)(?:\s*\[(-W[\w-]+)\])?\s*$/gm;
  let m;
  while ((m = re.exec(out))) {
    if (m[4] === 'note') continue;
    if (!samePath(path.resolve(cwd || '', m[1]), file)) continue;
    items.push({ severity: m[4], code: m[6] || '', line: +m[2] - 1, col: m[3] ? +m[3] - 1 : 0, message: m[5] });
  }
  return items;
}

async function resolveTool(cfg) {
  const tool = cfg.get('lint.tool', 'auto');
  if (tool === 'none') return null;
  const ver = cfg.get('lint.verilatorPath', 'verilator');
  const iv = cfg.get('lint.iverilogPath', 'iverilog');
  if (tool === 'auto' || tool === 'slang') {
    for (const c of slangCandidates(cfg)) {
      if (await available(c, '--version')) return { kind: 'slang', cmd: c };
    }
  }
  if ((tool === 'auto' || tool === 'verilator') && await available(ver, '--version')) return { kind: 'verilator', cmd: ver };
  if (tool === 'auto' || tool === 'iverilog') {
    // Not on PATH: try the standard install folders (the same ones the DV flow checks).
    const dirs = iv !== 'iverilog' ? [] : process.platform === 'win32' ? ['C:\\iverilog\\bin', 'C:\\Program Files\\iverilog\\bin'] : ['/usr/local/bin', '/opt/homebrew/bin'];
    for (const c of [iv].concat(dirs.map(d => path.join(d, process.platform === 'win32' ? 'iverilog.exe' : 'iverilog')))) {
      if (await available(c, '-V')) return { kind: 'iverilog', cmd: c };
    }
  }
  if (tool === 'slang') return { kind: 'missing', cmd: cfg.get('lint.slangPath', 'slang') };
  return tool === 'auto' ? null : { kind: 'missing', cmd: tool === 'verilator' ? ver : iv };
}

async function lintFile(file, cfg) {
  let tool = await resolveTool(cfg);
  // nothing installed locally: lint with Verilator from the container toolchain (when set up and the file is mounted)
  const want = cfg.get('lint.tool', 'auto');
  if (!tool || tool.kind === 'missing') {
    try {
      const ct = require('./dv/container');
      if (ct.canRun([file])) {
        if ((want === 'auto' || want === 'slang') && await available('ctr:slang', '--version')) tool = { kind: 'slang', cmd: 'ctr:slang' };
        else if (want === 'auto' || want === 'verilator') tool = { kind: 'verilator', cmd: 'ctr:verilator' };
      }
    } catch (e) { /* keep the local result */ }
  }
  if (!tool) return { tool: null, items: [] };
  if (tool.kind === 'missing') return { tool: tool.cmd, missing: true, items: [] };
  const dir = path.dirname(file);
  const extra = cfg.get('lint.extraArgs', []) || [];
  const items = [];
  if (tool.kind === 'slang') {
    // use the project's file list when there is one, so packages / includes / other modules resolve
    const fs = require('fs');
    let flist = null;
    for (let d = dir, k = 0; k < 4 && !flist; k++, d = path.dirname(d)) for (const n of ['files.f', 'src_files.list']) if (fs.existsSync(path.join(d, n))) { flist = path.join(d, n); break; }
    const args = flist ? ['-f', flist, '--ignore-unknown-modules', ...extra] : ['--ignore-unknown-modules', '-I', dir, ...extra, file];
    const cwd = flist ? path.dirname(flist) : dir;
    const r = await run(tool.cmd, args, cwd);
    return { tool: 'slang', items: parseSlang(r.out, file, cwd) };
  }
  if (tool.kind === 'verilator') {
    const r = await run(tool.cmd, ['--lint-only', '-Wno-fatal', '--bbox-unsup', '-I' + dir, ...extra, file], dir);
    const re = /^%(Error|Warning)(?:-([A-Z0-9_]+))?:\s*(.+?):(\d+):(?:(\d+):)?\s*(.*)$/gm;
    let m;
    while ((m = re.exec(r.out))) {
      if (!samePath(m[3], file)) continue;
      items.push({ severity: m[1] === 'Error' ? 'error' : 'warning', code: m[2] || '', line: +m[4] - 1, col: m[5] ? +m[5] - 1 : 0, message: m[6] });
    }
  } else {
    // Icarus cannot parse verification-only SystemVerilog (UVM, classes, concurrent SVA, clocking blocks, covergroups).
    // Linting such a file with it gives only false errors, so skip it and say why.
    const src = require('fs').readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
    const unsup = /`uvm_|`include\s+"uvm|\bimport\s+uvm_pkg\b/.test(src) ? 'UVM'
      : /\b(assert|assume|cover|restrict)\s+property\b|^\s*(property|sequence)\s+\w+/m.test(src) ? 'concurrent SVA'
      : /\bclass\s+\w+/.test(src) ? 'classes'
      : /\bclocking\b|\bcovergroup\b|\bmodport\b/.test(src) ? 'interfaces/clocking/covergroups' : null;
    if (unsup) return { tool: tool.kind, items: [], skipped: `Icarus Verilog cannot parse ${unsup}; lint this file with slang, Verilator or Questa instead` };
    const r = await run(tool.cmd, ['-g2012', '-t', 'null', '-I', dir, ...extra, file], dir);
    const re = /^(.+?):(\d+):\s*(?:(error|warning|sorry):\s*)?(.*)$/gim;
    let m;
    while ((m = re.exec(r.out))) {
      if (!samePath(m[1], file)) continue;
      // modules defined in other files are not a defect of this file
      if (/Unknown module type/i.test(m[4] || '')) continue;
      const sev = (m[3] || '').toLowerCase() === 'warning' ? 'warning' : 'error';
      items.push({ severity: sev, code: '', line: +m[2] - 1, col: 0, message: m[4] || 'error' });
    }
  }
  return { tool: tool.kind, items };
}

module.exports = { lintFile, parseSlang, slangCandidates, resolveTool };
