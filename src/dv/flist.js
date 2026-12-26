'use strict';
/*
 * One RTL list for every testbench.
 *
 *   design/design.f     RTL. One path per line, relative to design/. Add a file here.
 *   <tb>/tb.f           that testbench only. Paths relative to the testbench folder.
 *   <tb>/sim/Makefile   builds that testbench into <tb>/sim/out/<simulator>/{build,waves,reports,coverage}.
 *
 * A file that sits in the project root is treated as design/<file>. The write step moves it.
 * Makefiles read design.f and tb.f directly. There is no read_design.py and no per-testbench design.f.
 */
const fs = require('fs');
const path = require('path');

const DESIGN_DIR = 'design';
const HEADER_DESIGN = '// Design sources. One path per line, relative to this folder (design/). Add a file here, not in a Makefile.';
const HEADER_TB = '// Testbench sources for this folder. Paths are relative to this folder.';

function norm(p) { return String(p).replace(/\\/g, '/'); }

function isAbs(p) {
  return p.startsWith('/') || /^[A-Za-z]:/.test(p);
}

/** A root-level RTL path is stored under design/. A path that already has a directory stays. */
function settleFile(p) {
  const n = norm(p);
  if (!n || n.includes('/')) return n;
  return DESIGN_DIR + '/' + n;
}

function settleFiles(files) { return (files || []).map(settleFile); }

/** Path as it is written in design/design.f (relative to design/). */
function relToDesign(projectPath) {
  const n = norm(projectPath);
  if (n === DESIGN_DIR) return '.';
  if (n.startsWith(DESIGN_DIR + '/')) return n.slice(DESIGN_DIR.length + 1);
  if (isAbs(n) || n.startsWith('../')) return n;
  return '../' + n;
}

function parse(text, baseDir, seen) {
  const incdirs = [], files = [];
  seen = seen || new Set();
  for (const line of String(text).split(/\r?\n/)) {
    let s = line.trim();
    if (!s || s.startsWith('//') || s.startsWith('#')) continue;
    const slash = s.indexOf('//');
    if (slash >= 0) s = s.slice(0, slash).trim();
    if (!s) continue;
    if (s.startsWith('-f ') || s.startsWith('-F ')) {
      if (!baseDir) continue;
      const nested = s.slice(3).trim().replace(/^["']|["']$/g, '');
      const abs = path.resolve(baseDir, nested);
      if (seen.has(abs) || !fs.existsSync(abs)) continue;
      seen.add(abs);
      const inner = parse(fs.readFileSync(abs, 'utf8'), path.dirname(abs), seen);
      const up = d => isAbs(d) ? d : norm(path.relative(baseDir, path.resolve(path.dirname(abs), d)));
      incdirs.push(...inner.incdirs.map(up));
      files.push(...inner.files.map(up));
      continue;
    }
    if (s.startsWith('+incdir+')) incdirs.push(s.slice(8));
    else files.push(s);
  }
  return { incdirs, files };
}

function designText(files, incdirs) {
  const lines = [HEADER_DESIGN];
  for (const d of incdirs || []) if (d) lines.push('+incdir+' + norm(d));
  for (const f of files || []) lines.push(norm(f));
  return lines.join('\n') + '\n';
}

/** design/design.f from the DUT config. Paths are relative to design/. */
function projectDesign(cfg) {
  const dut = (cfg && cfg.dut) || {};
  const files = settleFiles(dut.files || []);
  const incRel = [];
  const addInc = d => { const r = relToDesign(d); if (r && !incRel.includes(r)) incRel.push(r); };
  addInc(DESIGN_DIR);
  for (const d of dut.incdirs || []) addInc(d);
  for (const f of files) {
    const d = f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : '';
    if (d) addInc(d);
  }
  return designText(files.map(relToDesign), incRel);
}

const OUT_PARTS = ['build', 'waves', 'reports', 'coverage'];

/** Empty out/<simulator>/{build,waves,reports,coverage} so the tree exists before the first run. */
function outKeeps(sims) {
  const files = {};
  for (const s of sims || ['icarus', 'verilator']) {
    for (const p of OUT_PARTS) files[`out/${s}/${p}/.gitkeep`] = '';
  }
  return files;
}

/**
 * Makefile fragment. SIM is set by the caller (SIM ?= icarus) before this text.
 * Each simulator gets its own tree, so switching SIM does not overwrite the other build.
 */
function outLayout() {
  return [
    '# One folder per simulator, so a Verilator build does not overwrite Icarus.',
    '#   out/<simulator>/build      objects and the simulator binary',
    '#   out/<simulator>/waves      waveforms',
    '#   out/<simulator>/reports    functional coverage, cocotb results, text reports',
    '#   out/<simulator>/coverage   line / branch / toggle data',
    'OUT := out/$(SIM)',
    'SIM_BUILD := $(OUT)/build',
    '$(shell mkdir -p $(OUT)/build $(OUT)/waves $(OUT)/reports $(OUT)/coverage)',
    'export DVFLOW_COV_YAML ?= $(CURDIR)/$(OUT)/reports/functional_coverage.yml',
    'export COCOTB_RESULTS_FILE ?= $(CURDIR)/$(OUT)/reports/results.xml',
    ''
  ].join('\n');
}

/** After cocotb's Makefile.sim: keep "make" as the run, then move stray dumps into OUT. */
function simTail() {
  return [
    '',
    '# "make" still runs the test, then files left next to the Makefile are moved apart.',
    '.PHONY: collect-out dvflow',
    'collect-out:',
    '\t@mkdir -p $(OUT)/build $(OUT)/waves $(OUT)/reports $(OUT)/coverage',
    '\t@if [ -f $(OUT)/build/results.xml ]; then mv -f $(OUT)/build/results.xml $(OUT)/reports/; fi',
    '\t@for f in $(OUT)/build/*.fst $(OUT)/build/*.vcd; do if [ -f $$f ]; then mv -f $$f $(OUT)/waves/; fi; done',
    '\t@for f in dump.vcd dump.fst waves.vcd waves.fst coverage.dat functional_coverage.yml results.xml transcript; do \\',
    '\t  if [ -f $$f ]; then \\',
    '\t    case $$f in \\',
    '\t      coverage.dat) mv -f $$f $(OUT)/coverage/ ;; \\',
    '\t      functional_coverage.yml|results.xml|transcript) mv -f $$f $(OUT)/reports/ ;; \\',
    '\t      *) mv -f $$f $(OUT)/waves/ ;; \\',
    '\t    esac; \\',
    '\t  fi; \\',
    '\tdone',
    'dvflow: sim collect-out',
    '.DEFAULT_GOAL := dvflow',
    ''
  ].join('\n');
}

/** Verilator code-coverage file written by a cocotb/pyuvm make, old mixed locations included. */
function findCoverageDat(dir, simId) {
  const sim = simId || 'verilator';
  const cands = [
    path.join(dir, 'out', sim, 'coverage', 'coverage.dat'),
    path.join(dir, 'out', sim, 'build', 'coverage.dat'),
    path.join(dir, 'coverage.dat'),
    path.join(dir, 'out', 'coverage.dat'),
    path.join(dir, 'sim_build', 'coverage.dat')
  ];
  return cands.find(f => fs.existsSync(f)) || null;
}

/** cocotb-coverage YAML written by a cocotb/pyuvm make. */
function findFuncYaml(dir, simId) {
  const sim = simId || 'verilator';
  const cands = [
    path.join(dir, 'out', sim, 'reports', 'functional_coverage.yml'),
    path.join(dir, 'functional_coverage.yml'),
    path.join(dir, 'out', 'reports', 'functional_coverage.yml'),
    path.join(dir, 'sim_build', 'functional_coverage.yml')
  ];
  return cands.find(f => fs.existsSync(f)) || null;
}

/** Drop one simulator's objects so the next build picks up --coverage. Other simulators stay. */
function resetSimBuild(dir, simId) {
  for (const sub of ['sim_build', path.join('out', simId, 'build')]) {
    try { fs.rmSync(path.join(dir, sub), { recursive: true, force: true }); } catch (e) { /* rebuild */ }
  }
  try { fs.rmSync(path.join(dir, 'out', simId, 'coverage', 'coverage.dat'), { force: true }); } catch (e) { /* none yet */ }
}

function tbText(files, incdirs) {
  const lines = [HEADER_TB];
  for (const d of incdirs || []) if (d) lines.push('+incdir+' + norm(d));
  for (const f of files || []) lines.push(norm(f));
  return lines.join('\n') + '\n';
}

/**
 * Makefile lines used from <tb>/sim.
 * design.f paths are relative to design/; tb.f paths are relative to the testbench folder.
 * Python testbenches pass { verilogTb: false } so tb.f is not compiled as Verilog.
 */
function makeSources(opts) {
  const verilogTb = !opts || opts.verilogTb !== false;
  const tb = verilogTb
    ? `VERILOG_SOURCES += $(addprefix ../,$(filter-out +incdir+% -f%,$(call _lines,$(TB_F))))
COMPILE_ARGS += $(patsubst +incdir+%,-I../%,$(filter +incdir+%,$(call _lines,$(TB_F))))
`
    : `# tb.f lists the Python files. They are imported, not compiled as Verilog.
export PYTHONPATH := $(CURDIR)/..:$(CURDIR)/../components:$(CURDIR)/../sequences:$(CURDIR)/../tests$(if $(PYTHONPATH),:$(PYTHONPATH),)
`;
  return `${outLayout()}# RTL is listed in design/design.f (paths relative to design/). Add a design file there, not in this Makefile.
# This testbench's files are listed in ../tb.f.
DESIGN_F := ../../design/design.f
TB_F := ../tb.f
_lines = $(shell sed -e 's/\\#.*//' -e 's://.*::' -e '/^[[:space:]]*$$/d' $(1))
VERILOG_SOURCES += $(addprefix ../../design/,$(filter-out +incdir+% -f%,$(call _lines,$(DESIGN_F))))
COMPILE_ARGS += $(patsubst +incdir+%,-I../../design/%,$(filter +incdir+%,$(call _lines,$(DESIGN_F))))
${tb}`;
}

/** Icarus (default) or Verilator Makefile for tb_sv/sim. */
function svMakefile(top) {
  return `# SystemVerilog testbench. From this folder:  make    or    make SIM=verilator
SIM ?= icarus
TOP ?= ${top}
TB ?= tb_${top}
${makeSources({ verilogTb: true })}
.PHONY: all run clean

ifeq ($(SIM),verilator)
all: $(OUT)/build/sim
$(OUT)/build/sim:
	mkdir -p $(OUT)/build $(OUT)/waves $(OUT)/reports $(OUT)/coverage
	verilator --binary --timing -Wno-fatal -Wno-lint -Wno-style --top-module $(TB) -Mdir $(OUT)/build -o sim $(COMPILE_ARGS) $(VERILOG_SOURCES)
run: all
	cd $(OUT)/waves && $(CURDIR)/$(OUT)/build/sim +WAVES
else
all: $(OUT)/build/sim.vvp
$(OUT)/build/sim.vvp:
	mkdir -p $(OUT)/build $(OUT)/waves $(OUT)/reports $(OUT)/coverage
	iverilog -g2012 -o $(OUT)/build/sim.vvp -s $(TB) $(COMPILE_ARGS) $(VERILOG_SOURCES)
run: all
	cd $(OUT)/waves && vvp $(CURDIR)/$(OUT)/build/sim.vvp +WAVES
endif

clean:
	rm -rf out
`;
}

/** Expand design/design.f and <tb>/tb.f into one file list whose paths are relative to `cwd`. */
function sourcesText(root, tbName, cwd) {
  const designBase = path.join(root, DESIGN_DIR);
  const tbBase = path.join(root, tbName);
  const chunks = [];
  const add = (base, text) => {
    const p = parse(text, base);
    for (const d of p.incdirs) chunks.push('+incdir+' + fromBase(base, d, cwd));
    for (const f of p.files) chunks.push(fromBase(base, f, cwd));
  };
  const designF = path.join(designBase, 'design.f');
  const tbF = path.join(tbBase, 'tb.f');
  if (fs.existsSync(designF)) add(designBase, fs.readFileSync(designF, 'utf8'));
  if (fs.existsSync(tbF)) add(tbBase, fs.readFileSync(tbF, 'utf8'));
  return chunks.join('\n') + (chunks.length ? '\n' : '');
}

function fromBase(base, relPath, cwd) {
  if (isAbs(relPath)) return norm(relPath);
  return norm(path.relative(cwd, path.resolve(base, relPath)));
}

/**
 * Project-relative RTL from design/design.f (or a legacy project-root design.f).
 * Returns null when neither list exists.
 */
function readProject(root) {
  const neu = path.join(root, DESIGN_DIR, 'design.f');
  const old = path.join(root, 'design.f');
  if (fs.existsSync(neu)) {
    const p = parse(fs.readFileSync(neu, 'utf8'), path.join(root, DESIGN_DIR));
    const toProj = rel => isAbs(rel) ? norm(rel) : norm(path.relative(root, path.resolve(path.join(root, DESIGN_DIR), rel)));
    return { incdirs: p.incdirs.map(toProj), files: p.files.map(toProj) };
  }
  if (fs.existsSync(old)) return parse(fs.readFileSync(old, 'utf8'), root);
  return null;
}

/** Move root-level DUT files into design/ and point dvflow.json at the new paths. */
function relocateRootRtl(root) {
  const cfgPath = path.join(root, 'dvflow.json');
  if (!fs.existsSync(cfgPath)) return [];
  let cfg;
  try { cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { return []; }
  if (!cfg.dut || !Array.isArray(cfg.dut.files)) return [];
  const moved = [];
  let changed = false;
  cfg.dut.files = cfg.dut.files.map(f => {
    const n = norm(f);
    const base = n.startsWith(DESIGN_DIR + '/') ? n.slice(DESIGN_DIR.length + 1) : n;
    if (base.includes('/')) return n;
    const src = path.join(root, base);
    const dst = path.join(root, DESIGN_DIR, base);
    if (fs.existsSync(src) && path.resolve(src) !== path.resolve(dst)) {
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      if (!fs.existsSync(dst)) fs.renameSync(src, dst);
      moved.push(base);
      changed = true;
      return DESIGN_DIR + '/' + base;
    }
    if (n !== DESIGN_DIR + '/' + base && fs.existsSync(dst)) { changed = true; return DESIGN_DIR + '/' + base; }
    return n.startsWith(DESIGN_DIR + '/') ? n : (fs.existsSync(dst) ? DESIGN_DIR + '/' + base : n);
  });
  if (changed) fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + '\n');
  return moved;
}

module.exports = {
  DESIGN_DIR, parse, designText, projectDesign, tbText, makeSources, svMakefile,
  outKeeps, outLayout, simTail, findCoverageDat, findFuncYaml, resetSimBuild,
  settleFile, settleFiles, relToDesign, sourcesText, readProject, relocateRootRtl
};
