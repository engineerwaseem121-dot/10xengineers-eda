'use strict';
/* Merge functional bins and Verilator coverage.dat across runs, and rank tests by unique bins hit. */
const fs = require('fs');
const path = require('path');

function readJson(f) {
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; }
}

function runDirs(root) {
  const dir = path.join(root, 'runs');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).map(n => path.join(dir, n)).filter(d => fs.statSync(d).isDirectory());
}

function binsOf(runDir) {
  const res = readJson(path.join(runDir, 'results.json')) || readJson(path.join(runDir, 'uvm_results.json'));
  if (res && Array.isArray(res.bins)) return res.bins.map(b => ({ id: b.id, hits: b.hits || 0, contributors: b.contributors || [] }));
  if (res && Array.isArray(res.runs)) {
    const map = {};
    for (const r of res.runs) {
      const bins = r.bins || (r.parsed && r.parsed.bins) || {};
      for (const [id, hits] of Object.entries(bins)) {
        map[id] = map[id] || { id, hits: 0, contributors: [] };
        map[id].hits += hits;
        if (hits) map[id].contributors.push({ test: r.test, seed: r.seed, hits });
      }
    }
    return Object.values(map);
  }
  return [];
}

function merge(root) {
  const merged = {};
  const tests = {};
  const runs = [];
  for (const d of runDirs(root)) {
    const bins = binsOf(d);
    if (!bins.length) continue;
    runs.push(path.basename(d));
    for (const b of bins) {
      merged[b.id] = merged[b.id] || { id: b.id, hits: 0, runs: [] };
      merged[b.id].hits += b.hits;
      if (b.hits) merged[b.id].runs.push(path.basename(d));
      for (const c of b.contributors || []) {
        tests[c.test] = tests[c.test] || { test: c.test, hits: 0, bins: new Set() };
        tests[c.test].hits += c.hits;
        if (c.hits) tests[c.test].bins.add(b.id);
      }
    }
  }
  const ranking = Object.values(tests).map(t => ({ test: t.test, hits: t.hits, uniqueBins: t.bins.size, bins: [...t.bins] }))
    .sort((a, b) => b.uniqueBins - a.uniqueBins || b.hits - a.hits);
  const list = Object.values(merged);
  const hit = list.filter(b => b.hits > 0).length;
  return { runs, bins: list, hit, total: list.length, pct: list.length ? Math.round(hit * 10000 / list.length) / 100 : null, ranking, best: ranking[0] || null };
}

function write(root, outDir) {
  const m = merge(root);
  const dir = outDir || path.join(root, 'runs', 'coverage-merge');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'merge.json'), JSON.stringify(m, null, 2));
  const lines = [`merged ${m.runs.length} run(s): ${m.hit}/${m.total} bins (${m.pct == null ? 'n/a' : m.pct + '%'})`, 'test ranking (unique bins):'];
  m.ranking.forEach((t, i) => lines.push(`  ${i + 1}. ${t.test}  unique=${t.uniqueBins}  hits=${t.hits}`));
  fs.writeFileSync(path.join(dir, 'merge.txt'), lines.join('\n') + '\n');
  return Object.assign(m, { dir, report: path.join(dir, 'merge.txt') });
}

module.exports = { merge, write, binsOf };
