'use strict';
/*
 * Run the generated pyuvm testbench (pyuvm/Makefile, or legacy pyuvm_tb/) on Icarus or Verilator.
 * Needs local cocotb+pyuvm, or the container toolchain (image includes both).
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const runner = require('./runner');
const sim = require('./sim');
const L = require('./layout');

const SIMS = ['icarus', 'verilator'];

function localPyuvm() {
  try {
    const r = cp.spawnSync('python', ['-c', 'import cocotb, pyuvm, cocotb_coverage'], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
    return r.status === 0;
  } catch (e) { return false; }
}

function where(root) {
  if (localPyuvm()) return { mode: 'local' };
  const ct = require('./container');
  ct.configure({ roots: [root] });
  if (ct.canRun([root])) return { mode: 'container' };
  return { mode: null, reason: 'pyuvm could not run: no local Python + cocotb + pyuvm ("pip install cocotb pyuvm cocotb-coverage" plus Icarus or Verilator on PATH), and the Docker toolchain is not set up. Install/start Docker, then run "10xEngineers EDA: Set Up Open-Source Toolchain".' };
}

function listTests(root, cfg) {
  const f = L.pyuvmTestsPath(root, cfg.dut.top);   // pyuvm/tests/<top>_tests.py (or the legacy single-file layout)
  if (!fs.existsSync(f)) return [];
  const out = [];
  const re = /@pyuvm\.test\(\)\s*\n\s*class\s+(\w+)\s*\(/g;
  let m; const t = fs.readFileSync(f, 'utf8');
  while ((m = re.exec(t))) out.push(m[1]);
  return out;
}

function resultsPath(dir, rd) {
  const abs = path.join(rd, 'results.xml');
  const rel = path.relative(dir, abs).split(path.sep).join('/');
  return /\s/.test(abs) && !/\s/.test(rel) ? rel : abs;
}

async function run(root, cfg, o) {
  o = o || {};
  const log = o.log || (() => {});
  const simId = o.sim || 'icarus';
  if (!SIMS.includes(simId)) throw Object.assign(new Error(`pyuvm runs on ${SIMS.join(' or ')} here (got '${simId}')`), { exitCode: 3 });
  const mk = L.simMake(root, 'pyuvm');
  const dirName = mk.rel;
  const dir = mk.dir;
  if (!fs.existsSync(path.join(dir, 'Makefile'))) throw Object.assign(new Error(`${dirName}/Makefile not found: generate the pyuvm testbench first (DV: Generate Testbench → pyuvm).`), { exitCode: 3 });
  if (!localPyuvm()) {
    try { await require('./container').prepare({ need: true, log, token: o.token }); }
    catch (e) { throw Object.assign(new Error(`pyuvm needs either a local install or the Docker toolchain. Fastest local path: "pip install cocotb pyuvm cocotb-coverage" plus Icarus or Verilator on PATH. Otherwise install/start Docker and run "10xEngineers EDA: Set Up Open-Source Toolchain". Docker is not available right now: ${e.message}`), { exitCode: 2 }); }
  }
  const w = where(root);
  if (!w.mode) throw Object.assign(new Error(w.reason), { exitCode: 2 });
  if (w.mode === 'container') require('./container').requirePythonCoverage();
  const det = w.mode === 'container' ? Object.assign(sim.detect(simId, {}), { source: 'container' }) : sim.detect(simId, {});
  // functional bins are always attributed (in external.publish). Verilator also collects code coverage unless --cov says otherwise.
  const covWant = runner.covMode(o.cov, runner.pythonFlowCovDefault(simId));
  const covModes = { code: covWant === 'code' || covWant === 'both', functional: covWant !== 'none' };
  let codeCov = null;
  const doCode = covModes.code && simId === 'verilator';
  if (covModes.code && !doCode) log(`# code coverage needs Verilator (SIM=verilator); '${simId}' can run functional coverage only`);
  if (doCode) require('./flist').resetSimBuild(dir, simId);
  const all = listTests(root, cfg);
  const tests = o.tests && o.tests.length ? o.tests : all;
  const seeds = (o.seeds && o.seeds.length ? o.seeds : [1]).map(Number);
  let runId = `${runner.nowId()}-pyuvm-${simId}`;
  { const base = runId; let k = 2; while (fs.existsSync(path.join(root, 'runs', runId))) runId = `${base}-${k++}`; }
  const runBase = path.join(root, 'runs', runId);
  fs.mkdirSync(runBase, { recursive: true });
  const t0 = Date.now();
  log(`== pyuvm run ${runId}: ${cfg.dut.top} on ${simId} (${w.mode === 'container' ? 'container toolchain' : 'local pyuvm'}) — tests [${tests.join(', ')}] x seeds [${seeds.join(', ')}]`);
  const runs = [];
  const commands = [];
  for (const t of tests) for (const seed of seeds) {
    if (o.token && o.token.isCancellationRequested) break;
    const rd = path.join(runBase, t, String(seed));
    fs.mkdirSync(rd, { recursive: true });
    const lf = path.join(rd, 'sim.log');
    const envv = { COCOTB_TEST_FILTER: `${t}$`, COCOTB_RANDOM_SEED: String(seed), RANDOM_SEED: String(seed), COCOTB_RESULTS_FILE: resultsPath(dir, rd), COCOTB_ANSI_OUTPUT: '0', ...(o.iterations ? { ITERATIONS: String(o.iterations) } : {}) };
    const mkArgs = ['-C', dir, `SIM=${simId}`].concat(doCode ? ['DVFLOW_COVERAGE=1'] : []);
    const c = w.mode === 'container'
      ? { stage: 'simulate', cmd: 'ctr:make', args: mkArgs, cwd: dir, ctrEnv: envv }
      : { stage: 'simulate', cmd: 'make', args: mkArgs, cwd: dir };
    const shown = `make -C ${dirName} SIM=${simId}${doCode ? ' DVFLOW_COVERAGE=1' : ''} COCOTB_TEST_FILTER='${t}$' COCOTB_RANDOM_SEED=${seed}`;
    if (!commands.length) commands.push(shown);
    const r = await runner.runProc(c, lf, (o.timeoutS || 600) * 1000, o.token, w.mode === 'local' ? Object.assign({}, process.env, envv) : null, simId);
    if (doCode) { // Verilator writes coverage.dat under out/<sim>/coverage; keep one per test × seed
      const cand = require('./flist').findCoverageDat(dir, simId);
      if (cand) { try { fs.renameSync(cand, path.join(rd, 'coverage.dat')); } catch (e) { try { fs.copyFileSync(cand, path.join(rd, 'coverage.dat')); fs.rmSync(cand, { force: true }); } catch (e2) { /* keep going */ } } }
    }
    const yml = require('./flist').findFuncYaml(dir, simId);
    if (yml) { try { fs.copyFileSync(yml, path.join(rd, 'functional_coverage.yml')); } catch (e) { /* the log still has DVFLOW_FUNCCOV */ } }
    const text = fs.existsSync(lf) ? fs.readFileSync(lf, 'utf8') : '';
    const parsed = runner.parseSimLog(text);
    let status;
    if (r.killedBy === 'timeout') status = 'TIMEOUT';
    else if (r.killedBy === 'cancelled') status = 'CANCELLED';
    else if (parsed.result === 'PASS' && r.code === 0) status = 'PASS';
    else if (parsed.result === 'FAIL' || parsed.mismatches.length || parsed.missing.length) status = 'FAIL';
    else status = 'ERROR';
    const lines = text.split(/\r?\n/);
    const errLine = (lines.find(l => /^\s*\w*(Error|Exception)\b.*:/.test(l) && !/^\s*Traceback/.test(l)) || lines.find(l => /DVFLOW_MISSING|error:|Error:|No tests? (were )?(found|run)/i.test(l) && !/DVFLOW_RESULT/.test(l)) || '').trim();
    const firstError = status === 'PASS' ? null : (parsed.mismatches[0] ? `${parsed.mismatches[0].signal} expected ${parsed.mismatches[0].expected} got ${parsed.mismatches[0].actual} @${parsed.mismatches[0].time}ns (${parsed.mismatches[0].scenario})` : errLine || `make exit code ${r.code}`);
    runs.push({ test: t, seed, dir: path.relative(runBase, rd).replace(/\\/g, '/'), status, time: Math.round((r.ms || 0) / 10) / 100, parsed, firstError, command: shown, waves: false });
    log(`[${status.padEnd(10)}] ${t} seed=${seed} (${((r.ms || 0) / 1000).toFixed(2)}s) checks=${parsed.checks}${status === 'PASS' ? '' : ' — ' + firstError}`);
  }
  const pass = runs.filter(r => r.status === 'PASS').length;
  if (doCode) { // merge every run's coverage.dat into line/branch/toggle coverage of the DUT files
    const dats = runs.map(rr => path.join(runBase, rr.dir, 'coverage.dat')).filter(f => fs.existsSync(f));
    try {
      codeCov = require('./vcov').collect({ tool: det.tools && det.tools.verilator_coverage, container: !!det.container, dats, outDir: path.join(runBase, 'coverage'), dutFiles: cfg.dut.files, root, log });
      if (codeCov.files) for (const k of Object.keys(codeCov.files)) if (codeCov.files[k]) codeCov.files[k] = path.relative(runBase, codeCov.files[k]).replace(/\\/g, '/');
      if (codeCov.state !== 'reported') log(`!! coverage: ${codeCov.state} — ${codeCov.message}`);
    } catch (e) { codeCov = { state: 'error', message: e.message }; log('!! coverage: ' + e.message); }
  }
  let report = null;
  try {
    const funcCov = require('./funccov').fromRuns(runBase, runs);
    const pub = require('./external').publish(root, cfg, { kind: 'pyuvm', runId, simId, det, codeCov, funcCov, covModes, started: new Date(t0).toISOString(), runs, build: { failed: runs.length > 0 && runs.every(r => r.status === 'ERROR'), errors: [], commands, log: runs[0] ? runs[0].dir + '/sim.log' : null } });
    report = pub.report;
    log(`   dashboard:       ${report}`);
    log(`   test plan:       ${L.planYaml(root)}`);
    if (pub.result.testplanXlsx) log(`   test plan Excel: ${pub.result.testplanXlsx}`);
  } catch (e) { log('# dashboard not written: ' + e.message); }
  log(`== pyuvm: ${pass}/${runs.length} passed · ${runBase}`);
  return { runId, runDir: runBase, sim: simId, runs, totals: { runs: runs.length, pass }, report, codeCov, exitCode: pass === runs.length && runs.length ? 0 : runs.some(r => r.status === 'FAIL' || r.status === 'TIMEOUT') ? 1 : 2 };
}

module.exports = { run, listTests, where, SIMS };
