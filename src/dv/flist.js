'use strict';
/*
 * One RTL list for every testbench.
 *
 *   design/design.f     RTL. One path per line, relative to design/. Add a file here.
 *   <tb>/tb.f           that testbench only. Paths relative to the testbench folder.
 *   <tb>/sim/Makefile   builds that testbench. Output goes to <tb>/sim/out/.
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

function parse(text) {
  const incdirs = [], files = [];
  for (const line of String(text).split(/\r?\n/)) {
    let s = line.trim();
    if (!s || s.startsWith('//') || s.startsWith('#')) continue;
    const slash = s.indexOf('//');
    if (slash >= 0) s = s.slice(0, slash).trim();
    if (!s || s.startsWith('-f ')) continue;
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
  return `# RTL is listed in design/design.f (paths relative to design/). Add a design file there, not in this Makefile.
# This testbench's files are listed in ../tb.f. Build products go in out/.
SIM_BUILD := out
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
.PHONY: all clean

ifeq ($(SIM),verilator)
all: out/sim
out/sim:
	mkdir -p out
	verilator --binary --timing -Wno-fatal -Wno-lint -Wno-style --top-module $(TB) -Mdir out -o sim $(COMPILE_ARGS) $(VERILOG_SOURCES)
else
all: out/sim.vvp
out/sim.vvp:
	mkdir -p out
	iverilog -g2012 -o out/sim.vvp -s $(TB) $(COMPILE_ARGS) $(VERILOG_SOURCES)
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
    const p = parse(text);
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
    const p = parse(fs.readFileSync(neu, 'utf8'));
    const toProj = rel => isAbs(rel) ? norm(rel) : norm(path.relative(root, path.resolve(path.join(root, DESIGN_DIR), rel)));
    return { incdirs: p.incdirs.map(toProj), files: p.files.map(toProj) };
  }
  if (fs.existsSync(old)) return parse(fs.readFileSync(old, 'utf8'));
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
  settleFile, settleFiles, relToDesign, sourcesText, readProject, relocateRootRtl
};
