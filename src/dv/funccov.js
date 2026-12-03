'use strict';
/*
 * cocotb-coverage YAML (functional_coverage.yml) -> dashboard bins.
 * One file is one test x seed. CoverPoint and CoverCross bins are merged by name:
 * a bin counts as hit when any run sampled it.
 */
const fs = require('fs');

/** parse one YAML export into points [{name, bins, binHits}] */
function parseFuncYaml(text) {
  const points = [];
  let cur = null;
  let inBins = false;
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    if (!/^\s/.test(line)) {
      cur = { name: line.replace(/:\s*$/, '').trim(), bins: 0, hits: 0, binHits: {} };
      points.push(cur);
      inBins = false;
      continue;
    }
    if (!cur) continue;
    const head = /^\s{2}(\S+):\s*(.*)$/.exec(line);
    if (head) {
      inBins = head[1] === 'bins:_hits';
      if (head[1] === 'size') cur.bins = parseInt(head[2], 10) || 0;
      else if (head[1] === 'coverage') cur.hits = parseInt(head[2], 10) || 0;
      continue;
    }
    if (inBins) {
      const b = /^\s+(.+):\s*(\d+)\s*$/.exec(line);
      if (b) cur.binHits[b[1].trim()] = +b[2];
    }
  }
  const kids = points.filter(p => p.name.includes('.'));
  return (kids.length ? kids : points).filter(p => p.bins || Object.keys(p.binHits).length);
}

/** texts: [yaml]. returns { pct, hits, bins, points, runs } */
function mergeFuncYaml(texts) {
  const by = new Map();
  for (const text of texts || []) {
    for (const p of parseFuncYaml(text)) {
      const g = by.get(p.name) || { name: p.name, bins: 0, hits: 0, binHits: {} };
      g.bins = Math.max(g.bins, p.bins || 0);
      g.hits = Math.max(g.hits, p.hits || 0);
      for (const [k, v] of Object.entries(p.binHits)) g.binHits[k] = (g.binHits[k] || 0) + v;
      by.set(p.name, g);
    }
  }
  const points = [...by.values()].map(g => {
    const keys = Object.keys(g.binHits);
    const bins = g.bins || keys.length;
    const hits = keys.length ? keys.filter(k => g.binHits[k] > 0).length : g.hits;
    return { name: g.name, hits, bins, pct: bins ? Math.round(hits * 10000 / bins) / 100 : null };
  });
  const hits = points.reduce((s, p) => s + p.hits, 0);
  const bins = points.reduce((s, p) => s + p.bins, 0);
  return { pct: bins ? Math.round(hits * 10000 / bins) / 100 : null, hits, bins, points, runs: (texts || []).filter(t => String(t || '').trim()).length };
}

/** read the per-run YAML files copied next to each sim.log */
function fromRuns(runBase, runs) {
  const path = require('path');
  const texts = (runs || []).map(r => {
    const f = path.join(runBase, r.dir, 'functional_coverage.yml');
    return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
  }).filter(Boolean);
  const merged = mergeFuncYaml(texts);
  return merged.bins ? merged : null;
}

module.exports = { parseFuncYaml, mergeFuncYaml, fromRuns };
