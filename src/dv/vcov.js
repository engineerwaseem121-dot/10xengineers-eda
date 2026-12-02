'use strict';
/*
 * Verilator code coverage: merge each run's coverage.dat, report line / branch / toggle coverage of the DUT files,
 * list the uncovered DUT lines, and write LCOV (merged.info) for the editor's coverage highlighting.
 * coverage.dat records:  C '<\x01key\x02value ...>' <count>   (f = file, l = line, page = v_line/v_branch/v_toggle/...)
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const TYPES = [['v_line', 'Lines'], ['v_branch', 'Branches'], ['v_expr', 'Expressions'], ['v_toggle', 'Toggles'], ['v_user', 'User cover points']];

function runTool(cmd, args, cwd, container) {
  let c = cmd, a = args, w = cwd;
  if (String(cmd).startsWith('ctr:') || container) {
    const x = require('./container').wrap({ cmd, args, cwd, container: true });
    c = x.cmd; a = x.args; w = x.cwd;
  }
  const r = cp.spawnSync(c, a, { cwd: w, encoding: 'utf8', windowsHide: true, timeout: 300000, maxBuffer: 64 * 1024 * 1024 });
  return { code: r.error ? -1 : r.status, out: (r.stdout || '') + (r.stderr || ''), error: r.error ? r.error.message : null };
}

/** parse a coverage.dat into points [{file, line, page, comment, hier, count}] */
function parseDat(text) {
  const pts = [];
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^C '(.*)' (\d+)\s*$/.exec(line);
    if (!m) continue;
    const kv = {};
    for (const part of m[1].split('\x01')) { const i = part.indexOf('\x02'); if (i > 0) kv[part.slice(0, i)] = part.slice(i + 1); }
    const page = kv.page || '';
    pts.push({ file: kv.f || '', line: +(kv.l || 0), page: page.split('/')[0], group: page.includes('/') ? page.split('/').slice(1).join('/') : '', comment: kv.o || '', hier: kv.h || '', bin: kv.bin || kv.B || '', type: kv.t || kv.type || '', count: +m[2] });
  }
  return pts;
}

const isDutFile = (f, dutFiles) => { const b = path.basename(String(f).replace(/\\/g, '/')).toLowerCase(); return dutFiles.some(d => path.basename(String(d).replace(/\\/g, '/')).toLowerCase() === b); };

/** A covergroup / coverpoint / cross bin written by Verilator >= 5.050 (page v_funccov, or t=funccov). */
function isCovergroup(p) { return p.page === 'v_funccov' || p.page === 'v_covergroup' || p.type === 'funccov' || p.type === 'covergroup'; }

/**
 * Covergroup bins from a parsed coverage.dat. One record is one bin; a bin is hit when its count is > 0.
 * returns the qcov covergroups shape: { pct, metrics, groups, bins }
 */
function covergroupsOf(pts) {
  const raw = (pts || []).filter(isCovergroup);
  if (!raw.length) return { pct: null, metrics: [], groups: [], bins: null };
  const withBin = raw.filter(p => p.bin);
  const use = withBin.length ? withBin : raw;
  const groups = new Map();
  for (const p of use) {
    const name = p.group || String(p.hier || '').split('.')[0] || 'covergroup';
    const g = groups.get(name) || { name, bins: 0, hits: 0 };
    g.bins++;
    if (p.count > 0) g.hits++;
    groups.set(name, g);
  }
  const list = [...groups.values()].map(g => ({ name: g.name, pct: g.bins ? Math.round(g.hits * 10000 / g.bins) / 100 : null }));
  const total = use.length, hit = use.filter(p => p.count > 0).length;
  return { pct: Math.round(hit * 10000 / total) / 100, metrics: [{ metric: 'Covergroup bins', bins: total, hits: hit, pct: Math.round(hit * 10000 / total) / 100 }], groups: list, bins: { hit, total } };
}

/**
 * o: { tool: path or 'ctr:verilator_coverage', container, dats: [abs], outDir, dutFiles: [paths], root, log }
 * returns the same shape as qcov.collect: { state, code: {pct, metrics}, covergroups, uncovered, files, runs, scope }
 */
function collect(o) {
  const log = o.log || (() => {});
  const dats = (o.dats || []).filter(f => fs.existsSync(f));
  if (!dats.length) return { state: 'none', message: 'no coverage.dat was written (the runs did not finish, or the build had no --coverage)' };
  if (!o.tool) return { state: 'error', message: 'verilator_coverage not found next to verilator' };
  fs.mkdirSync(o.outDir, { recursive: true });
  const merged = path.join(o.outDir, 'merged.dat'), info = path.join(o.outDir, 'merged.info');
  const m = runTool(o.tool, ['--write', merged, '--write-info', info, ...dats], o.outDir, o.container);
  fs.writeFileSync(path.join(o.outDir, 'verilator_coverage.log'), m.out || m.error || '');
  if (m.code !== 0 || !fs.existsSync(merged)) return { state: 'error', message: 'verilator_coverage failed: ' + ((m.out || m.error || '').split('\n').find(Boolean) || 'exit ' + m.code) };
  const annotate = path.join(o.outDir, 'annotated');
  runTool(o.tool, ['--annotate', annotate, '--annotate-min', '1', merged], o.outDir, o.container);
  const all = parseDat(fs.readFileSync(merged, 'utf8'));
  const covergroups = covergroupsOf(all);
  const pts = all.filter(p => isDutFile(p.file, o.dutFiles || []) && !isCovergroup(p));
  if (!pts.length && covergroups.pct == null) return { state: 'error', message: 'the merged coverage has no points in the DUT files and no covergroup bins' };
  const metrics = TYPES.map(([page, label]) => {
    const ps = pts.filter(p => p.page === page);
    const hits = ps.filter(p => p.count > 0).length;
    return { metric: label, bins: ps.length, hits, pct: ps.length ? Math.round(hits * 10000 / ps.length) / 100 : null };
  }).filter(x => x.bins);
  const bins = metrics.reduce((s, x) => s + x.bins, 0), hits = metrics.reduce((s, x) => s + x.hits, 0);
  // uncovered DUT lines (one entry per file:line, listing what was missed there)
  const miss = new Map();
  for (const p of pts.filter(q => q.count === 0)) {
    const k = path.basename(p.file) + ':' + p.line;
    const e = miss.get(k) || { file: path.basename(p.file), line: p.line, what: [] };
    const label = (TYPES.find(t => t[0] === p.page) || [0, p.page])[1].replace(/s$/, '').toLowerCase();
    const w = label + (p.comment && p.page !== 'v_line' ? ' ' + p.comment : '');
    if (!e.what.includes(w) && e.what.length < 4) e.what.push(w);
    miss.set(k, e);
  }
  const uncovered = [...miss.values()].sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line).slice(0, 60);
  // the DUT file path relative to the project, so the dashboard can link straight to the line
  const rels = (o.dutFiles || []).map(f => String(f).replace(/\\/g, '/'));
  uncovered.forEach(u => { u.src = rels.find(r => path.basename(r).toLowerCase() === u.file.toLowerCase()) || u.file; });
  const codePct = bins ? Math.round(hits * 10000 / bins) / 100 : null;
  const summary = [`Verilator coverage — DUT files: ${pts.length ? [...new Set(pts.map(p => path.basename(p.file)))].join(', ') : '(none)'}`, `merged ${dats.length} run(s)`, '']
    .concat(metrics.map(x => `${x.metric.padEnd(18)} ${String(x.hits).padStart(6)} / ${String(x.bins).padEnd(6)} ${x.pct}%`))
    .concat(bins ? ['', `Code total         ${hits} / ${bins}  ${codePct}%`] : ['', 'Code total         no DUT points'])
    .concat(covergroups.pct == null ? [] : ['', `Covergroup bins    ${covergroups.bins.hit} / ${covergroups.bins.total}  ${covergroups.pct}%`])
    .concat(['', 'Uncovered DUT lines:'])
    .concat(uncovered.map(u => `  ${u.file}:${u.line}  ${u.what.join('; ')}`));
  fs.writeFileSync(path.join(o.outDir, 'summary.txt'), summary.join('\n') + '\n');
  const res = {
    state: 'reported', scope: pts.length ? 'DUT files: ' + [...new Set(pts.map(p => path.basename(p.file)))].join(', ') : 'no DUT code points',
    message: pts.length ? '' : 'no code-coverage points in the DUT files',
    code: { pct: codePct, metrics }, covergroups, uncovered,
    files: { summary: path.join(o.outDir, 'summary.txt'), details: fs.existsSync(annotate) ? annotate : null, lcov: fs.existsSync(info) ? info : null, merged, html: null },
    runs: dats.length
  };
  log(`[coverage] Verilator: merged ${dats.length} run(s) · code ${res.code.pct == null ? 'n/a' : res.code.pct + '%'} (${res.scope}) · covergroups ${covergroups.pct == null ? 'n/a' : covergroups.pct + '%'} · ${uncovered.length} uncovered DUT line(s)`);
  metrics.forEach(x => log(`           ${x.metric.padEnd(18)} ${String(x.hits).padStart(5)}/${String(x.bins).padEnd(5)} ${x.pct}%`));
  return res;
}

module.exports = { collect, parseDat, covergroupsOf, isCovergroup };
