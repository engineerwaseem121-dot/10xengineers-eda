'use strict';
/*
 * Project set-up without prompts (same logic as "DV: Select DUT"), used by the demo project and `dvflow init`.
 *   proposeConfig(root, file, top?)  -> dvflow.json object (template guessed from the RTL)
 *   init(root, file, o)              -> writes dvflow.json + every testbench (mode 'all' by default)
 *   injectBug(root, cfg) / restore(root, cfg)   the demo's "plant a bug" step
 */
const fs = require('fs');
const path = require('path');
const hdl = require('../hdlparse');
const tbgen = require('./tbgen');
const runner = require('./runner');
const { guess } = require('./templates');

function proposeConfig(root, file, top, o) {
  o = o || {};
  const abs = path.resolve(root, file);
  const text = fs.readFileSync(abs, 'utf8');
  const mods = hdl.parseModules(text);
  if (!mods.length) throw new Error('no module found in ' + file);
  // the top module: the one asked for, else the one no other module instantiates, else the last
  const bodies = {};
  for (const m of text.matchAll(/\bmodule\s+(\w+)[\s\S]*?\bendmodule\b/g)) bodies[m[1]] = m[0];
  const instantiated = name => Object.entries(bodies).some(([n, b]) => n !== name && new RegExp('\\b' + name + '\\s+(#|\\w)').test(b.replace(/^module\s+\w+/, '')));
  const mod = (top && mods.find(m => m.name === top)) || mods.find(m => !instantiated(m.name)) || mods[mods.length - 1];
  const tpl = o.template || guess(mod, fs.readFileSync(abs, 'utf8'));
  const c = hdl.classify(mod.ports);
  const seq = !!c.clk && tpl !== 'adder' && tpl !== 'latch';
  const cfg = {
    name: mod.name, template: tpl, mode: o.mode || 'all',
    dut: { top: mod.name, files: [path.relative(root, abs).replace(/\\/g, '/')], incdirs: [], params: {} },
    behavior: o.behavior || {},
    clock: { name: c.clk ? c.clk.name : 'clk', edge: 'posedge', period_ns: 10 },
    reset: seq && c.rst ? { name: c.rst.name, active_low: c.activeLow, sync: false, cycles: 2 } : { name: '' },
    ports: {},
    options: Object.assign({}, tbgen.DEFAULTS.options, { assertions: false }),
    tests: tpl === 'adder' ? ['smoke', 'boundary', 'exhaustive', 'random'] : (seq ? ['smoke', 'boundary', 'reset', 'random'] : ['smoke', 'boundary', 'random']),
    seeds: [1, 2, 3], configs: [{ name: 'default', params: {} }], simulator: o.simulator || 'icarus'
  };
  cfg.suites = { smoke: ['smoke'], full: cfg.tests };
  const d = tbgen.resolveDut(tbgen.withDefaults(cfg), root, {}, f => fs.readFileSync(f, 'utf8'));
  let m, fallback = null;
  try { m = tbgen.buildModel(tbgen.withDefaults(cfg), d.ports, d.paramValues); }
  catch (e) {
    // the suggested template cannot map these ports: never fail here — start as "custom" and say why
    if (tpl === 'custom') throw e;
    fallback = `template "${tpl}" does not fit ${mod.name} (${e.message.replace(/^template "[^"]*" cannot map the ports of \S+: /, '')}); started as "custom": write its expected behaviour with "DV: Write Expected Behaviour"`;
    cfg.template = 'custom';
    cfg.behavior = Object.assign({}, cfg.behavior, { sequential: !!c.clk, spec: fallback,
      checks: Object.fromEntries(mod.ports.filter(p => p.dir === 'output').map(p => [p.name, `/* expected ${p.name} from in_* and m_* */ '0`])) });
    cfg.tests = !!c.clk ? ['smoke', 'boundary', 'reset', 'random'] : ['smoke', 'boundary', 'random'];
    cfg.suites = { smoke: ['smoke'], full: cfg.tests };
    m = tbgen.buildModel(tbgen.withDefaults(cfg), d.ports, d.paramValues);
  }
  if (fallback) cfg.note = fallback;
  cfg.ports = m.roles || {};
  // tests = the tests the template has scenarios for (a test without scenarios would run no checks and fail)
  { const ts = [...new Set(m.scenarios.map(s => s.test).filter(Boolean))]; if (ts.length) { cfg.tests = ts; cfg.suites = { smoke: ts.includes('smoke') ? ['smoke'] : [ts[0]], full: ts }; } }
  return { cfg, model: m };
}

function init(root, file, o) {
  o = o || {};
  const { cfg, model } = proposeConfig(root, file, o.top, o);
  fs.writeFileSync(path.join(root, 'dvflow.json'), JSON.stringify(cfg, null, 2) + '\n');
  const plan = runner.plannedFiles(root, runner.loadConfig(root), { mode: o.mode || 'all', engineSrc: o.engineSrc, runtime: o.runtime });
  runner.writeFiles(plan.files.filter(f => f.changed));
  return { cfg, model, files: plan.files.filter(f => f.changed).map(f => f.path) };
}

/** plant a realistic bug in the DUT (a copy of the original is kept as <file>.orig) */
function injectBug(root, cfg) {
  const f = path.resolve(root, cfg.dut.files[0]);
  const orig = f + '.orig';
  if (fs.existsSync(orig)) return { already: true, file: f };
  const text = fs.readFileSync(f, 'utf8');
  let bug = null, what = '';
  // the demo adder: drop the carry-in term of the carry-out (a classic slip)
  if (/assign\s+cout\s*=\s*\(a\s*&\s*b\)\s*\|\s*\(cin\s*&\s*\(a\s*\^\s*b\)\)\s*;/.test(text)) {
    bug = text.replace(/assign\s+cout\s*=\s*\(a\s*&\s*b\)\s*\|\s*\(cin\s*&\s*\(a\s*\^\s*b\)\)\s*;/, 'assign cout = (a & b);   // BUG (demo): carry-in no longer propagates');
    what = 'cout = (a & b)   — the carry-in no longer propagates';
  } else {
    // any other design: the first operator mutation that is not formally equivalent
    const mu = require('./mutate').mutantsOf(text).find(x => /& → \||\+ → -|== → !=/.test(x.rule));
    if (!mu) throw new Error('no place to plant a bug was found in ' + path.basename(f));
    bug = mu.text; what = `${mu.rule} on line ${mu.line}: ${mu.after}`;
  }
  fs.writeFileSync(orig, text);
  fs.writeFileSync(f, bug);
  return { file: f, what };
}
function restore(root, cfg) {
  const f = path.resolve(root, cfg.dut.files[0]);
  if (!fs.existsSync(f + '.orig')) return false;
  fs.writeFileSync(f, fs.readFileSync(f + '.orig'));
  fs.unlinkSync(f + '.orig');
  return true;
}
const bugActive = (root, cfg) => fs.existsSync(path.resolve(root, cfg.dut.files[0]) + '.orig');

/** Write a finished dashboard from recorded results so the demo opens without Docker or a simulator. */
function writePrebuilt(root) {
  const cfg = runner.loadConfig(root);
  const dut = tbgen.resolveDut(cfg, root, {}, f => fs.readFileSync(f, 'utf8'));
  const model = tbgen.buildModel(cfg, dut.ports, dut.paramValues);
  const runId = '20261223-120000';
  const runDir = path.join(root, 'runs', runId);
  fs.mkdirSync(path.join(runDir, 'tests', 'default', 'smoke', '1'), { recursive: true });
  fs.writeFileSync(path.join(runDir, 'config.json'), JSON.stringify(cfg, null, 2));
  const bins = (model.bins || []).map((b, i) => ({
    id: b.id, scenario: b.scenario, desc: b.desc, cond: b.cond, stimulus: b.stimulus,
    hits: i === 0 ? 0 : 3, state: i === 0 ? 'unhit' : 'hit',
    contributors: i === 0 ? [] : [{ test: 'smoke', seed: 1, config: 'default', hits: 3 }],
    attribution: 'prebuilt demo', waiver: null, scenarioTitle: '', scenarioTest: 'smoke',
    suggestion: i === 0 ? { kind: 'new stimulus may be needed', reason: 'This bin is empty in the prebuilt demo so the hole-to-sequence draft can be opened.', stimulus: b.stimulus } : null
  }));
  const hit = bins.filter(b => b.state === 'hit').length;
  const pct = bins.length ? Math.round(hit * 10000 / bins.length) / 100 : null;
  const runs = [
    { config: 'default', test: 'smoke', seed: 1, params: {}, status: 'PASS', stage: null, nextAction: null, time: 0.12, code: 0, dir: 'tests/default/smoke/1', command: 'prebuilt demo', errors: 0, checks: 8, firstError: null, classification: null, failureDir: null, signature: null, waves: false, scenarios: {}, bins: Object.fromEntries(bins.map(b => [b.id, b.hits])) },
    { config: 'default', test: 'random', seed: 2, params: {}, status: 'FAIL', stage: 'test', nextAction: 'Open the failure group and the triage notes.', time: 0.2, code: 0, dir: 'tests/default/random/2', command: 'prebuilt demo', errors: 1, checks: 8, firstError: 'sum expected 0x9 got 0x8 @40ns (SC-ADD-001)', classification: { kind: 'mismatch', label: 'Scoreboard mismatch', stage: 'test' }, failureDir: 'failures/random/2', signature: 'mismatch:sum:SC-ADD-001', waves: false, scenarios: {}, bins: {} }
  ];
  fs.mkdirSync(path.join(runDir, 'failures', 'random', '2'), { recursive: true });
  fs.writeFileSync(path.join(runDir, 'failures', 'random', '2', 'triage.md'), '# Triage\n\nScoreboard mismatch on `sum`. This is a prebuilt demo result, not a live simulation.\n');
  fs.writeFileSync(path.join(runDir, 'tests', 'default', 'smoke', '1', 'sim.log'), 'DVFLOW_RESULT PASS errors=0 checks=8\n');
  const res = {
    meta: { runId, started: '2026-12-23T12:00:00.000Z', finished: '2026-12-23T12:00:02.000Z', root, dut: cfg.dut.top, template: cfg.template, language: 'sv', simulator: 'icarus', simLabel: 'prebuilt demo (no simulator)', simVersion: '', simAvailable: true, simReason: '', simSource: 'prebuilt', suite: 'full', tests: cfg.tests, seeds: [1, 2], configs: ['default'], waves: false, coverage: { code: false, functional: true, mode: 'functional' }, capabilities: {}, unsupported: [], host: 'demo' },
    totals: { runs: 2, pass: 1, fail: 1, timeout: 0, error: 0, incomplete: 0, blocked: 0, license: 0, cancelled: 0, notChecked: 0 },
    runs, builds: [{ config: 'default', params: {}, failed: false, blocked: false, errors: [], commands: ['prebuilt'], log: 'build/default/build.log' }],
    coverage: { functional: { pct }, types: [{ type: 'Functional (testbench bins)', state: 'reported', pct, hit, total: bins.length, note: 'prebuilt demo results' }] },
    bins, scenarios: (model.scenarios || []).map(s => ({ ...s, execution: 'passed', coverage: 'partial', planned: false, runs: [] })),
    requirements: (model.requirements || []).map(q => ({ id: q.id, text: q.text, scenarios: (model.scenarios || []).filter(s => s.req === q.id).map(s => s.id), execution: 'passed', coveragePct: pct })),
    signatures: [{ signature: 'mismatch:sum:SC-ADD-001', kind: 'Scoreboard mismatch', first: runs[1].firstError, runs: [{ test: 'random', seed: 2, config: 'default', failureDir: 'failures/random/2' }] }],
    comparison: null, waivers: []
  };
  fs.writeFileSync(path.join(runDir, 'results.json'), JSON.stringify(res, null, 2));
  fs.mkdirSync(path.join(root, 'runs'), { recursive: true });
  fs.writeFileSync(path.join(root, 'runs', 'latest.txt'), runId + '\n');
  const report = require('./report').write(root, res);
  return { runId, report };
}

module.exports = { proposeConfig, init, injectBug, restore, bugActive, writePrebuilt };
