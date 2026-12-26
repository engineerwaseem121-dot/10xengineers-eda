'use strict';
/* Find the commit where a DV test started failing. Uses git bisect run. */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

function git(root, args) {
  const r = cp.spawnSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true });
  return { code: r.status, out: ((r.stdout || '') + (r.stderr || '')).trim() };
}

function isRepo(root) {
  return git(root, ['rev-parse', '--is-inside-work-tree']).code === 0;
}

/**
 * o: { test, seed, sim, good, bad, log }
 * Runs `git bisect` and at each step `dvflow run --test <test>`.
 * Exit 0 from the test means the commit is good.
 */
function run(root, o) {
  o = o || {};
  const log = o.log || (() => {});
  if (!isRepo(root)) throw Object.assign(new Error('git bisect needs a git repository'), { exitCode: 3 });
  const test = o.test || 'smoke';
  const seed = o.seed || 1;
  const sim = o.sim || 'icarus';
  const bad = o.bad || 'HEAD';
  const good = o.good;
  if (!good) throw Object.assign(new Error('git bisect needs --good <commit> (a revision where the test passed)'), { exitCode: 3 });
  const cli = path.join(__dirname, 'cli.js');
  const script = path.join(root, '.dvflow-bisect-run.js');
  fs.writeFileSync(script, `const {spawnSync}=require('child_process');
const r=spawnSync(process.execPath,[${JSON.stringify(cli)},'run','--test',${JSON.stringify(test)},'--seed',${JSON.stringify(String(seed))},'--sim',${JSON.stringify(sim)},'--root',${JSON.stringify(root)}],{stdio:'inherit'});
process.exit(r.status==null?125:r.status);
`);
  log(`== git bisect: test ${test} seed ${seed}  good ${good}  bad ${bad}`);
  let r = git(root, ['bisect', 'start']);
  if (r.code) throw new Error(r.out);
  r = git(root, ['bisect', 'bad', bad]);
  if (r.code) { git(root, ['bisect', 'reset']); throw new Error(r.out); }
  r = git(root, ['bisect', 'good', good]);
  if (r.code) { git(root, ['bisect', 'reset']); throw new Error(r.out); }
  r = git(root, ['bisect', 'run', process.execPath, script]);
  const summary = r.out;
  git(root, ['bisect', 'reset']);
  try { fs.unlinkSync(script); } catch (e) { /* keep */ }
  const first = (/([0-9a-f]{7,40}) is the first bad commit/i.exec(summary) || [])[1] || null;
  log(summary);
  return { firstBad: first, log: summary, exitCode: first ? 1 : (r.code || 0) };
}

module.exports = { run, isRepo };
