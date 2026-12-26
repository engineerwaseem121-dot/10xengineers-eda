# 10x EDA: Verilog, SystemVerilog, UVM, SV_Tb, UVM_Tb, Waveform Analyzer, RTL, FSM viewer

**The design-verification suite for VS Code.** Open one RTL file and get self-checking SystemVerilog, UVM and cocotb testbenches, regressions on Icarus, Verilator, Questa, VCS or Xcelium, a live dashboard, an Excel test plan, waveforms with protocol decoders, formal proof and sign-off. You can also run the testbench you already have. slang reads struct, package and interface ports. The open-source flow uses one Docker image (or Podman). There is no telemetry; RTL stays on your machine unless you turn on AI help.

**Book a free demo.** A live walkthrough of the extension, at no cost, on your block or a design from the library. [Email waseemabbas121a@gmail.com](mailto:waseemabbas121a@gmail.com?subject=Free%20demo%20of%2010x%20EDA&body=Hi%20Waseem%2C%0A%0AI%20would%20like%20a%20free%20demo%20of%20the%2010x%20EDA%20extension.%0A%0AName%3A%20%0ATeam%20or%20company%3A%20%0AWhat%20I%20want%20to%20see%3A%20%0ASimulator%20(Icarus%2C%20Verilator%2C%20Questa%2C%20VCS%2C%20or%20none%20yet)%3A%20%0ATimes%20that%20work%3A%20%0A) or [open a demo request](https://github.com/engineerwaseem121-dot/10xengineers-eda/issues/new?template=book-demo.yml).

[![Marketplace](https://img.shields.io/visual-studio-marketplace/v/WaseemAbbas.10xengineer-eda?label=VS%20Code%20Marketplace&color=0e639c)](https://marketplace.visualstudio.com/items?itemName=WaseemAbbas.10xengineer-eda)
[![Installs](https://img.shields.io/visual-studio-marketplace/i/WaseemAbbas.10xengineer-eda?color=0e639c)](https://marketplace.visualstudio.com/items?itemName=WaseemAbbas.10xengineer-eda)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE.txt)
[![Book a free demo](https://img.shields.io/badge/Book%20a%20free%20demo-email-0e639c)](mailto:waseemabbas121a@gmail.com?subject=Free%20demo%20of%2010x%20EDA)

![From one RTL file to a verified block](https://raw.githubusercontent.com/engineerwaseem121-dot/10xengineers-eda/main/images/flow-diagram.png)

## What it supports

Open-source tools come from the Docker image `ghcr.io/engineerwaseem121-dot/eda-tools:1.0.3`, or from your own installation. QuestaSim / ModelSim and Synopsys VCS use your installation and license (**DV: Configure Simulators**, **DV: Check Tools**). Windows uses Docker Desktop or Docker Engine in WSL. Linux uses Docker directly. The editor is VS Code.

### Simulators

<table>
<thead>
<tr><th>Tool</th><th>Testbenches</th><th>Coverage</th></tr>
</thead>
<tbody>
<tr><td>Icarus Verilog 14.0 (devel)</td><td>SystemVerilog, cocotb, pyuvm, and IVL_UVM (a UVM subset, via <code>ivl-uvm</code>)</td><td>Functional bins from the scenarios the run executed</td></tr>
<tr><td>Verilator 5.055 (devel)</td><td>SystemVerilog, UVM, cocotb, pyuvm</td><td>Code coverage (line, branch, toggle). UVM covergroups from Verilator 5.036 up. This build also has <code>inside</code> on associative and wildcard arrays, <code>iff</code> on covergroup bins, and string/array conversion</td></tr>
<tr><td>QuestaSim / ModelSim</td><td>SystemVerilog, VHDL, UVM</td><td>Code coverage and SV covergroups</td></tr>
<tr><td>Synopsys VCS (experimental)</td><td>SystemVerilog, VHDL, UVM</td><td>Implemented, not yet validated on a licence</td></tr>
<tr><td>Cadence Xcelium (experimental)</td><td>SystemVerilog, VHDL, UVM</td><td>Implemented, not yet validated on a licence</td></tr>
<tr><td>GHDL</td><td>VHDL</td><td>VHDL asserts, VCD and GHW waveforms</td></tr>
</tbody>
</table>

The image also includes Yosys, SymbiYosys, cocotb 2.1.0, pyuvm 5.0.0 and cocotb-coverage 2.0.

### Testbenches

<table>
<thead>
<tr><th>Testbench</th><th>Folder</th><th>Icarus</th><th>Verilator</th><th>Questa</th><th>VCS</th><th>GHDL</th></tr>
</thead>
<tbody>
<tr><td>SystemVerilog</td><td><code>tb_sv/</code></td><td>Yes</td><td>Yes</td><td>Yes</td><td>Yes</td><td>VHDL designs</td></tr>
<tr><td>UVM (Accellera, generated <code>uvm/</code>)</td><td><code>uvm/</code></td><td></td><td>Yes</td><td>Yes</td><td>Yes</td><td></td></tr>
<tr><td>IVL_UVM (UVM subset for Icarus)</td><td>your own files, <code>ivl-uvm</code></td><td>Yes</td><td></td><td></td><td></td><td></td></tr>
<tr><td>cocotb</td><td><code>tb_cocotb/</code></td><td>Yes</td><td>Yes</td><td></td><td></td><td></td></tr>
<tr><td>pyuvm</td><td><code>pyuvm/</code></td><td>Yes</td><td>Yes</td><td></td><td></td><td></td></tr>
</tbody>
</table>

### Icarus Verilog and IVL_UVM

The tools image builds **Icarus Verilog 14.0 (devel)** from [steveicarus/iverilog](https://github.com/steveicarus/iverilog) commit `c7a896b` (17 Dec 2026). [IVL_UVM](https://github.com/AsFigo/ivl_uvm) commit `7519c13` is installed at `/opt/ivl_uvm` (`IVL_UVM_HOME`). Ubuntu's Icarus 12 package and the Icarus 13.0 tag do not have the SystemVerilog support this library needs, so the image uses this development build.

Open **Open Terminal in Container** and compile a testbench you wrote for IVL_UVM:

```bash
ivl-uvm -o sim.vvp my_test.sv
vvp -n sim.vvp
```

`ivl-uvm` adds the command file, `-g2012`, the include path, `ivl_uvm_pkg.sv`, and `ivl_uvm_top.svh`. The same flags by hand:

```bash
iverilog -c "$IVL_UVM_HOME/scripts/ivl_uvm_cmds.f" -DVW_IVLOG_GO2UVM -DIVL_UVM -g2012 \
  -I"$IVL_UVM_HOME/ivl_uvm_src" \
  "$IVL_UVM_HOME/ivl_uvm_src/ivl_uvm_pkg.sv" \
  my_test.sv \
  "$IVL_UVM_HOME/ivl_uvm_src/ivl_uvm_top.svh"
```

IVL_UVM currently covers messages and verbosity (`+UVM_VERBOSITY`, `+UVM_TESTNAME`, `+UVM_TIMEOUT`), components and phases, the factory, sequences and sequencers, TLM analysis and pull ports, and `uvm_config_db`. Examples and the regression live in the image under `/opt/ivl_uvm`.

**Generate Testbench → UVM** still writes an Accellera UVM environment in `uvm/`. Run that with `dvflow uvm --sim verilator` (or Questa or VCS). `ivl-uvm` is for IVL_UVM benches, and the generated `uvm/` tree stays on Verilator, Questa, or VCS.

### Verilator

The tools image builds **Verilator 5.055 (devel)** from [verilator/verilator](https://github.com/verilator/verilator) commit `ae4ea92` (18 Dec 2026). The newest tagged release is still 5.054 (1 Nov 2026). That release is already what image 1.0.2 shipped. The extra SystemVerilog is only on this development build, so 1.0.3 compiles that commit instead of the 5.054 image.

The smoke test compiles and runs two of those additions: `inside` on an associative array and a wildcard array, and a covergroup bin gated with `iff`. The same build also accepts string and array conversion, parameters that are dynamic arrays, queues, or associative arrays, wildcard randomization, and `$coverage_control`.

The Accellera UVM kit is unchanged: [chipsalliance/uvm-verilator](https://github.com/chipsalliance/uvm-verilator) `5d72b661` (UVM 1800.2-2020.3.2) at `/opt/uvm`. A Verilator already installed on the machine is still used first. Generated UVM covergroups need Verilator 5.036 or newer. The language listed above needs this 5.055 development build, or a later release that includes it.

### Waveform viewer

The viewer opens <code>.vcd</code> inside VS Code. <code>.fst</code> and <code>.lxt</code> open through the GTKWave converters.

<table>
<thead>
<tr><th>Feature</th><th>Supported</th></tr>
</thead>
<tbody>
<tr><td>Add signals, search, bit ranges, and keep the layout</td><td>Yes</td></tr>
<tr><td>Values in binary, hex, decimal, and ASCII</td><td>Yes</td></tr>
<tr><td>Protocol decoders: APB, AHB-Lite, AXI4-Lite, AXI-Stream, Wishbone, SPI, SPI-Flash, I²C, UART, RISC-V trace, valid/ready</td><td>Yes</td></tr>
<tr><td>Protocol rule checks on those buses</td><td>Yes</td></tr>
<tr><td>Wave diff, raw values or decoded transactions</td><td>Yes</td></tr>
<tr><td>X-trace back to the RTL line that produced an X</td><td>Yes</td></tr>
<tr><td>FSM state names and switching activity</td><td>Yes</td></tr>
</tbody>
</table>

### Features

<table>
<thead>
<tr><th>Feature</th><th>Supported</th></tr>
</thead>
<tbody>
<tr><td>Generate all four testbenches from the DUT</td><td>Yes</td></tr>
<tr><td>Design library: 106 designs, each with a spec</td><td>Yes</td></tr>
<tr><td>Test plan YAML and Excel, updated after every run</td><td>Yes</td></tr>
<tr><td>Dashboard: tests, seeds, coverage, failures, history</td><td>Yes</td></tr>
<tr><td>Lint (Verilator) and synthesis (Yosys)</td><td>Yes</td></tr>
<tr><td>Formal proof (SymbiYosys) and gate-level simulation</td><td>Yes</td></tr>
<tr><td>Mutation test</td><td>Yes</td></tr>
<tr><td>Docker toolchain, so the open-source tools install with the image</td><td>Yes</td></tr>
</tbody>
</table>

Every step is also a terminal command, for make and CI: `dvflow init`, `regress`, `uvm`, `cocotb`, `pyuvm`, `byot`, `signoff`, `mutate`, `library`, `new`, `check-tools`, `toolchain`.

## Highlights

| | |
|---|---|
| **Testbenches are generated for you** | A self-checking SV testbench, a full UVM environment and a cocotb testbench, all generated from your ports and sharing one test plan and reference model |
| **It recognises your design** | It names the design type (adder, mux, FIFO, ALU, APB slave…) from your ports and code and explains why. On the RTLLM set it named the type correctly on 47 of 49 designs |
| **106-design library** | Gates through AXI, each with a spec and RTL proven against it. Start any project from one |
| **One Docker image, no simulator setup** | Icarus 14 with IVL_UVM, Verilator 5.055 with Accellera UVM, Yosys, SymbiYosys and cocotb download as one image on the first run (~1.2 GB). Docker or Podman. Questa and VCS are used when you have them |
| **Evidence, not opinions** | A dashboard with pass rate, code and functional coverage and coverage holes, plus a test plan in YAML and Excel where every requirement is linked to the runs that prove it |
| **Debug in minutes** | Failure triage, waveforms written only for failing tests, 11 protocol decoders, X-trace back to the RTL line, and FSM states |
| **Sign-off and quality** | Lint, synthesis, equivalence checking, gate-level simulation, formal proof and mutation testing in one checklist |
| **DV Hub + status chip** | One sidebar control surface for the daily path, plus a status-bar chip (`DUT · sim · last run`) |

## Get started in 4 steps

| Step | Do this |
|---|---|
| **1. Install Docker** | Docker Desktop (Windows, macOS) or Docker Engine (Linux or WSL). Start it once. Skip this step if your simulators are already installed |
| **2. Install the extension** | Extensions view (`Ctrl+Shift+X`) → **10x EDA** → Install |
| **3. Open your design** | Open the `.sv` file. Use the **DV Hub** (activity bar) or `Ctrl+Alt+U` → **Select DUT**, then **Generate Testbench** |
| **4. Run** | `Ctrl+Alt+R` **Run Regression** → `Ctrl+Alt+D` **Open Dashboard**. The first run downloads the tools once (~1.2 GB, with progress in the Output panel) |

New to it? The first-run wizard picks a start path (demo, new RTL, existing repo, or library). **Create Demo Project** opens a guided tour; **Help → Welcome → 10x EDA** walks through each step. For a live session with a person, [book a free demo](#book-a-free-demo).

![What happens when you press Run](https://raw.githubusercontent.com/engineerwaseem121-dot/10xengineers-eda/main/images/docker-first-run.png)

## Walkthrough: one design, seven steps

A mod-10 counter on QuestaSim, from RTL to a verified block. Each picture is a frame from the demo video, with the step on the left and the relevant part highlighted.

| | |
|---|---|
| ![Select the DUT](https://raw.githubusercontent.com/engineerwaseem121-dot/10xengineers-eda/main/images/walkthrough/1-select-dut.jpg) **1 · Select the DUT.** Ports, clock and reset are read from the RTL | ![Generate](https://raw.githubusercontent.com/engineerwaseem121-dot/10xengineers-eda/main/images/walkthrough/2-generate.jpg) **2 · Generate** the SV, UVM and cocotb testbenches and the test plan |
| ![Test plan](https://raw.githubusercontent.com/engineerwaseem121-dot/10xengineers-eda/main/images/walkthrough/3-testplan-excel.jpg) **3 · Review the test plan:** requirements, scenarios and bins, in Excel inside VS Code | ![Regression](https://raw.githubusercontent.com/engineerwaseem121-dot/10xengineers-eda/main/images/walkthrough/4-regression.jpg) **4 · Run the regression.** Every test × seed runs in its own folder |
| ![Dashboard](https://raw.githubusercontent.com/engineerwaseem121-dot/10xengineers-eda/main/images/walkthrough/5-dashboard.jpg) **5 · Review the dashboard:** pass rate, coverage, checks and run time | ![Coverage](https://raw.githubusercontent.com/engineerwaseem121-dot/10xengineers-eda/main/images/walkthrough/6-coverage.jpg) **6 · Close coverage:** which test hit which bin, and the holes |
| ![Test plan updated](https://raw.githubusercontent.com/engineerwaseem121-dot/10xengineers-eda/main/images/walkthrough/7-testplan-updated.jpg) **7 · Test plan updated:** PASS / FAIL and COVERED for every scenario | |

**Step by step:**

1. **Select the DUT** (`Ctrl+Alt+U`). The extension parses the RTL, lists the ports with their widths and directions, and identifies the clock and reset (edge, active level, sync/async). It then names the design type — here a *counter* — and shows *why* it decided that, so you can confirm or override before anything is generated.
2. **Generate the testbenches** (`Ctrl+Alt+G`). From one reference model it writes four testbenches that share the same scenarios, requirement IDs and expected values: a self-checking SystemVerilog bench in `tb_sv/`, a full UVM environment in `uvm/`, a cocotb bench in `tb_cocotb/`, and a pyuvm bench in `pyuvm/`. RTL lives in `design/` with one list, `design/design.f`. Each testbench has its own `tb.f` and a `sim/Makefile` that builds into `sim/out/<simulator>/` (`build`, `waves`, `reports`, `coverage`). Add a new design file by editing `design/design.f`. Pick one mode or **All**. The test plan (`testplan/`) is written at the same time.
3. **Review the test plan.** `testplan/testplan.xlsx` opens inside VS Code: every requirement is linked to the scenarios that exercise it and the coverage bins that measure it. This is the contract the runs are checked against — read it before you run, not after.
4. **Run the regression** (`Ctrl+Alt+R`). You are asked whether to run the full suite or a single test, and whether to record waveforms. Each *test × seed × config* runs in its own `runs/<run-id>/…` folder with its own log, `results.json` and `junit.xml`. By default a waveform is written only when a test fails, and the failing seed is re-run so the `.vcd` is reproducible.
5. **Review the dashboard** (`Ctrl+Alt+D`). A test × seed grid shows pass rate, per-scenario checks, coverage and run time. Click any cell to open its log and waveform; `Ctrl+K` searches everything.
6. **Close coverage.** The coverage view shows which test hit which functional bin and which code lines were exercised, and lists the holes — the bins and lines nothing reached yet — so you know exactly what stimulus is still missing.
7. **Test plan updated.** After the run, `testplan.xlsx` is rewritten with PASS / FAIL and COVERED per scenario, and the reason for every non-pass, so the plan always reflects the latest evidence.

> Prefer the terminal or CI? The same seven steps are `dvflow init`, `generate`, (open the xlsx), `regress`, `report`, and the plan/coverage files are updated in place. See **Main commands** below.

## Features

### Testbench generation and identification
**DV: Select DUT** scores your ports, widths, module name and code, suggests a template, and shows the reasons. Protocol interfaces (APB, AHB, AXI4-Lite, AXI-Stream, Wishbone, SPI, I²C, UART) are recognised too, several at once when a block has more than one. **DV: Generate Testbench** then writes the SV testbench, the UVM environment, the cocotb testbench and the test plan.

These templates check a design automatically:

- Combinational: adder, subtractor, adder-subtractor, multiplier, comparator, mux, demux, encoder, priority encoder, decoder, binary ↔ Gray converter, parity, logic gate.
- Sequential: D flip-flop, latch, shift register, counter, up/down counter, pipeline, FIFO (including first-word-fall-through), memory.

For any other design, **DV: Write Expected Behaviour** gives you one field per output:

- Write each output as an expression of the inputs, for example `op == 0 ? a + b : a - b`.
- Every field is checked as you type: syntax, names (*did you mean*), widths, and an example value.
- An optional AI draft can fill the fields from your spec text. It is off unless you turn it on, and nothing is sent without your confirmation.

### Design library: 106 designs with specs
Logic gates, arithmetic, mux/demux, encoders and decoders, codes (parity, CRC, Gray, Hamming, BCD), ALUs, flip-flops and shifters, counters (LFSR, program counter), memories and register files, FIFOs, state machines, and protocol blocks (APB, AHB-Lite, AXI4-Lite, AXI-Stream, Wishbone, SPI, I²C, UART).

Every design has a `SPEC.md` and RTL proven against it by its own self-check. **DV: New Design from Library** gives you the RTL, the spec and ready-to-run testbenches. See [examples/library](examples/library/README.md) and the [sweep report](examples/library/SWEEP-REPORT.md).

### Regressions and the dashboard
- Run Icarus, Verilator, Questa or VCS (and GHDL for VHDL), with seeds, suites and configuration sweeps.
- Every run gets its own folder with its log, `results.json` and `junit.xml`.
- By default a waveform is written only for a failing test, which is re-run with the same seed.
- The dashboard has a test × seed grid, a run panel with log and waveform, coverage, traceability, failures, history and compare, all searchable with `Ctrl+K`.

![Dashboard](https://raw.githubusercontent.com/engineerwaseem121-dot/10xengineers-eda/main/images/demo/01-dashboard-overview.png)

### Coverage and the test plan
- Functional coverage bins, and code coverage (line, branch, expression, toggle) on Verilator or Questa, with the uncovered lines listed. A UVM run on Verilator >= 5.036 collects that same code coverage and samples the generated SV covergroup. Questa and VCS still sample covergroups too.
- The cocotb and pyuvm flows sample functional coverage with cocotb-coverage (`CoverPoint` / `CoverCross`). The dashboard shows that percentage and each point. On Verilator they also collect code coverage (line, branch, expression, toggle). `--cov functional` skips the code coverage. Icarus stays functional only.
- `testplan/testplan.yaml` and `testplan/testplan.xlsx` are updated after every run with PASS / FAIL, bins hit and the reason for every non-pass. The Excel file opens inside VS Code.

![Excel test plan in VS Code](https://raw.githubusercontent.com/engineerwaseem121-dot/10xengineers-eda/main/images/demo/12-excel-testplan.png)

### Debug: the waveform viewer, step by step
The built-in waveform viewer opens `.vcd` directly (and `.fst` / `.lxt` through GTKWave's converters) — no external tool to launch. When a regression fails, **Failure triage** opens it for you at the exact signal and time of the mismatch.

![Waveform with decoders](https://raw.githubusercontent.com/engineerwaseem121-dot/10xengineers-eda/main/images/demo/07-waveform-decoders.png)

1. **Open a waveform.** Double-click a `.vcd`, or use **DV: Open Waveform**. From the dashboard, a failing run opens its wave at the failing time automatically.
2. **Add signals.** Pick signals from the scope tree, or type in the search box with wildcards and bit-ranges (for example `bus_*` or `addr[7:0]`). The viewer remembers what you added, and you can import an existing GTKWave `.gtkw` layout.
3. **Read values your way.** Each signal shows its value inline in binary, hex, decimal or ASCII; wide buses keep full precision via big-integer formatting, so a 64-bit address is exact. Hover the RTL and the live value of each signal is shown inline on its line.
4. **Decode a protocol.** Group the interface signals and choose a decoder; the viewer turns the bit-level waveform into a **transaction table** — reads, writes, addresses, data and responses — instead of making you read handshakes by hand.
5. **Check protocol compliance.** For decoded APB, AXI4-Lite, AXI-Stream, valid/ready, I²C, AHB-Lite and Wishbone, the viewer also checks the bus rules — address/data held stable through a transfer, `valid` not dropped before `ready`, SDA stable while SCL is high, `STB` only with `CYC`, and so on. Violations appear as red rows in the transaction stream with a `⚠ N protocol violation(s)` summary, so a bus-protocol bug is called out, not just shown.
6. **Compare two runs.** **Wave: Diff** compares a passing and a failing `.vcd`. Choose raw-value diff, or transaction diff: the viewer decodes both runs and reports the first differing transaction plus each run's violation count — the fastest way to see what changed between a known-good run and a regression.
7. **Trace an X or a state.** **X-trace** walks an unknown (`x`) value back to the RTL line that first produced it. FSM states are shown by name, and switching-activity highlights the busiest signals.

### Protocol decoders (11)
APB, AHB-Lite, AXI4-Lite, AXI-Stream, Wishbone, SPI, SPI-Flash, I²C, UART, RISC-V trace and valid/ready — each produces a transaction table, and the AMBA/handshake decoders also run the compliance checks above. The same decoders drive **Wave: Diff**'s transaction comparison, so you can diff at the protocol level, not just bit by bit.

### Formal, sign-off and testbench quality
**DV: Sign-off Check** runs lint, Yosys synthesis (latches, logic depth), equivalence checking, gate-level simulation of your testbench on the netlist, and a SymbiYosys proof that the DUT matches the spec for every input. **DV: Mutation Test** plants bugs and reports how many your tests catch.

![Sign-off report: lint and synthesis](https://raw.githubusercontent.com/engineerwaseem121-dot/10xengineers-eda/main/images/demo/10-signoff.png)

The mutation report scores how many planted bugs the tests catch, and explains survivors — a surviving `posedge → negedge`, for example, is a clock-polarity flip that is usually indistinguishable to a testbench, not a real coverage hole.

![Mutation report with the mutation score and survivor explanation](https://raw.githubusercontent.com/engineerwaseem121-dot/10xengineers-eda/main/images/demo/11-mutation.png)

### The generated UVM environment
**DV: Generate Testbench → UVM** writes a complete, runnable environment in `uvm/` (`tb_top.sv` at the root, with `components/`, `sequences/`, `tests/` and `sim/`), not a skeleton. Each piece is a real UVM class wired into the usual hierarchy:

| File | Role |
|---|---|
| `components/<dut>_if.sv` | **Interface** — the DUT's pins as a clocked `virtual interface`, shared through the `config_db` |
| `components/<dut>_seq_item.sv` | **Sequence item** — one transaction (the stimulus/response fields) |
| `sequences/<dut>_sequences.sv` | **Sequences** — the scenarios turned into randomised stimulus (smoke, boundary, random…) |
| `components/<dut>_sequencer.sv` | **Sequencer** — hands items from the sequences to the driver |
| `components/<dut>_driver.sv` | **Driver** — drives each item onto the interface pins with the right timing |
| `components/<dut>_monitor.sv` | **Monitor** — samples the pins and rebuilds transactions for checking and coverage |
| `components/<dut>_scoreboard.sv` | **Scoreboard** — compares what the monitor saw against the shared reference model |
| `components/<dut>_coverage.sv` | **Coverage** — covergroups for the same bins as the test plan |
| `components/<dut>_env.sv`, `components/<dut>_agent.sv` | **Agent / env** — assemble sequencer + driver + monitor + scoreboard + coverage |
| `tests/<dut>_tests.sv` | **Tests** — one `uvm_test` per scenario, same names as the SV and cocotb benches |
| `tb_top.sv`, `components/<dut>_pkg.sv` | **Top + package** — clock/reset, DUT instance, and the package that ties it together |
| `tb.f` | **Testbench file list** — this folder only. RTL is `design/design.f` |
| `sim/` | **Same folder as pyuvm** — `Makefile`, `run.sh`, `run.bat`, and `out/<simulator>/{build,waves,reports,coverage}`. UVM also has `run.do`, which Questa runs |

Run it with **DV: Run Regression** (or `dvflow uvm --sim questa|vcs|verilator`). Because the driver, monitor and scoreboard share the one reference model, the UVM result matches the SV and cocotb results scenario for scenario.

Icarus runs a separate UVM subset, [IVL_UVM](https://github.com/AsFigo/ivl_uvm), through `ivl-uvm` in the tools image. See [Icarus Verilog and IVL_UVM](#icarus-verilog-and-ivl_uvm). The generated files in this table stay on Verilator, Questa, or VCS.

### UVM tools, language support and more
- **UVM tooling:** the architecture diagram, class graph, `config_db` cross-reference, UVM lint, and generators for extra sequence items and sequences.
- **Language support:** SystemVerilog highlighting, completion, go to definition, references, hover and inlay hints.
- **Lint and structure:** slang lint on open and save (Verilator or Icarus when slang is not installed), waivers and quick fixes, Yosys schematics with *what drives this?*, a testbench block diagram for non-synthesizable benches, and FSM diagrams.
- **Other:** WaveDrom diagrams turned into SVA, RISC-V assembly, and an MCP server so AI agents can run and read your regressions.

## Project structure

```text
my_block/
├── dvflow.json          DUT, clock/reset, expected behaviour
├── design/
│   ├── design.f         RTL file list — add a new design file here
│   └── <block>.sv
├── testplan/            testplan.yaml + testplan.xlsx
├── tb_sv/               tb_<block>.sv, tb.f, sim/Makefile, sim/out/<simulator>/
├── uvm/                 tb_top.sv, tb.f, components/ sequences/ tests/ sim/
├── tb_cocotb/           tb_<block>.py, tb.f, sim/Makefile, sim/out/<simulator>/
├── pyuvm/               tb_top.py, tb.f, components/ sequences/ tests/ sim/
└── runs/<run-id>/       logs, waves, results.json, junit.xml, dashboard
```

## Main commands

All commands are in the Command Palette (`Ctrl+Shift+P`) under **10x EDA**.

| Area | Commands | Shortcut |
|---|---|---|
| Hub | Open DV Hub, Choose Start Path | `Ctrl+Alt+H` |
| Start | Create Demo Project, New Design from Library, Select DUT, Write Expected Behaviour, Generate Testbench | `Ctrl+Alt+U` / `G` |
| Run | Run Test, Run Regression, Rerun Failed Test, Retry Last Run, Check Tools | `Ctrl+Alt+R` / `T` |
| Review | Open Dashboard, View Test Plan (Excel), Open Waveform, Show Coverage Dashboard | `Ctrl+Alt+D` |
| Prove | Sign-off Check, Formal Proof, Gate-Level Simulation, Mutation Test | (Hub → Show advanced) |
| Tools | Set Up Open-Source Toolchain, Update Simulation Tools, Open Terminal in Container | |

## Troubleshooting

| Message | Fix |
|---|---|
| *No container engine found* | Install Docker and start it |
| *Docker is installed in WSL but not running* | `wsl -u root systemctl start docker`, or start Docker Desktop |
| *could not reach ghcr.io* | You are offline or behind a proxy: connect, or configure Docker's proxy |
| *No DV project in this folder* | Use the buttons in the message: **Select DUT in this file**, **Create Demo Project** or **Open Folder** |
| *reference model is not written yet* | Run **DV: Write Expected Behaviour**, or pick the template that matches the design |
| A test fails | That is the testbench working: open the dashboard, where triage shows the output, expected vs actual and the time |

## Book a free demo

The extension is free under the MIT license. A demo is a live walkthrough of using it: select a DUT, generate the SystemVerilog, UVM and cocotb testbenches, run a regression, and read the dashboard and waveform. Bring your own RTL, or start from a design in the library. There is no charge.

[Email waseemabbas121a@gmail.com](mailto:waseemabbas121a@gmail.com?subject=Free%20demo%20of%2010x%20EDA&body=Hi%20Waseem%2C%0A%0AI%20would%20like%20a%20free%20demo%20of%20the%2010x%20EDA%20extension.%0A%0AName%3A%20%0ATeam%20or%20company%3A%20%0AWhat%20I%20want%20to%20see%3A%20%0ASimulator%20(Icarus%2C%20Verilator%2C%20Questa%2C%20VCS%2C%20or%20none%20yet)%3A%20%0ATimes%20that%20work%3A%20%0A) and the message opens with the details already listed. Or [open a demo request on GitHub](https://github.com/engineerwaseem121-dot/10xengineers-eda/issues/new?template=book-demo.yml) if you would rather not send mail.

Include:

- your name and team
- the block you want to walk through, or "library design"
- the simulator you use (Icarus, Verilator, Questa, VCS, or none yet)
- a time that works

Waseem Abbas replies to schedule the session.

## Documentation

- [Reference](https://github.com/engineerwaseem121-dot/10xengineers-eda/blob/main/docs/REFERENCE.md): every feature in detail
- [Design library](https://github.com/engineerwaseem121-dot/10xengineers-eda/blob/main/examples/library/README.md): the conventions, and how to add a design
- [Docker toolchain](https://github.com/engineerwaseem121-dot/10xengineers-eda/blob/main/container/README.md): images, modes and offline use
- [Maintainers](https://github.com/engineerwaseem121-dot/10xengineers-eda/blob/main/docs/MAINTAINERS.md): releasing the extension and the tools image
- [Changelog](https://github.com/engineerwaseem121-dot/10xengineers-eda/blob/main/CHANGELOG.md)

Built by [Waseem Abbas](mailto:waseemabbas121a@gmail.com) at 10xEngineers. MIT license. Free demo: [waseemabbas121a@gmail.com](mailto:waseemabbas121a@gmail.com?subject=Free%20demo%20of%2010x%20EDA). Feedback and issues: [GitHub](https://github.com/engineerwaseem121-dot/10xengineers-eda/issues).
