'use strict';
/*
 * SystemVerilog port reader backed by slang.
 * Resolves packages, packed structs, typedefs and interface / modport ports into
 * the same { name, dir, width, range } shape the rest of the DV flow already uses.
 * Falls back to nothing: callers keep the regex parser when slang is missing.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');

const IS_WIN = process.platform === 'win32';
const EXE = IS_WIN ? 'slang.exe' : 'slang';

function candidates() {
  const home = os.homedir();
  const out = [];
  const add = p => { if (p && !out.includes(p)) out.push(p); };
  add(process.env.SLANG_BIN);
  add(path.join(home, '.dvflow', 'tools', 'slang', EXE));
  add(EXE);
  if (process.env.OSS_CAD_SUITE) add(path.join(process.env.OSS_CAD_SUITE, 'bin', EXE));
  add(path.join(home, 'oss-cad-suite', 'bin', EXE));
  add(IS_WIN ? 'C:\\oss-cad-suite\\bin\\slang.exe' : '/opt/oss-cad-suite/bin/slang');
  return out;
}

function findSlang() {
  for (const c of candidates()) {
    try {
      if (c === EXE || fs.existsSync(c)) {
        const r = cp.spawnSync(c, ['--version'], { encoding: 'utf8', timeout: 8000, windowsHide: true });
        if (r.status === 0 || /slang version/i.test((r.stdout || '') + (r.stderr || ''))) return c;
      }
    } catch (e) { /* next */ }
  }
  return null;
}

function runSlang(bin, args, cwd) {
  const r = cp.spawnSync(bin, args, { cwd, encoding: 'utf8', timeout: 60000, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || ''), error: r.error ? r.error.message : null };
}

function indexAst(ast) {
  const byAddr = new Map();
  const walk = n => {
    if (!n || typeof n !== 'object') return;
    if (n.addr != null) byAddr.set(String(n.addr), n);
    for (const v of Object.values(n)) {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') walk(v);
    }
  };
  walk(ast);
  return byAddr;
}

function resolveType(t, byAddr) {
  if (!t) return null;
  if (typeof t === 'string') {
    const addr = t.split(/\s+/)[0];
    return resolveType(byAddr.get(addr), byAddr);
  }
  if (t.kind === 'TypeAlias' || t.kind === 'TypeAliasType') return resolveType(t.target, byAddr);
  return t;
}

function typeWidth(t, byAddr) {
  t = resolveType(t, byAddr);
  if (!t) return null;
  if (t.kind === 'ScalarType') return 1;
  if (t.kind === 'PredefinedIntegerType') return t.bitWidth || ({ int: 32, integer: 32, byte: 8, shortint: 16, longint: 64, bit: 1, logic: 1, reg: 1 }[t.name] || 1);
  if (t.kind === 'PackedArrayType') {
    const m = /\[\s*(-?\d+)\s*:\s*(-?\d+)\s*\]/.exec(t.range || '');
    const ew = typeWidth(t.elementType, byAddr);
    if (!m || ew == null) return null;
    return (Math.abs(+m[1] - +m[2]) + 1) * ew;
  }
  if (t.kind === 'PackedStructType' || t.kind === 'PackedUnionType') {
    let w = 0;
    for (const f of t.members || []) {
      const fw = typeWidth(f.type, byAddr);
      if (fw == null) return null;
      w = t.kind === 'PackedUnionType' ? Math.max(w, fw) : w + fw;
    }
    return w || null;
  }
  return null;
}

function typeRange(width) {
  return width && width > 1 ? `[${width - 1}:0]` : '';
}

function dirOf(d) {
  const s = String(d || '').toLowerCase();
  if (s === 'out' || s === 'output') return 'output';
  if (s === 'inout') return 'inout';
  if (s === 'ref') return 'ref';
  return 'input';
}

function topInstance(ast, top) {
  const members = (ast.design && ast.design.members) || [];
  return members.find(m => m.kind === 'Instance' && (!top || m.name === top)) || members.find(m => m.kind === 'Instance');
}

function portsFromInstance(inst, byAddr) {
  const ports = [];
  const ifaces = [];
  for (const m of (inst.body && inst.body.members) || []) {
    if (m.kind === 'Port') {
      const width = typeWidth(m.type, byAddr);
      const resolved = resolveType(m.type, byAddr);
      ports.push({
        dir: dirOf(m.direction),
        type: resolved && resolved.kind === 'PackedStructType' ? 'struct' : 'logic',
        name: m.name,
        width: width == null ? 1 : width,
        range: typeRange(width),
        signed: !!(resolved && resolved.isSigned),
        unpacked: '',
        struct: resolved && resolved.kind === 'PackedStructType' ? (resolved.members || []).map(f => f.name) : undefined
      });
    } else if (m.kind === 'InterfacePort') {
      ifaces.push({ name: m.name, def: m.interfaceDef, modport: m.modport || '' });
    }
  }
  return { ports, ifaces };
}

function flattenIfaces(bin, files, top, ifaces, cwd, ports) {
  if (!ifaces.length) return [];
  const wrap = path.join(cwd, 'slang_iface_wrap.sv');
  const decls = [
    ...(ports || []).map(p => `  logic ${p.width > 1 ? `[${p.width - 1}:0] ` : ''}${p.name};`),
    ...ifaces.map(i => `  ${i.def} ${i.name}();`)
  ].join('\n');
  fs.writeFileSync(wrap, `module slang_iface_wrap;\n${decls}\n  ${top} u(.*);\nendmodule\n`);
  const json = path.join(cwd, 'iface.json');
  const r = runSlang(bin, [...files, wrap, '--top', 'slang_iface_wrap', '--ast-json', json, '--ast-json-detailed-types', '--allow-toplevel-iface-ports'], cwd);
  if (r.code !== 0 || !fs.existsSync(json)) return ifaces.map(i => Object.assign({}, i, { signals: [], error: r.out.split(/\r?\n/).filter(Boolean).slice(-4).join(' ') }));
  const ast = JSON.parse(fs.readFileSync(json, 'utf8'));
  const byAddr = indexAst(ast);
  const wrapInst = topInstance(ast, 'slang_iface_wrap');
  const flat = [];
  for (const iface of ifaces) {
    const inst = ((wrapInst && wrapInst.body && wrapInst.body.members) || []).find(m => m.kind === 'Instance' && m.name === iface.name);
    const body = (inst && inst.body && inst.body.members) || [];
    const mp = body.find(m => m.kind === 'Modport' && (!iface.modport || m.name === iface.modport));
    const signals = [];
    if (mp) {
      for (const p of mp.members || []) {
        const width = typeWidth(p.type, byAddr);
        signals.push({ dir: dirOf(p.direction), type: 'logic', name: p.name, width: width == null ? 1 : width, range: typeRange(width), iface: iface.name, signed: false, unpacked: '' });
      }
    } else {
      for (const p of body.filter(m => m.kind === 'Variable' || m.kind === 'Port' || m.kind === 'Net')) {
        if (p.name === 'clk' || /clk|clock/i.test(p.name)) continue;
        const width = typeWidth(p.type, byAddr);
        signals.push({ dir: 'input', type: 'logic', name: p.name, width: width == null ? 1 : width, range: typeRange(width), iface: iface.name, signed: false, unpacked: '' });
      }
    }
    iface.signals = signals;
    flat.push(...signals);
  }
  return flat;
}

/**
 * Parse DUT ports with slang.
 * files: absolute source paths. top: module name.
 * returns { name, params, paramValues, ports, ifaces, source:'slang' } or null if slang cannot run.
 */
function parseDut(files, top, opts) {
  opts = opts || {};
  const bin = opts.slang || findSlang();
  if (!bin) return null;
  const srcs = (files || []).filter(f => f && fs.existsSync(f));
  if (!srcs.length || !top) return null;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'slang-dut-'));
  try {
    const json = path.join(tmp, 'dut.json');
    const r = runSlang(bin, [...srcs, '--top', top, '--ast-json', json, '--ast-json-detailed-types', '--allow-toplevel-iface-ports'], path.dirname(srcs[0]));
    if (r.code !== 0 || !fs.existsSync(json)) return { error: (r.out || r.error || 'slang failed').split(/\r?\n/).filter(Boolean).slice(-6).join('\n'), source: 'slang' };
    const ast = JSON.parse(fs.readFileSync(json, 'utf8'));
    const byAddr = indexAst(ast);
    const inst = topInstance(ast, top);
    if (!inst) return { error: `slang did not elaborate top '${top}'`, source: 'slang' };
    const { ports, ifaces } = portsFromInstance(inst, byAddr);
    const flat = flattenIfaces(bin, srcs, top, ifaces, tmp, ports);
    const params = [];
    const paramValues = {};
    for (const m of (inst.body && inst.body.members) || []) {
      if (m.kind === 'Parameter' && !m.isLocal) {
        params.push({ name: m.name, value: m.value != null ? String(m.value) : '', expr: m.value != null ? String(m.value) : '' });
        const n = Number(m.value);
        if (Number.isFinite(n)) paramValues[m.name] = n;
      }
    }
    return { name: top, params, paramValues, origPorts: ports.concat(ifaces.map(i => ({ dir: 'interface', type: i.def, name: i.name, width: null, range: '', modport: i.modport }))), ports: ports.concat(flat), ifaces, source: 'slang', slang: bin };
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* keep */ }
  }
}

function parseFile(file, top) {
  return parseDut([path.resolve(file)], top);
}

module.exports = { findSlang, parseDut, parseFile, typeWidth, candidates };
