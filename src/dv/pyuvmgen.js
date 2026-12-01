'use strict';
/*
 * pyuvm (Python UVM) testbench generator.
 *
 * Emits a real pyuvm environment that mirrors the UVM (SystemVerilog) layout — one folder per role —
 * but is written in Python and runs on top of cocotb:
 *
 *   pyuvm/
 *     tb_top.py                     cocotb entry module (puts the sub-folders on sys.path, imports the tests)
 *     tb.f
 *     sim/Makefile                  cocotb/pyuvm build (Icarus default, Verilator)
 *     sim/out/<simulator>/          build, waves, reports, coverage
 *     components/
 *       <top>_model.py              reference model + clocking helpers + functional coverage (shared with the cocotb flow)
 *       <top>_seq_item.py           uvm_sequence_item (one stimulus vector / reset / drain marker)
 *       <top>_driver.py             uvm_driver: drives the DUT and checks it against the model each step
 *       <top>_monitor.py            uvm_monitor (passive observer)
 *       <top>_agent.py              uvm_agent (sequencer + driver + monitor)
 *       <top>_scoreboard.py         uvm_component holding the reference-model checker
 *       <top>_coverage.py           cocotb-coverage functional coverage subscriber
 *       <top>_env.py                uvm_env
 *     sequences/
 *       <top>_sequences.py          base sequence + one sequence per test (the scenarios of that test)
 *     tests/
 *       <top>_tests.py              base test + one @pyuvm.test() per test
 *
 * The reference model, clocking and checker come verbatim from the cocotb generator (a proven, tested path),
 * so the pyuvm driver/scoreboard behave exactly like the cocotb testbench; the pyuvm layer adds the UVM shape.
 *
 * generate(root, cfg) -> { files: { 'pyuvm/...': text, ... }, template, scenarios }
 */
const L = require('./layout');

const DIR = () => L.DIRS.pyuvm;
const sani = s => String(s).replace(/\W/g, '_');

/** Turn a cocotb scenario body line into a pyuvm sequence call (items instead of direct driving). */
function translate(line) {
  return line
    .replace(/await step\(chk, dut, m, /g, 'await self._item(')
    .replace(/await apply\(chk, dut, /g, 'await self._item(')
    .replace(/await do_reset\(dut, m\)/g, 'await self._reset()')
    .replace(/await m\.drain\(chk, dut\)/g, 'await self._drain()');
}

/** Parse the cocotb test module into the shared model text + per-test ordered scenario segments. */
function parseCocotb(text) {
  const cut = text.indexOf('@cocotb.test()');
  const model = (cut >= 0 ? text.slice(0, cut) : text).replace(/\s+$/, '') + '\n';
  const isComb = !/\nasync def step\(/.test(text);
  const tests = [];
  if (cut >= 0) {
    for (const chunk of text.slice(cut).split('@cocotb.test()')) {
      const head = chunk.match(/async def (\w+)\(dut\):/);
      if (!head) continue;
      const name = head[1];
      const segs = [];
      let cur = null;
      for (const line of chunk.split('\n')) {
        const sm = line.match(/^\s*chk\.scenario\(\s*"([^"]+)"/);
        if (sm) { cur = { sid: sm[1], body: [] }; segs.push(cur); continue; }
        if (/^\s*chk\.finish\(\)/.test(line)) { cur = null; continue; }
        if (cur) cur.body.push(line);
      }
      tests.push({ name, segs });
    }
  }
  return { model, isComb, tests };
}

function sequencesPy(top, parsed) {
  const base = `import random as _random

from pyuvm import *
from ${top}_model import *          # noqa: F401,F403  (SEED, ITERATIONS, helpers used by the bodies below)
from ${top}_seq_item import ${top}_seq_item


class ${top}_base_seq(uvm_sequence):
    """Sends one stimulus vector (or a reset / drain marker) per item to the driver."""

    def __init__(self, name="seq"):
        super().__init__(name)
        self._scenario = "SC-NONE"

    async def _send(self, kind, vals=None):
        it = ${top}_seq_item("it")
        it.kind = kind
        it.vals = dict(vals) if vals else {}
        it.scenario = self._scenario
        await self.start_item(it)
        await self.finish_item(it)

    async def _item(self, vals):
        await self._send("vals", vals)

    async def _reset(self):
        await self._send("reset")

    async def _drain(self):
        await self._send("drain")
`;
  const classes = parsed.tests.map(t => {
    const sids = t.segs.map(s => s.sid).join(', ') || '(none)';
    const bodyLines = [];
    for (const seg of t.segs) {
      bodyLines.push(`        self._scenario = ${JSON.stringify(seg.sid)}`);
      for (const l of seg.body) bodyLines.push(l.trim() === '' ? '' : '    ' + translate(l));
    }
    const body = bodyLines.length ? bodyLines.join('\n') : '        pass';
    return `class ${top}_${t.name}_seq(${top}_base_seq):
    """Scenarios of the '${t.name}' test: ${sids}."""

    async def body(self):
        rnd = _random.Random(SEED)
${body}
`;
  }).join('\n\n');
  return base + '\n\n' + classes;
}

function driverPy(top, isComb) {
  const setup = isComb ? '' : `        self.model = Model()
        await start_clock(dut)
        await do_reset(dut, self.model)
`;
  const onReset = isComb ? '                pass   # combinational DUT: no reset' : '                await do_reset(dut, self.model)';
  const onDrain = isComb ? '                pass' : '                await self.model.drain(self.sb.chk, dut)';
  const onVals = isComb ? '                await apply(self.sb.chk, dut, it.vals)' : '                await step(self.sb.chk, dut, self.model, it.vals)';
  return `import cocotb

from pyuvm import *
from ${top}_model import *          # noqa: F401,F403  (Model, step/apply, do_reset, start_clock)


class ${top}_driver(uvm_driver):
    """Drives the DUT and checks it against the reference model (the scoreboard owns the checker)."""

    def build_phase(self):
        self.ap = uvm_analysis_port("ap", self)

    async def run_phase(self):
        dut = cocotb.top
        self.sb = ConfigDB().get(self, "", "sb")
        self._cur = None
${setup}        while True:
            it = await self.seq_item_port.get_next_item()
            if it.scenario != self._cur:
                self.sb.chk.scenario(it.scenario)
                self._cur = it.scenario
            if it.kind == "reset":
${onReset}
            elif it.kind == "drain":
${onDrain}
            else:
${onVals}
            self.ap.write(it)
            self.seq_item_port.item_done()
`;
}

function generate(root, cfg) {
  const top = cfg.dut.top;
  const coco = require('./cocotbgen').generate(root, cfg);
  const cocoKey = Object.keys(coco.files).find(k => k.endsWith('.py'));
  if (!cocoKey) throw new Error('cocotb generator produced no Python test file');
  const parsed = parseCocotb(coco.files[cocoKey]);
  const dir = DIR();
  const C = `${dir}/components`;

  const modelPy = `# Shared reference model, clocking and functional coverage for the pyuvm environment.
# Generated by 10xEngineers EDA from dvflow.json — the same model the cocotb (tb_cocotb/) flow uses.
${parsed.model}`;

  const seqItemPy = `import cocotb   # noqa: F401
from pyuvm import *


class ${top}_seq_item(uvm_sequence_item):
    """One driver command: a stimulus vector, or a reset / drain marker, tagged with its scenario id."""

    def __init__(self, name="item"):
        super().__init__(name)
        self.kind = "vals"          # "vals" | "reset" | "drain"
        self.vals = {}              # input port -> value
        self.scenario = "SC-NONE"

    def __str__(self):
        return f"{self.kind} {self.vals} @{self.scenario}"
`;

  const monitorPy = `import cocotb   # noqa: F401
from pyuvm import *


class ${top}_monitor(uvm_monitor):
    """Passive observer. In an active agent the driver drives and checks the DUT and forwards each
    transaction on its analysis port, so this monitor stays idle; it is kept for the standard UVM
    shape and for use in a passive agent."""

    def build_phase(self):
        self.ap = uvm_analysis_port("ap", self)

    async def run_phase(self):
        return
`;

  const agentPy = `import cocotb   # noqa: F401
from pyuvm import *
from ${top}_driver import ${top}_driver
from ${top}_monitor import ${top}_monitor


class ${top}_agent(uvm_agent):
    def build_phase(self):
        super().build_phase()
        self.seqr = uvm_sequencer("seqr", self)
        self.driver = ${top}_driver("driver", self)
        self.monitor = ${top}_monitor("monitor", self)

    def connect_phase(self):
        self.driver.seq_item_port.connect(self.seqr.seq_item_export)
`;

  const scoreboardPy = `import cocotb
from pyuvm import *
from ${top}_model import *          # noqa: F401,F403  (Checker)


class ${top}_scoreboard(uvm_component):
    """Owns the reference-model checker (Checker from ${top}_model). The driver calls chk.check()
    against the model on every step; the test prints the DVFLOW_* summary via chk.finish()."""

    def build_phase(self):
        name = ConfigDB().get(self, "", "test_name")
        self.chk = Checker(cocotb.top, name)
`;

  const coveragePy = `import cocotb   # noqa: F401
from pyuvm import *
from ${top}_model import *          # noqa: F401,F403  (cov_sample / cov_report)


class ${top}_coverage(uvm_component):
    """Functional coverage via the cocotb-coverage library. Coverage is sampled inside the shared
    step()/apply() helpers (so the cocotb and pyuvm flows collect the same bins); this subscriber
    drains the driver's analysis port and prints the coverage summary (DVFLOW_FUNCCOV) at the end."""

    def build_phase(self):
        self.fifo = uvm_tlm_analysis_fifo("fifo", self)
        self.analysis_export = self.fifo.analysis_export

    async def run_phase(self):
        while True:
            await self.fifo.get()

    def report_phase(self):
        cov_report()
`;

  const envPy = `import cocotb   # noqa: F401
from pyuvm import *
from ${top}_agent import ${top}_agent
from ${top}_scoreboard import ${top}_scoreboard
from ${top}_coverage import ${top}_coverage


class ${top}_env(uvm_env):
    def build_phase(self):
        self.agent = ${top}_agent("agent", self)
        self.sb = ${top}_scoreboard("sb", self)
        self.cov = ${top}_coverage("cov", self)
        ConfigDB().set(None, "*", "sb", self.sb)

    def connect_phase(self):
        self.agent.driver.ap.connect(self.cov.analysis_export)
`;

  const testClasses = parsed.tests.map(t => `@pyuvm.test()
class ${top}_${t.name}_test(${top}_base_test):
    """Runs the '${t.name}' scenarios as a pyuvm test."""

    seq_cls = ${top}_${t.name}_seq
    test_name = "${t.name}"
`).join('\n\n');

  const testsPy = `import cocotb   # noqa: F401
import pyuvm
from pyuvm import *
from ${top}_env import ${top}_env
from ${top}_sequences import *      # noqa: F401,F403  (the per-test sequence classes)


class ${top}_base_test(uvm_test):
    seq_cls = None
    test_name = "base"

    def build_phase(self):
        ConfigDB().set(None, "*", "test_name", self.test_name)
        self.env = ${top}_env("env", self)

    async def run_phase(self):
        self.raise_objection()
        if self.seq_cls is not None:
            seq = self.seq_cls("seq")
            await seq.start(self.env.agent.seqr)
        err = None
        try:
            self.env.sb.chk.finish()     # prints DVFLOW_SCENARIO / DVFLOW_RESULT (and asserts on failure)
        except AssertionError as e:
            err = e                       # drop the objection first, or the phase never ends
        self.drop_objection()
        if err is not None:
            raise err


${testClasses}`;

  const entryPy = `# pyuvm entry module (tb_top.py). cocotb loads tests/${top}_tests.py.
# @pyuvm.test() (cocotb 2) stores each test on the tests module under a name that
# starts with "__". "import *" skips those, so they are copied across explicitly.
import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
for _d in ("components", "sequences", "tests"):
    _p = os.path.join(_HERE, _d)
    if _p not in sys.path:
        sys.path.insert(0, _p)

import ${top}_tests as _tests  # noqa: E402

for _name, _obj in vars(_tests).items():
    if type(_obj).__name__ == "Test":
        globals()[_name] = _obj
`;

  const makefilePy = makefile(cfg);

  const readme = `# pyuvm testbench: ${top}

Generated by 10xEngineers EDA from \`dvflow.json\`. This is a full **pyuvm** environment laid out exactly like the SystemVerilog UVM in \`uvm/\` (one folder per role), running on cocotb. The reference model, clocking and checker are shared with the cocotb flow in \`tb_cocotb/\`, so the same scenarios, scenario IDs and verdict apply.

| Path | What it is |
|---|---|
| \`tb_top.py\` | cocotb entry module (imports the pyuvm tests) |
| \`tb.f\` | This testbench's file list. RTL is \`design/design.f\` |
| \`sim/Makefile\`, \`sim/run.sh\`, \`sim/run.bat\`, \`sim/out/<simulator>/\` | Same sim folder as uvm. \`build\`, \`waves\`, \`reports\` and \`coverage\` stay separate for Icarus and Verilator |
| \`components/${top}_model.py\` | reference model + clocking + functional coverage |
| \`components/${top}_seq_item.py\` | transaction (stimulus vector / reset / drain) |
| \`components/${top}_driver.py\` | driver (drives + checks against the model) |
| \`components/${top}_monitor.py\` | passive monitor |
| \`components/${top}_agent.py\` | agent (sequencer + driver + monitor) |
| \`components/${top}_scoreboard.py\` | scoreboard (owns the checker) |
| \`components/${top}_coverage.py\` | cocotb-coverage functional coverage |
| \`components/${top}_env.py\` | environment |
| \`sequences/${top}_sequences.py\` | base sequence + one sequence per test |
| \`tests/${top}_tests.py\` | base test + one \`@pyuvm.test()\` per test |

**Run from VS Code:** **DV: Run Test** → **pyuvm testbench** → simulator → tests. Needs the Docker toolchain (cocotb + pyuvm + cocotb-coverage) or a local install.

**Run by hand:**

\`\`\`
cd pyuvm/sim
make
make SIM=verilator
make COCOTB_TEST_FILTER=${top}_${parsed.tests[0] ? parsed.tests[0].name : 'smoke'}_test COCOTB_RANDOM_SEED=7
\`\`\`
`;

  const flist = require('./flist');
  const tbPy = [
    'tb_top.py',
    `components/${top}_model.py`,
    `components/${top}_seq_item.py`,
    `components/${top}_driver.py`,
    `components/${top}_monitor.py`,
    `components/${top}_agent.py`,
    `components/${top}_scoreboard.py`,
    `components/${top}_coverage.py`,
    `components/${top}_env.py`,
    `sequences/${top}_sequences.py`,
    `tests/${top}_tests.py`
  ];
  const files = {
    [`${dir}/tb_top.py`]: entryPy,
    [`${dir}/sim/Makefile`]: makefilePy,
    ...Object.fromEntries(Object.entries(flist.outKeeps()).map(([rel, text]) => [`${dir}/sim/${rel}`, text])),
    [`${dir}/sim/run.sh`]: `#!/usr/bin/env bash
# usage: ./run.sh [icarus|verilator] [test]
#   ./run.sh
#   ./run.sh verilator
#   ./run.sh icarus ${top}_smoke_test
cd "$(dirname "$0")"
SIM="\${1:-icarus}"
TEST="\${2:-}"
if [ -n "$TEST" ]; then
  make SIM="$SIM" COCOTB_TEST_FILTER="\${TEST}\$"
else
  make SIM="$SIM"
fi
`,
    [`${dir}/sim/run.bat`]: `@echo off
rem usage: run.bat [icarus^|verilator] [test]
cd /d "%~dp0"
set SIM=%1
if "%SIM%"=="" set SIM=icarus
set TEST=%2
if "%TEST%"=="" (
  make SIM=%SIM%
) else (
  make SIM=%SIM% COCOTB_TEST_FILTER=%TEST%$
)
`,
    [`${dir}/README.md`]: readme,
    [`${dir}/tb.f`]: flist.tbText(tbPy, []),
    [`${C}/${top}_model.py`]: modelPy,
    [`${C}/${top}_seq_item.py`]: seqItemPy,
    [`${C}/${top}_driver.py`]: driverPy(top, parsed.isComb),
    [`${C}/${top}_monitor.py`]: monitorPy,
    [`${C}/${top}_agent.py`]: agentPy,
    [`${C}/${top}_scoreboard.py`]: scoreboardPy,
    [`${C}/${top}_coverage.py`]: coveragePy,
    [`${C}/${top}_env.py`]: envPy,
    [`${dir}/sequences/${top}_sequences.py`]: sequencesPy(top, parsed),
    [`${dir}/tests/${top}_tests.py`]: testsPy
  };
  return { files, template: coco.template, scenarios: coco.scenarios };
}

function makefile(cfg) {
  const top = cfg.dut.top;
  const params = Object.entries(cfg.dut.params || {}).map(([k, v]) => `ifeq ($(SIM),icarus)\nCOMPILE_ARGS += -P${top}.${k}=${v}\nelse\nEXTRA_ARGS += -G${k}=${v}\nendif`).join('\n');
  return `# pyuvm Makefile for ${top}: generated by 10xEngineers EDA
#   make                     all tests on Icarus
#   make SIM=verilator       on Verilator
#   make COCOTB_TEST_FILTER=${top}_smoke_test COCOTB_RANDOM_SEED=7
SIM ?= icarus
TOPLEVEL_LANG ?= verilog

${require('./flist').makeSources({ verilogTb: false })}

COCOTB_TOPLEVEL = ${top}
TOPLEVEL = ${top}
# The @pyuvm.test() objects live in tests/${top}_tests.py (cocotb 2 names them __<test>).
COCOTB_TEST_MODULES = ${top}_tests
MODULE = ${top}_tests

ifeq ($(SIM),icarus)
COMPILE_ARGS += -g2012
endif
ifeq ($(SIM),verilator)
EXTRA_ARGS += --timing -Wno-fatal -Wno-lint -Wno-style
ifeq ($(DVFLOW_COVERAGE),1)
EXTRA_ARGS += --coverage
COCOTB_PLUSARGS += +verilator+coverage+file+$(CURDIR)/$(OUT)/coverage/coverage.dat
endif
ifeq ($(WAVES),1)
COMPILE_ARGS += --trace --trace-structs --trace-file $(CURDIR)/$(OUT)/waves/dump
SIM_ARGS += --trace
endif
endif
${params}

include $(shell cocotb-config --makefiles)/Makefile.sim
${require('./flist').simTail()}`;
}

module.exports = { generate };
