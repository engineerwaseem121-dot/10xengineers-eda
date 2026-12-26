'use strict';
/*
 * UVM testbench runner: compiles and runs the generated uvm/ (or legacy uvm_tb/) environment on a chosen simulator.
 *   questa     validated compile (vlog/vsim, built-in UVM)
 *   vcs        -ntb_opts uvm (built-in UVM)                       — unvalidated
 *   verilator  experimental: needs Verilator >= 5 and UVM sources (UVM_HOME or ~/.dvflow/simulators.json verilator.uvm_home)
 * Verdict comes from the UVM report summary: PASS only when the summary is present and UVM_ERROR = UVM_FATAL = 0.
 * Results go to runs/<id>-uvm-<sim>/<test>/<seed>/ ; runs/latest.txt (lightweight dashboard / Excel) is not touched.
 */
const fs = require('fs');
const path = require('path');
const sim = require('./sim');
const runner = require('./runner');

const UVM_SIMS = ['questa', 'vcs', 'verilator', 'xcelium'];

/** UVM test classes declared in uvm/<top>_tests.sv (excluding the base test). */
function listTests(root, cfg) {
  const f = require('./layout').uvmPath(root, cfg.dut.top, `${cfg.dut.top}_tests.sv`);
  if (!fs.existsSync(f)) return [];
  const out = [];
  const re = /^\s*class\s+(\w+)\s+extends\s+\w+/gm;
  let m;
  const txt = fs.readFileSync(f, 'utf8');
  while ((m = re.exec(txt))) if (!/_base_test$/.test(m[1])) out.push(m[1]);
  return out;
}

/** 'smoke' -> '<top>_dv_smoke_test'; full class names pass through. */
function testName(cfg, t) { return /_test$/.test(t) ? t : `${cfg.dut.top}_dv_${t}_test`; }

function uvmHome(simId) {
  const u = sim.loadUser()[simId] || {};
  return process.env.UVM_HOME || u.uvm_home || '';
}

/** A UVM tree that contains src/uvm_pkg.sv, from UVM_HOME, the user file, or a usual install path. */
function findUvmHome() {
  const set = uvmHome('verilator');
  const cands = [set, '/opt/uvm', '/usr/share/uvm', '/usr/local/share/uvm'];
  if (process.env.HOME) cands.push(path.join(process.env.HOME, 'uvm'));
  for (const h of cands) if (h && fs.existsSync(path.join(h, 'src', 'uvm_pkg.sv'))) return h;
  return '';
}

/** Verilator >= 5.036 samples SV covergroups into coverage.dat (t=covergroup) alongside line/branch/toggle. */
function covergroupsSupported(version) {
  const m = /Verilator\s+(\d+)\.(\d+)/.exec(version || '');
  if (!m) return false;
  const major = +m[1], minor = +m[2];
  return major > 5 || (major === 5 && minor >= 36);
}

/**
 * Code coverage and, on Verilator >= 5.036, SV covergroups. Both come from --coverage.
 * Older Verilator still gets code coverage; the covergroup is compiled out with DVFLOW_NO_COVERGROUP.
 * returns { args, note }
 */
function verilatorCoverage(version, cov) {
  if (!cov || (!cov.code && !cov.functional)) return { args: [], note: '' };
  const cg = covergroupsSupported(version);
  const args = ['--coverage'].concat(cg ? [] : ['+define+DVFLOW_NO_COVERGROUP']);
  const note = cg
    ? `Verilator ${version || ''} UVM code coverage (line/branch/toggle) and SV covergroups.`
    : `Verilator ${version || ''} UVM code coverage (line/branch/toggle). SV covergroups need Verilator >= 5.036.`;
  return { args, note };
}

function steps(simId, t, ctx) {
  const { uvmDir, runDir, test, seed, cov } = ctx;
  const compileCwd = ctx.compileCwd || uvmDir;
  const list = ctx.list || 'files.f';
  if (simId === 'questa') {
    const lib = path.join(runDir, 'work');
    const inc = uvmHome('questa') ? ['+incdir+' + path.join(uvmHome('questa'), 'src')] : [];
    const cv = cov && cov.code ? ['+cover=bcesft'] : [];
    return {
      build: [
        { stage: 'compile', cmd: t.vlib, args: [lib], cwd: compileCwd },
        { stage: 'compile', cmd: t.vlog, args: ['-sv', '-timescale', '1ns/1ps', '+acc', ...cv, '-work', lib, ...inc, '-f', list], cwd: compileCwd },
        { stage: 'elaborate', cmd: t.vopt, args: ['-work', lib, '+acc', ...cv, 'tb_top', '-o', 'tb_opt'], cwd: compileCwd }
      ],
      run: { stage: 'simulate', cmd: t.vsim, args: ['-c', '-lib', lib, ...(cov && cov.code ? ['-coverage'] : []), 'tb_opt', `+UVM_TESTNAME=${test}`, '-sv_seed', String(seed), '+UVM_VERBOSITY=UVM_MEDIUM', '-do', (cov ? 'coverage save -onexit cov.ucdb; ' : '') + 'run -all; quit -f'], cwd: runDir }
    };
  }
  if (simId === 'vcs') {
    const simv = path.join(runDir, 'simv');
    return {
      build: [{ stage: 'compile', cmd: t.vcs, args: ['-full64', '-sverilog', '-timescale=1ns/1ps', '-ntb_opts', 'uvm-1.2', '-debug_access+all', '-f', list, '-top', 'tb_top', '-Mdir=' + path.join(runDir, 'csrc'), '-o', simv], cwd: compileCwd }],
      run: { stage: 'simulate', cmd: simv, args: [`+UVM_TESTNAME=${test}`, `+ntb_random_seed=${seed}`, '+UVM_VERBOSITY=UVM_MEDIUM'], cwd: runDir }
    };
  }
  if (simId === 'xcelium') {
    return {
      build: [{ stage: 'compile', cmd: t.xrun, args: ['-elaborate', '-uvm', '-sv', '-timescale', '1ns/1ps', '-f', list, '-top', 'tb_top', '-xmlibdirname', path.join(runDir, 'xcelium.d')], cwd: compileCwd }],
      run: { stage: 'simulate', cmd: t.xrun, args: ['-R', '-xmlibdirname', path.join(runDir, 'xcelium.d'), `+UVM_TESTNAME=${test}`, `+svseed=${seed}`, '+UVM_VERBOSITY=UVM_MEDIUM'], cwd: runDir }
    };
  }
  if (simId === 'verilator') {
    const home = ctx.container ? '/opt/uvm' : findUvmHome();     // the container image ships UVM at /opt/uvm
    if (!ctx.container && !home) {
      throw Object.assign(new Error(`Verilator UVM needs the UVM sources. Set UVM_HOME (or "uvm_home" under "verilator" in ${sim.USER_FILE}) to a UVM 2017/2020 folder containing src/uvm_pkg.sv, or run "10x EDA: Set Up Open-Source Toolchain" — that image includes UVM. Current: not set.`), { exitCode: 2, blocked: true });
    }
    const v = t[sim.IS_WIN ? 'verilator_bin' : 'verilator'];
    // in the container, compile on its own filesystem: UVM expands to thousands of C++ files, far too slow on a
    // Windows-mounted folder; the executable stays in the container and runs there
    const obj = ctx.container ? '/tmp/tenx-obj/' + path.basename(path.dirname(runDir)) : path.join(runDir, 'obj_dir');
    const covArgs = (ctx.vplan && ctx.vplan.args) || [];
    const covPlus = ctx.covFile && covArgs.length ? [`+verilator+coverage+file+${String(ctx.covFile).replace(/\\/g, '/')}`] : [];
    return {
      build: [...(ctx.container ? [{ stage: 'compile', cmd: 'ctr:mkdir', args: ['-p', obj], cwd: compileCwd }] : []), { stage: 'compile', cmd: v, args: ['--binary', '--timing', '-j', sim.vjobs(true), '-Wno-fatal', '-Wno-lint', '-Wno-style', '--trace', ...covArgs, '+define+UVM_NO_DPI', '+incdir+' + (ctx.container ? home + '/src' : path.join(home, 'src')), ctx.container ? home + '/src/uvm_pkg.sv' : path.join(home, 'src', 'uvm_pkg.sv'), '-f', list, '--top-module', 'tb_top', '-Mdir', obj, '-o', 'sim'], cwd: compileCwd }],
      run: { stage: 'simulate', cmd: ctx.container ? obj + '/sim' : path.join(obj, sim.IS_WIN ? 'sim.exe' : 'sim'), args: [`+UVM_TESTNAME=${test}`, `+verilator+seed+${seed}`, '+UVM_VERBOSITY=UVM_MEDIUM', ...covPlus], cwd: runDir }
    };
  }
  throw Object.assign(new Error(`'${simId}' cannot run UVM. Use one of: ${UVM_SIMS.join(', ')}`), { exitCode: 3 });
}

/** Parse the UVM report summary. */
function verdict(text, code, killedBy) {
  if (killedBy === 'timeout') return { status: 'TIMEOUT', why: 'simulation timed out' };
  if (killedBy === 'cancelled') return { status: 'INCOMPLETE', why: 'cancelled' };
  const d = sim.diagnose(text);
  if (d && d.kind === 'license') return { status: 'BLOCKED', why: 'license: ' + d.lines[0] };
  const e = /UVM_ERROR\s*:\s*(\d+)/.exec(text), f = /UVM_FATAL\s*:\s*(\d+)/.exec(text);
  if (!e || !f) return { status: 'ERROR', why: d ? d.lines[0] : `no UVM report summary in the log (exit code ${code})` };
  const ne = +e[1], nf = +f[1];
  if (ne || nf) {
    const first = text.split(/\r?\n/).find(l => /UVM_(ERROR|FATAL)\s+\S+\(\d+\)|UVM_(ERROR|FATAL) @/.test(l));
    if (/NOT CHECKED|reference model is not implemented|scoreboard made no comparisons/i.test(text))
      return { status: 'NOT CHECKED', why: first ? first.trim() : 'the scoreboard made no comparisons' };
    return { status: 'FAIL', why: `UVM_ERROR=${ne} UVM_FATAL=${nf}${first ? ' — ' + first.trim() : ''}` };
  }
  const sb = /seen=(\d+)\s+match=(\d+)\s+mismatch=(\d+)/.exec(text);
  if (sb && (+sb[2] + +sb[3] === 0)) return { status: 'NOT CHECKED', why: 'scoreboard made no comparisons' };
  if (/reference model disabled/i.test(text)) return { status: 'NOT CHECKED', why: 'reference model disabled' };
  return { status: 'PASS', why: 'UVM_ERROR=0 UVM_FATAL=0' };
}

/**
 * Run UVM tests. o: { sim, tests:[], seeds:[], log, token, override, timeoutS }
 * returns { runId, runDir, sim, results:[{test, uvmTest, seed, status, why, log}], exitCode }
 */
async function run(root, cfg, o) {
  const log = o.log || (() => {});
  const t0 = Date.now();
  const simId = o.sim || 'questa';
  const L = require('./layout');
  const uvmName = L.uvmDir(root);
  const uvmDir = path.join(root, uvmName);
  const designF = path.join(root, 'design', 'design.f');
  const tbF = path.join(uvmDir, 'tb.f');
  let compileCwd = uvmDir, list = 'files.f';
  if (fs.existsSync(designF) && fs.existsSync(tbF)) {
    compileCwd = path.join(uvmDir, 'sim');
    const buildRel = path.join('out', simId, 'build');
    fs.mkdirSync(path.join(compileCwd, buildRel), { recursive: true });
    fs.writeFileSync(path.join(compileCwd, buildRel, 'sources.f'), require('./flist').sourcesText(root, uvmName, compileCwd));
    list = `out/${simId}/build/sources.f`;
  } else if (!fs.existsSync(path.join(uvmDir, 'files.f'))) {
    throw Object.assign(new Error(`${uvmName}/tb.f not found — generate the testbench in "UVM" or "Both" mode first.`), { exitCode: 3 });
  }
  if (!UVM_SIMS.includes(simId)) throw Object.assign(new Error(`'${simId}' cannot run UVM. Use one of: ${UVM_SIMS.join(', ')}`), { exitCode: 3 });
  const ov = (o.override || {})[simId] || {};
  // first run without local tools: download the Docker image (once, with progress) before choosing the simulator
  try { await require('./container').prepare({ sims: [simId], override: o.override, log, token: o.token }); }
  catch (e) { throw Object.assign(new Error('Docker toolchain: ' + e.message), { exitCode: 2 }); }
  let det = sim.detect(simId, ov);
  if (!det.available) throw Object.assign(new Error(`${sim.ADAPTERS[simId].label} unavailable: ${det.reason}. ${sim.fixHint(simId)}`), { exitCode: 2 });
  // A local Verilator has no UVM library. The toolchain image ships both, at /opt/uvm.
  if (simId === 'verilator' && !det.container && !findUvmHome()) {
    const ct = require('./container');
    ct.configure({ roots: [root] });
    if (ct.config().mode !== 'local') {
      try { await ct.prepare({ need: true, sims: ['verilator'], log, token: o.token }); }
      catch (e) { log('# toolchain: ' + e.message); }
      if (ct.canRun([root]) && ct.available().ok) {
        const av = ct.available();
        log(`# Verilator is installed, but UVM sources are not. Using the toolchain image, which includes UVM at /opt/uvm.`);
        det = Object.assign({}, det, {
          container: true,
          source: `container ${av.image.image} (${av.engine.label})`,
          version: ct.toolVersion('verilator') || det.version,
          tools: { verilator: 'ctr:verilator', verilator_bin: 'ctr:verilator', verilator_coverage: 'ctr:verilator_coverage' }
        });
      }
    }
  }
  const env = sim.licenseEnv(simId, ov);
  let runId = `${runner.nowId()}-uvm-${simId}`;
  { const base = runId; let k = 2; while (fs.existsSync(path.join(root, 'runs', runId))) runId = `${base}-${k++}`; }
  const runBase = path.join(root, 'runs', runId);
  fs.mkdirSync(runBase, { recursive: true });
  const tests = (o.tests && o.tests.length ? o.tests : ['random']).map(t => testName(cfg, t));
  const seeds = (o.seeds && o.seeds.length ? o.seeds : [1]).map(Number);
  const timeoutMs = (o.timeoutS || 300) * 1000;
  const mode = require('./runner').covMode(o.cov, 'both');
  const covModes = { code: mode === 'both' || mode === 'code', functional: mode === 'both' || mode === 'functional' };
  const cov = (simId === 'questa' || simId === 'verilator') && mode !== 'none' ? covModes : null;
  const vplan = simId === 'verilator' && cov ? verilatorCoverage(det.version, cov) : null;
  log(`== UVM run ${runId}: ${cfg.dut.top} on ${det.adapter.label} ${det.version} — tests [${tests.join(', ')}] x seeds [${seeds.join(', ')}]${cov ? ` · coverage: ${mode}` : ''}`);
  if (vplan && vplan.note) log('# ' + vplan.note);

  // one build per run (the library / executable is test-independent)
  const buildDir = path.join(runBase, 'build');
  fs.mkdirSync(buildDir, { recursive: true });
  const cache = require('./uvmcache');
  const cacheKey = cache.key(root, uvmDir, simId, (det.version || '') + (cov ? 'cov' : ''));
  const plan = steps(simId, det.tools, { uvmDir, compileCwd, list, runDir: buildDir, test: tests[0], seed: seeds[0], cov, vplan, container: det.container });
  if (det.container) { plan.build.forEach(s => { s.container = true; }); log(`[toolchain] ${det.source}`); }
  const buildLog = path.join(buildDir, 'compile.log');
  const results = [];
  const objCtr = det.container && simId === 'verilator' ? '/tmp/tenx-obj/' + path.basename(runBase) : null;
  const cachedSimHost = path.join(cache.dirFor(cacheKey), 'sim');
  const marker = det.container && simId === 'verilator' ? 'sim' : (simId === 'verilator' ? (sim.IS_WIN ? 'obj_dir/sim.exe' : 'obj_dir/sim') : 'READY');
  const buildTimeout = Math.max(timeoutMs, (o.buildTimeoutS || 1800) * 1000);
  const runBuild = async steps => {
    for (const s of steps) {
      log(`[build] ${s.stage}: ${[s.cmd, ...s.args].join(' ')}`);
      const r = await runner.runProc(s, buildLog, buildTimeout, o.token, env, simId);
      if (r.code !== 0 || r.killedBy || r.error) {
        const txt = fs.existsSync(buildLog) ? fs.readFileSync(buildLog, 'utf8') : '';
        const d = sim.diagnose(txt);
        const why = r.killedBy ? r.killedBy : d ? d.lines[0] : (r.error || `exit code ${r.code}`);
        log(`[build] FAILED: ${why}\n        log: ${buildLog}`);
        for (const t of tests) for (const seed of seeds) results.push({ test: t, seed, status: d && d.kind === 'license' ? 'BLOCKED' : 'ERROR', why: 'build: ' + why, log: buildLog });
        return false;
      }
    }
    return true;
  };
  if (cache.hit(cacheKey, marker)) {
    if (det.container && objCtr) {
      const ct = require('./container');
      const staged = path.join(buildDir, 'sim');
      fs.copyFileSync(cachedSimHost, staged);
      const ok = await runBuild([
        { stage: 'compile', cmd: 'ctr:mkdir', args: ['-p', objCtr], cwd: compileCwd, container: true },
        { stage: 'compile', cmd: 'ctr:cp', args: ['-f', ct.toCtr(staged), objCtr + '/sim'], cwd: compileCwd, container: true },
        { stage: 'compile', cmd: 'ctr:chmod', args: ['+x', objCtr + '/sim'], cwd: compileCwd, container: true }
      ]);
      if (!ok) return finish(root, runBase, runId, simId, det, results, log, null, { cfg, buildLog, commands: plan.build.map(x => [x.cmd, ...x.args].join(' ')), failed: true, started: t0, cov });
    } else cache.restore(cacheKey, buildDir);
    log(`[build] reused cached UVM library ${cacheKey} (UVM sources were not compiled again)`);
  } else if (!(await runBuild(plan.build))) {
    return finish(root, runBase, runId, simId, det, results, log, null, { cfg, buildLog, commands: plan.build.map(x => [x.cmd, ...x.args].join(' ')), failed: true, started: t0, cov });
  }
  log('[build] ok');
  try {
    if (det.container && objCtr) {
      fs.mkdirSync(cache.dirFor(cacheKey), { recursive: true });
      const ct = require('./container');
      const staged = path.join(buildDir, 'sim');
      await runner.runProc({ stage: 'compile', cmd: 'ctr:cp', args: ['-f', objCtr + '/sim', ct.toCtr(staged)], cwd: compileCwd, container: true }, buildLog, 60000, o.token, env, simId);
      if (fs.existsSync(staged)) fs.copyFileSync(staged, cachedSimHost);
    } else cache.save(cacheKey, buildDir);
  } catch (e) { log('# UVM cache not saved: ' + e.message); }

  const wavesMode = runner.wavesModeOf(o.waves, cfg.options.waves);   // all | fail (default: rerun failing tests with +WAVES) | none
  const jobs = [];
  for (const t of tests) for (const seed of seeds) jobs.push({ t, seed });
  const nJobs = runner.jobCount(o, det.container);
  if (nJobs > 1) log(`[uvm] ${jobs.length} job(s), ${nJobs} at a time`);
  const jobResults = await runner.mapPool(jobs, nJobs, async ({ t, seed }) => {
    if (o.token && o.token.isCancellationRequested) return { test: t, seed, status: 'INCOMPLETE', why: 'cancelled' };
    const rd = path.join(runBase, t, String(seed));
    fs.mkdirSync(rd, { recursive: true });
    const covFile = vplan && vplan.args.includes('--coverage') ? path.join(rd, 'coverage.dat') : '';
    const st = steps(simId, det.tools, { uvmDir, compileCwd, list, runDir: buildDir, test: t, seed, cov, vplan, covFile, container: det.container }).run;
    if (det.container) st.container = true;
    st.cwd = rd;                                   // waves.vcd, transcript and cov.ucdb land in the test folder
    if (wavesMode === 'all') st.args.push('+WAVES');
    const lf = path.join(rd, 'sim.log');
    const r = await runner.runProc(st, lf, timeoutMs, o.token, env, simId);
    const v = verdict(fs.existsSync(lf) ? fs.readFileSync(lf, 'utf8') : '', r.code, r.killedBy);
    const ucdb = path.join(rd, 'cov.ucdb');
    let wavesOnFailure = false;
    if (wavesMode === 'fail' && v.status === 'FAIL' && !(o.token && o.token.isCancellationRequested)) {
      // same build, same seed, waveform on: the failure is reproduced with a waves.vcd for debugging
      const ws = Object.assign({}, st, { args: [...st.args, '+WAVES'] });
      await runner.runProc(ws, path.join(rd, 'sim_waves.log'), timeoutMs, o.token, env, simId);
      wavesOnFailure = fs.existsSync(path.join(rd, 'waves.vcd'));
    }
    log(`[${v.status.padEnd(10)}] ${t} seed=${seed} (${((r.ms || 0) / 1000).toFixed(2)}s) ${v.status === 'PASS' ? '' : '— ' + v.why}${wavesOnFailure ? '  [waves.vcd written for this failure]' : ''}`);
    return { test: t, seed, status: v.status, why: v.why, log: lf, ms: r.ms, ucdb: fs.existsSync(ucdb) ? ucdb : null };
  });
  jobResults.forEach(r => results.push(r));
  let coverage = null;
  if (cov && simId === 'questa') {
    let dutModules = [];
    try { const hp = require('../hdlparse'); dutModules = cfg.dut.files.flatMap(f => hp.parseModules(fs.readFileSync(path.join(root, f), 'utf8')).map(m => m.name)); } catch (e) { /* fall back to totals */ }
    coverage = require('./qcov').collect({ tools: det.tools, ucdbs: results.map(r => r.ucdb).filter(Boolean), outDir: path.join(runBase, 'coverage'), env, dutModules, dutFiles: cfg.dut.files, log, code: cov.code, functional: cov.functional });
    if (coverage.state !== 'reported') log(`[coverage] ${coverage.state}: ${coverage.message}`);
  }
  if (vplan && vplan.args.length) {
    const dats = results.map(r => path.join(runBase, r.test, String(r.seed), 'coverage.dat')).filter(f => fs.existsSync(f));
    try {
      coverage = require('./vcov').collect({ tool: det.tools.verilator_coverage, container: det.container, dats, outDir: path.join(runBase, 'coverage'), dutFiles: cfg.dut.files, root, log });
      if (coverage.state !== 'reported') log(`[coverage] ${coverage.state}: ${coverage.message}`);
    } catch (e) { coverage = { state: 'error', message: e.message }; log('[coverage] ' + e.message); }
  }
  return finish(root, runBase, runId, simId, det, results, log, coverage, { cfg, buildLog, commands: plan.build.map(x => [x.cmd, ...x.args].join(' ')), failed: false, started: t0, cov });
}

function finish(root, runBase, runId, simId, det, results, log, coverage, ctx) {
  const pass = results.filter(r => r.status === 'PASS').length;
  const bad = results.some(r => r.status === 'FAIL' || r.status === 'TIMEOUT' || r.status === 'NOT CHECKED');
  const exitCode = pass === results.length ? 0 : bad ? 1 : 2;
  const res = { runId, runDir: runBase, sim: simId, simLabel: det.adapter.label, simVersion: det.version, results, totals: { runs: results.length, pass }, coverage };
  fs.writeFileSync(path.join(runBase, 'uvm_results.json'), JSON.stringify(res, null, 2));
  // dashboard: the same page as a DV regression (log, waveform, scenarios, history, compare)
  if (ctx && ctx.cfg) {
    try {
      const ext = require('./external');
      const model = ext.projectModel(root, ctx.cfg);
      const lwOf = cls => ctx.cfg.tests.find(t => testName(ctx.cfg, t) === cls) || null;
      const runs = results.map(r => {
        const dir = path.join(runBase, r.test, String(r.seed));
        const text = r.log && fs.existsSync(r.log) && r.log.startsWith(dir) ? fs.readFileSync(r.log, 'utf8') : '';
        const parsed = ext.parseUvmLog(text, model, lwOf(r.test), /closure/i.test(r.test));
        return { test: r.test, seed: r.seed, dir: path.relative(runBase, dir).replace(/\\/g, '/'), status: r.status, time: Math.round((r.ms || 0) / 10) / 100, parsed,
          firstError: r.status === 'PASS' ? null : (parsed.firstError || r.why), command: `dvflow uvm --sim ${simId} --tests ${r.test} --seed ${r.seed}`, waves: fs.existsSync(path.join(dir, 'waves.vcd')) };
      });
      const pub = ext.publish(root, ctx.cfg, { kind: 'uvm', runId, simId, det, started: ctx.started ? new Date(ctx.started).toISOString() : null, runs, codeCov: coverage && coverage.state === 'reported' ? coverage : null, covModes: ctx.cov || { code: false, functional: false },
        build: { failed: ctx.failed, errors: [], commands: ctx.commands, log: path.relative(runBase, ctx.buildLog).replace(/\\/g, '/') } });
      res.report = pub.report;
      log(`   dashboard:       ${pub.report}`);
      log(`   test plan:       ${require('./layout').planYaml(root)}`);
      if (pub.result.testplanXlsx) log(`   test plan Excel: ${pub.result.testplanXlsx}`);
      else if (pub.result.testplanError) log(`   # testplan.xlsx not written: ${pub.result.testplanError}`);
    } catch (e) { log('# dashboard not written: ' + e.message); }
  }
  log(`== UVM: ${pass}/${results.length} passed · results: ${path.join(runBase, 'uvm_results.json')}`);
  return Object.assign(res, { exitCode });
}

module.exports = { run, listTests, testName, verdict, UVM_SIMS, verilatorCoverage };
