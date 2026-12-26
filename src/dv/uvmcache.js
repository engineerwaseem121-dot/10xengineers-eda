'use strict';
/* Reuse a compiled UVM library / Verilator binary when the sources and flags have not changed. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

function hashFiles(files) {
  const h = crypto.createHash('sha1');
  for (const f of files) {
    h.update(f);
    try { h.update(fs.readFileSync(f)); } catch (e) { h.update('missing'); }
  }
  return h.digest('hex').slice(0, 16);
}

function listSources(root, uvmDir) {
  const out = [];
  const walk = d => {
    if (!fs.existsSync(d)) return;
    for (const n of fs.readdirSync(d)) {
      const p = path.join(d, n);
      const st = fs.statSync(p);
      if (st.isDirectory() && n !== 'out' && n !== 'sim' && n[0] !== '.') walk(p);
      else if (/\.(sv|svh|v|vh|f)$/i.test(n)) out.push(p);
    }
  };
  walk(uvmDir);
  walk(path.join(root, 'design'));
  return out.sort();
}

function cacheRoot() {
  return path.join(os.homedir(), '.dvflow', 'cache', 'uvm');
}

function key(root, uvmDir, simId, extra) {
  return hashFiles(listSources(root, uvmDir).concat([simId, extra || '']));
}

function dirFor(k) {
  return path.join(cacheRoot(), k);
}

function hit(k, marker) {
  const d = dirFor(k);
  return fs.existsSync(path.join(d, marker || 'READY'));
}

function save(k, fromDir, marker) {
  const d = dirFor(k);
  fs.mkdirSync(d, { recursive: true });
  copyDir(fromDir, d);
  fs.writeFileSync(path.join(d, marker || 'READY'), new Date().toISOString() + '\n');
  return d;
}

function restore(k, toDir) {
  const d = dirFor(k);
  if (!fs.existsSync(d)) return false;
  fs.mkdirSync(toDir, { recursive: true });
  copyDir(d, toDir);
  return true;
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const n of fs.readdirSync(src)) {
    if (n === 'READY') continue;
    const a = path.join(src, n), b = path.join(dst, n);
    const st = fs.statSync(a);
    if (st.isDirectory()) copyDir(a, b);
    else fs.copyFileSync(a, b);
  }
}

module.exports = { key, hit, save, restore, dirFor, cacheRoot, hashFiles };
