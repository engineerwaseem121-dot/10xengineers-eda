'use strict';
/*
 * Project layout: one place that knows where generated files live.
 *
 *   <project>/
 *     dvflow.json            DUT + behaviour spec
 *     Makefile, dvflow.sh, dvflow.cmd
 *     design/                RTL plus design.f (the one RTL list, paths relative to design/)
 *     testplan/              testplan.yaml (edited by you) + testplan.xlsx (results, rewritten by every run)
 *     tb_sv/                 self-checking SystemVerilog testbench  (legacy: simple_sv_tb/, tb/)
 *       tb_<top>.sv  tb.f  README.md
 *       sim/Makefile  sim/out/<simulator>/{build,waves,reports,coverage}
 *     uvm/                   UVM environment                        (legacy: uvm_tb/)
 *       tb_top.sv  tb.f  README.md
 *       components/          pkg, interface, cfg, seq_item, sequencer, driver, monitor, agent, env, scoreboard, coverage
 *       sequences/           <top>_sequences.sv
 *       tests/               <top>_tests.sv
 *       sim/                 Makefile, run.do, run.sh, run.bat, out/<simulator>/{build,waves,reports,coverage}
 *     tb_cocotb/             cocotb (Python) testbench              (legacy: cocotb_simple_tb/, cocotb/)
 *       tb_<top>.py  tb.f  README.md
 *       sim/Makefile  sim/out/<simulator>/{build,waves,reports,coverage}
 *     pyuvm/                 pyuvm, same shape as uvm/              (legacy: pyuvm_tb/)
 *       tb_top.py  tb.f  README.md
 *       components/, sequences/, tests/
 *       sim/Makefile  sim/out/<simulator>/{build,waves,reports,coverage}
 *     runs/                  one folder per run
 *
 * Projects made by older versions (tb/, uvm/, cocotb/, simple_sv_tb/, uvm_tb/, cocotb_simple_tb/, pyuvm_tb/)
 * keep working: every lookup falls back to the old place, and regenerating writes the new names.
 */
const fs = require('fs');
const path = require('path');

const PLAN_DIR = 'testplan';
// tb_top + tb.f live at the testbench root. Each testbench builds from sim/ into sim/out/<simulator>/.
const UVM_SUBDIRS = ['components', 'sequences', 'tests', 'agents', 'sim'];
/** pyuvm mirrors the UVM layout, including sim/Makefile and sim/out/<simulator>/. */
const PYUVM_SUBDIRS = ['components', 'sequences', 'tests', 'sim'];

/** Canonical (new) folder names written by Generate Testbench. */
const DIRS = {
  simpleSv: 'tb_sv',
  uvm: 'uvm',
  cocotb: 'tb_cocotb',
  pyuvm: 'pyuvm'
};

/**
 * Older folder names still accepted for discovery and runs (newest first):
 *   simpleSv: 0.20–0.24 'simple_sv_tb', pre-0.20 'tb'
 *   cocotb:   0.20–0.24 'cocotb_simple_tb', pre-0.20 'cocotb'
 *   uvm:      0.20–0.24 'uvm_tb' (pre-0.20 flat 'uvm' is the same as the new canonical name)
 *   pyuvm:    0.20–0.24 'pyuvm_tb'
 */
const LEGACY = {
  simpleSv: ['simple_sv_tb', 'tb'],
  uvm: ['uvm_tb'],
  cocotb: ['cocotb_simple_tb', 'cocotb'],
  pyuvm: ['pyuvm_tb']
};

/** Prefer the new folder when it exists; else the newest legacy one that exists; else the new name for writing. */
function resolveDir(root, kind) {
  const neu = DIRS[kind];
  if (neu && fs.existsSync(path.join(root, neu))) return neu;
  for (const old of LEGACY[kind] || []) if (fs.existsSync(path.join(root, old))) return old;
  return neu;
}

/** Does the new or any legacy folder for `kind` (optionally a file inside it) exist? */
function existsIn(root, kind, tail) {
  const names = [DIRS[kind], ...(LEGACY[kind] || [])];
  return names.some(n => n && fs.existsSync(path.join(root, tail ? path.join(n, tail) : n)));
}

function simpleSvDir(root) { return resolveDir(root, 'simpleSv'); }
function uvmDir(root) { return resolveDir(root, 'uvm'); }
function cocotbDir(root) { return resolveDir(root, 'cocotb'); }
function pyuvmDir(root) { return resolveDir(root, 'pyuvm'); }

function hasSimpleSv(root) {
  return existsIn(root, 'simpleSv');
}
function hasUvm(root) {
  return existsIn(root, 'uvm', 'tb.f') || existsIn(root, 'uvm', 'files.f') || existsIn(root, 'uvm', 'tb_top.sv');
}
function hasCocotb(root) {
  return existsIn(root, 'cocotb', path.join('sim', 'Makefile')) || existsIn(root, 'cocotb', 'Makefile');
}
function hasPyuvm(root) {
  return existsIn(root, 'pyuvm', path.join('sim', 'Makefile')) || existsIn(root, 'pyuvm', 'Makefile');
}
/** Directory that holds the testbench Makefile: sim/ when present, otherwise the testbench root (older layouts). */
function simMake(root, kind) {
  const name = resolveDir(root, kind);
  const sim = path.join(root, name, 'sim', 'Makefile');
  if (fs.existsSync(sim)) return { name, dir: path.join(root, name, 'sim'), rel: name + '/sim' };
  return { name, dir: path.join(root, name), rel: name };
}
function hasAnyTb(root) {
  return hasSimpleSv(root) || hasUvm(root) || hasCocotb(root) || hasPyuvm(root);
}

/**
 * generated UVM file -> sub-folder of uvm/ ('' = uvm/ root).
 * Layout: tb_top.sv + tb.f + README.md at the root; all UVM building blocks in components/;
 * stimulus in sequences/; test classes in tests/; run scripts in sim/.
 */
function uvmSub(file, top) {
  const b = path.basename(file);
  if (b === 'tb_top.sv' || b === 'files.f' || b === 'design.f' || b === 'tb.f' || b === 'README.md') return '';
  if (b === top + '_sequences.sv') return 'sequences';
  if (b === top + '_tests.sv') return 'tests';
  if (['run.do', 'Makefile', 'run.sh', 'run.bat'].includes(b)) return 'sim';
  // everything else (pkg, interface, cfg, seq_item, sequencer, driver, monitor, agent, env, scoreboard, coverage, assertions)
  if (b === top + '_if.sv' || b === top + '_assertions.sv' || b === top + '_pkg.sv') return 'components';
  if (['_cfg.sv', '_seq_item.sv', '_sequencer.sv', '_driver.sv', '_monitor.sv', '_agent.sv', '_env.sv', '_scoreboard.sv', '_coverage.sv'].some(s => b === top + s)) return 'components';
  return '';
}

/* ---------------- test plan */
const planYamlNew = root => path.join(root, PLAN_DIR, 'testplan.yaml');
const planYamlOld = root => path.join(root, 'testplan.yaml');
/** where testplan.yaml is: testplan/, unless only an old-layout plan (project root) exists */
function planYaml(root) { return !fs.existsSync(planYamlNew(root)) && fs.existsSync(planYamlOld(root)) ? planYamlOld(root) : planYamlNew(root); }
function planXlsx(root) { return path.join(path.dirname(planYaml(root)), 'testplan.xlsx'); }
/** project-relative path of testplan.yaml, '/' separated */
function planYamlRel(root) { return path.relative(root, planYaml(root)).split(path.sep).join('/'); }
/** remove an old-layout plan once the new one exists (its content was merged into the new one) */
function retireOldPlan(root) {
  if (!fs.existsSync(planYamlNew(root))) return false;
  let moved = false;
  for (const f of ['testplan.yaml', 'testplan.xlsx']) {
    const p = path.join(root, f);
    if (fs.existsSync(p)) { try { fs.unlinkSync(p); moved = true; } catch (e) { /* open in Excel */ } }
  }
  return moved;
}

/* ---------------- UVM */
/** uvm_tb/<sub>/<file> (or legacy uvm/), new layout preferred */
function uvmPath(root, top, file) {
  const base = uvmDir(root);
  const nw = path.join(root, base, uvmSub(file, top), file);
  const oldFlat = path.join(root, base, file);
  return fs.existsSync(nw) || !fs.existsSync(oldFlat) ? nw : oldFlat;
}
/**
 * After generating the new layout: flat files left by an older version would shadow the new ones (the package
 * includes them by name), so they move to <uvmDir>/_old_flat_layout/ (kept, in case you had edited them).
 */
function retireFlatUvm(root, top) {
  const dir = path.join(root, uvmDir(root));
  if (!fs.existsSync(path.join(dir, 'components', top + '_pkg.sv'))) return [];
  const moved = [];
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (!uvmSub(f, top) || !fs.statSync(p).isFile()) continue;
    const bk = path.join(dir, '_old_flat_layout');
    fs.mkdirSync(bk, { recursive: true });
    fs.renameSync(p, path.join(bk, f));
    moved.push(f);
  }
  return moved;
}

/* ---------------- pyuvm (mirrors the UVM layout, Python modules) */
/** generated pyuvm file -> sub-folder of pyuvm/ ('' = pyuvm/ itself: tb_top.py, tb.f, README) */
function pyuvmSub(file, top) {
  const b = path.basename(file);
  if (b === 'tb_top.py' || b === `test_${top}.py` || b === 'tb.f' || b === 'README.md' || b === 'conftest.py') return '';
  if (b === 'Makefile') return 'sim';
  if (b === `${top}_model.py` || b === `${top}_harness.py`) return 'tb';
  if ([`${top}_seq_item.py`, `${top}_driver.py`, `${top}_monitor.py`, `${top}_agent.py`].includes(b)) return 'agent';
  if (b === `${top}_sequences.py`) return 'sequences';
  if ([`${top}_env.py`, `${top}_scoreboard.py`, `${top}_coverage.py`].includes(b)) return 'env';
  if (b === `${top}_tests.py`) return 'tests';
  return '';
}
/** the module that holds the @pyuvm.test() classes (pyuvm/tests/<top>_tests.py), new layout preferred */
function pyuvmTestsPath(root, top) {
  const base = pyuvmDir(root);
  const nw = path.join(root, base, 'tests', `${top}_tests.py`);
  const flat = path.join(root, base, `test_${top}.py`);   // 0.20–0.24 single-file layout
  return fs.existsSync(nw) ? nw : flat;
}

module.exports = {
  PLAN_DIR, UVM_SUBDIRS, PYUVM_SUBDIRS, DIRS, LEGACY,
  resolveDir, existsIn, simpleSvDir, uvmDir, cocotbDir, pyuvmDir, simMake,
  hasSimpleSv, hasUvm, hasCocotb, hasPyuvm, hasAnyTb,
  uvmSub, pyuvmSub, pyuvmTestsPath, planYaml, planXlsx, planYamlRel, retireOldPlan, uvmPath, retireFlatUvm
};
