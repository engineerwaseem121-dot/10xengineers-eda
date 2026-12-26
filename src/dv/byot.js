'use strict';
/*
 * Bring your own testbench.
 * Reads dvflow.byot.json (or the path given) and runs the project's own compile/run commands.
 * Does not move files and does not require a generated bench.
 *
 * {
 *   "compile": "make compile",
 *   "run": "make run TEST={test} SEED={seed}",
 *   "tests": ["smoke", "random"],
 *   "seeds": [1, 2],
 *   "pass": "TEST PASSED|UVM_ERROR :\\s+0",
 *   "fail": "TEST FAILED|UVM_FATAL|UVM_ERROR :\\s+[1-9]",
 *   "cwd": ".",
 *   "parallel": 2
 * }
 */
const fs = require('fs');
const path = require('path');
const runner = require('./runner');
const sim = require('./sim');

const FILE = 'dvflow.byot.json';

function load(root, file) {
  const p = path.resolve(root, file || FILE);
  if (!fs.existsSync(p)) throw Object.assign(new Error(`${path.basename(p)} not found. Write compile/run commands, tests, seeds, and pass/fail patterns.`), { exitCode: 3 });
  const cfg = JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
  if (!cfg.run) throw Object.assign(new Error(`${path.basename(p)} needs a "run" command with optional {test} and {seed}.`), { exitCode: 3 });
  cfg.tests = cfg.tests && cfg.tests.length ? cfg.tests : ['default'];
  cfg.seeds = (cfg.seeds && cfg.seeds.length ? cfg.seeds : [1]).map(Number);
  cfg.cwd = cfg.cwd || '.';
  cfg.pass = cfg.pass || 'TEST PASSED|DVFLOW_RESULT PASS|UVM_ERROR\\s*:\\s*0';
  cfg.fail = cfg.fail || 'TEST FAILED|DVFLOW_RESULT FAIL|UVM_FATAL|UVM_ERROR\\s*:\\s*[1-9]';
  return { path: p, cfg };
}

function fill(cmd, test, seed) {
  return String(cmd).replace(/\{test\}/g, test).replace(/\{seed\}/g, String(seed));
}

function verdict(text, code, cfg) {
  const fail = new RegExp(cfg.fail, 'i');
  const pass = new RegExp(cfg.pass, 'i');
  if (fail.test(text)) return { status: 'FAIL', why: (text.split(/\r?\n/).find(l => fail.test(l)) || 'fail pattern matched').trim() };
  if (pass.test(text) && code === 0) return { status: 'PASS', why: 'pass pattern matched' };
  if (code !== 0) return { status: 'FAIL', why: `exit code ${code}` };
  return { status: 'NOT CHECKED', why: 'neither the pass nor the fail pattern matched' };
}

function shellCmd(line, cwd) {
  const win = process.platform === 'win32';
  return { cmd: win ? 'cmd.exe' : 'sh', args: win ? ['/d', '/s', '/c', line] : ['-c', line], cwd };
}

async function run(root, o) {
  o = o || {};
  const log = o.log || (() => {});
  const { cfg } = load(root, o.file);
  const cwd = path.resolve(root, cfg.cwd);
  const t0 = Date.now();
  let runId = `${runner.nowId()}-byot`;
  { const base = runId; let k = 2; while (fs.existsSync(path.join(root, 'runs', runId))) runId = `${base}-${k++}`; }
  const runBase = path.join(root, 'runs', runId);
  fs.mkdirSync(runBase, { recursive: true });
  log(`== existing testbench ${runId}: ${cfg.tests.join(', ')} x seeds [${cfg.seeds.join(', ')}]`);

  if (cfg.compile) {
    const blog = path.join(runBase, 'compile.log');
    log(`[build] ${cfg.compile}`);
    const r = await runner.runProc(shellCmd(cfg.compile, cwd), blog, (o.buildTimeoutS || 1800) * 1000, o.token, process.env, 'byot');
    if (r.code !== 0) {
      log(`[build] FAILED (exit ${r.code})  log: ${blog}`);
      return { runId, exitCode: 2, results: cfg.tests.flatMap(t => cfg.seeds.map(seed => ({ test: t, seed, status: 'ERROR', why: 'compile failed' }))) };
    }
    log('[build] ok');
  }

  const jobs = [];
  for (const t of cfg.tests) for (const seed of cfg.seeds) jobs.push({ test: t, seed });
  const nJobs = runner.jobCount({ parallel: o.parallel || cfg.parallel }, false);
  const results = await runner.mapPool(jobs, nJobs, async ({ test, seed }) => {
    if (o.token && o.token.isCancellationRequested) return { test, seed, status: 'INCOMPLETE', why: 'cancelled' };
    const rd = path.join(runBase, test, String(seed));
    fs.mkdirSync(rd, { recursive: true });
    const line = fill(cfg.run, test, seed);
    const lf = path.join(rd, 'sim.log');
    const r = await runner.runProc(shellCmd(line, cwd), lf, (o.timeoutS || 300) * 1000, o.token, process.env, 'byot');
    const text = fs.existsSync(lf) ? fs.readFileSync(lf, 'utf8') : '';
    const v = r.killedBy === 'timeout' ? { status: 'TIMEOUT', why: 'simulation timed out' } : verdict(text, r.code, cfg);
    log(`[${v.status.padEnd(12)}] ${test} seed=${seed} ${v.status === 'PASS' ? '' : '— ' + v.why}`);
    return { test, seed, status: v.status, why: v.why, log: lf, ms: r.ms, command: line };
  });

  const pass = results.filter(r => r.status === 'PASS').length;
  const bad = results.some(r => ['FAIL', 'TIMEOUT', 'NOT CHECKED'].includes(r.status));
  const exitCode = pass === results.length ? 0 : bad ? 1 : 2;
  const dummyCfg = { dut: { top: cfg.dut || path.basename(root) }, template: 'byot', tests: cfg.tests, options: { waves: false }, clock: {}, reset: {} };
  try {
    const runs = results.map(r => {
      const dir = path.join(runBase, r.test, String(r.seed));
      return { test: r.test, seed: r.seed, dir: path.relative(runBase, dir).replace(/\\/g, '/'), status: r.status, time: Math.round((r.ms || 0) / 10) / 100,
        parsed: { result: r.status === 'PASS' ? 'PASS' : r.status === 'FAIL' ? 'FAIL' : null, errors: r.status === 'PASS' ? 0 : 1, checks: r.status === 'PASS' ? 1 : 0, mismatches: [], missing: [], asserts: [], scenarios: {}, bins: {} },
        firstError: r.status === 'PASS' ? null : r.why, command: r.command, waves: fs.existsSync(path.join(dir, 'waves.vcd')) };
    });
    require('./external').publish(root, dummyCfg, { kind: 'byot', runId, simId: 'byot', det: { adapter: { id: 'byot', label: 'existing testbench' }, version: '', caps: {} },
      started: new Date(t0).toISOString(), runs, covModes: { code: false, functional: false },
      build: { failed: false, errors: [], commands: cfg.compile ? [cfg.compile] : [], log: 'compile.log' } });
  } catch (e) { log('# dashboard not written: ' + e.message); }
  fs.writeFileSync(path.join(runBase, 'byot_results.json'), JSON.stringify({ runId, results, totals: { runs: results.length, pass } }, null, 2));
  log(`== existing testbench: ${pass}/${results.length} passed`);
  return { runId, runDir: runBase, results, exitCode };
}

module.exports = { FILE, load, run, verdict, fill };
