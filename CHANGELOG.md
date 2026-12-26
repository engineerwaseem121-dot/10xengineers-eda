# Changelog

## 0.31.0
- **Bring your own testbench, and no false PASS.** `dvflow byot` runs the engineer's compile and run commands. A run with no compare is **NOT CHECKED**, including a generated bench that executed zero checks.
- **slang reads the DUT.** Struct, package and interface / modport ports are elaborated with slang, then flattened for the testbench. The regex parser remains the fallback when slang is not installed.
- **Parallel regression.** Local jobs stay the default (`--jobs` / `DVFLOW_JOBS`). `--farm lsf` submits with `bsub -K`. `--farm slurm` uses `srun` or `sbatch --wait`.
- **Xcelium adapter.** `xrun` is wired for SV and UVM. VCS and Xcelium stay labelled unvalidated until a licence run succeeds on that machine.
- **Coverage merge.** `dvflow covmerge` joins bins across runs and ranks tests by unique bins hit.
- **UVM RAL.** `dvflow ral --file regs.rdl` or an IP-XACT XML file writes a UVM register model.
- **Multi-agent UVM.** APB, AXI4-Lite and AXI-Stream each get their own agent under `uvm/agents/`. The agents are compiled into the package and instantiated in the environment. They stay passive unless `+ACTIVE_PROTO` is set, so the generated pin-level tests keep driving.
- **Two clocks.** An async FIFO (`wr_clk` / `rd_clk`) drives writes on the write clock and reads on the read clock, then waits for the CDC synchronisers before checking. The reference model uses the same write-then-read order, because the two clocks do not share a cycle.
- **Failure groups, git bisect, coverage holes.** Failures with the same first error stay in one group. `dvflow bisect --good <sha>` finds the first bad commit. An empty bin drafts a sequence (`dvflow hole --bin …`).
- **Faster UVM rebuilds.** A compiled UVM library is cached under `~/.dvflow/cache/uvm` and reused when the sources have not changed, including Verilator builds inside the Docker toolchain.
- **Demo without Docker.** Create Demo Project writes prebuilt results and opens the dashboard immediately.

## 0.30.0
- **A pass means something was checked.** The UVM pipeline scoreboard keeps the same queue model as the SV bench, including latency. The UVM monitor samples before the clock edge, so the latency check uses that timing. A run with zero comparisons is **NOT CHECKED**, never PASS. The Generate UVM wizard raises an error until `predict()` is written. Dashboard check counts are `match + mismatch`.
- **UVM reset tests apply reset.** `do_reset()` pulses reset through the driver, and the scoreboard resets its model. A scenario is marked run only when the log shows it.
- **Honest sign-off.** Skipped steps are named: "Ready, except: formal skipped (reason)".
- **X on an output fails the UVM compare.** Observed values are `logic`, compared with `!==`, and X/Z is an error. Generated UVM enables the X assertions.
- **Unknown ports stop the flow.** A typed, struct or interface port is named in the error instead of being dropped, including in Generate UVM Environment. Packed ranges such as `[3:0][7:0]` keep their full width.
- **Run the testbench you already have.** `dvflow byot` and **Run Existing Testbench** take compile/run commands, `{test}` and `{seed}`, and pass/fail patterns. No files are moved. Nested `-f` file lists are read. Local regressions can run several jobs at a time (`DVFLOW_JOBS`).
- **Page and CI path.** Marketplace documentation links use GitHub URLs. The 47/49 RTLLM wording, VCS experimental label, Docker/Podman line and privacy line are on the README. CI looks for `testplan/testplan.xlsx`. The container path check matches whitespace, not the letter `s`.

## 0.29.13
- **Toolchain image 1.0.3.** Verilator is the 5.055 development build (`verilator/verilator` `ae4ea92`, 18 Dec 2026). The newest tagged release is still 5.054 (1 Nov 2026). This build adds `inside` on associative and wildcard arrays, `iff` on covergroup bins and crosses, string and array conversion, dynamic-array parameters, wildcard randomization, and `$coverage_control`.
- **The UVM kit is unchanged.** chipsalliance/uvm-verilator `5d72b661` (UVM 1800.2-2020.3.2) stays at `/opt/uvm`.

## 0.29.12
- **Free demo.** The README offers a free live walkthrough of the extension. Email waseemabbas121a@gmail.com, or open a demo request on GitHub.

## 0.29.11
- **Toolchain image 1.0.2.** Icarus Verilog is the 14.0 development build (`steveicarus/iverilog` `c7a896b`, 17 Dec 2026), built in the image. Ubuntu's Icarus 12 package and the Icarus 13.0 tag do not have the SystemVerilog support [IVL_UVM](https://github.com/AsFigo/ivl_uvm) needs.
- **IVL_UVM is in the image.** [AsFigo/ivl_uvm](https://github.com/AsFigo/ivl_uvm) `7519c13` is installed at `/opt/ivl_uvm` (`IVL_UVM_HOME`). `ivl-uvm -o sim.vvp my_test.sv` compiles a testbench against it. This is a UVM subset for Icarus (messages, components, phases, factory, sequences, TLM, `uvm_config_db`). The generated Accellera UVM environment still runs on Verilator, Questa, or VCS.

## 0.29.10
- **Marketplace name.** The title is `10x EDA: Verilog, SystemVerilog, UVM, SV_Tb, UVM_Tb, Waveform Analyzer, RTL, FSM viewer`.

## 0.29.9
- **Marketplace name.** The title is `10x EDA: Verilog, SystemVerilog, SV, RTL, UVM, Waveform`. "Waves" stays a search keyword and is no longer in the name. SystemVerilog is in the name because that is the word people type.

## 0.29.8
- **Marketplace name.** The extension title is now `10x EDA: Verilog, SV, RTL, UVM, Waveform, Waves`, so those search words are in the name. The install id stays `WaseemAbbas.10xengineer-eda`.

## 0.29.7
- **Marketplace search.** The listing name and the short description include Verilog, SystemVerilog, SV, UVM, RTL, and waveforms. The keyword list is the 30 terms the Marketplace indexes, including waveform, waveforms, waves, and VCD.

## 0.29.6
- **A non-synthesizable testbench opens as a block diagram.** Clock, reset, stimulus, interfaces, the DUT and monitors are drawn from the source when the file has `initial` blocks, delays, file reads or an interface. Yosys is not used for that file. Double-click a block to open its line. Command: Schematic: Show Testbench Diagram.
- **slang lints on open and on save.** When slang is installed (on PATH, beside yosys, or in an OSS CAD Suite folder) it is the linter. Verilator, then Icarus, are used only when slang is not there.

## 0.29.5
- **Run Regression lists each SystemVerilog test with a checkbox.** smoke, boundary, reset, random and the other tests start checked. Clear a box to leave that test out. The old smoke/full suite list is no longer the picker.

## 0.29.4
- **Simple SystemVerilog runs use the same test checkboxes.** Run Test and Run Regression → Choose tests list every test with a checkbox, so one test or several can be selected, the same way UVM, cocotb and pyuvm already work.
- **pyuvm functional coverage is on the dashboard.** CoverPoint and CoverCross bins from cocotb-coverage are the functional-coverage row (percentage and each point), instead of only a note under the scenario bins. cocotb uses the same row.

## 0.29.3
- **cocotb and pyuvm on Verilator show code coverage.** A Verilator run collects line, branch, expression and toggle coverage of the DUT and puts it on the dashboard next to the functional bins, the same row a SystemVerilog or UVM run already shows. `--cov functional` still skips it. Icarus stays functional only.

## 0.29.2
- **Support tables show in the VS Code extension details.** Simulators, testbenches, the waveform viewer and the other features are HTML tables at the top of the README, so the Extensions details page draws them.

## 0.29.1
- **UVM on Verilator collects covergroups and code coverage.** Verilator >= 5.036 samples the generated covergroup (`coverpoint` and `cross`) into `coverage.dat`. The dashboard reports that bin percentage next to line, branch and toggle coverage. Older Verilator still gets code coverage; the covergroup is compiled out with `DVFLOW_NO_COVERGROUP`.
- **README lists every supported tool, testbench, waveform feature, and flow.** The Marketplace description shows which simulator runs which testbench, and what the waveform viewer and sign-off flow include.

## 0.29.0
- **Generated projects include the expression engine.** `.dvflow/engine` now copies `exprtemplates.js`, `expr.js`, `identify.js`, `library.js` and `bustemplate.js`, so `./dvflow.sh capabilities` loads.
- **cocotb-coverage is required.** Generated cocotb and pyuvm testbenches import it directly. `CoverPoint` decorators sit above `CoverCross`, so the cross can resolve the point names. A missing library fails at import instead of printing `DVFLOW_FUNCCOV n/a`.
- **Toolchain image 1.0.1.** The image installs `cocotb==2.1.0`, `pyuvm==5.0.0` and `cocotb-coverage==2.0` together. `cocotb-coverage` 1.2.0 is not used; it downgrades cocotb to 1.9.2 and breaks the cocotb 2 Makefiles.
- **UVM on Verilator collects code coverage.** `--coverage` and a per-run `coverage.dat` are merged into line, branch and toggle coverage. SV covergroups stay compiled out on Verilator. Questa still reports code coverage and covergroups.

## 0.28.0
- **Marketplace screenshots load.** README images now use their GitHub URLs, so the flow diagram, walkthrough and demo pictures render on the Marketplace page after a manual `.vsix` upload.

## 0.27.6
- **A failing pyuvm test fails the run.** The checker still prints `DVFLOW_RESULT FAIL`, then the objection is dropped and the assertion is raised, so cocotb does not report a pass.
- **Functional coverage is reported once.** `cov_report()` prints `DVFLOW_FUNCCOV` and writes the YAML a single time. The dashboard note includes that library percentage.
- **Verilator waveforms stay compile-time flags.** `--trace` is not passed to the simulator binary. Icarus FST dumps are moved from `out/<simulator>/build` into `waves`. `make run` on the SystemVerilog bench passes `+WAVES`.

## 0.27.5
- **Simulator output is split.** `sim/out/` is no longer one shared folder. Each simulator writes `out/<simulator>/build` (objects and the binary), `waves`, `reports` (functional coverage, cocotb results, text reports) and `coverage` (line/branch/toggle data). Icarus and Verilator no longer overwrite each other.

## 0.27.4
- **VS Code only.** The README, generated text and MCP instructions no longer mention Cursor.

## 0.27.3
- **UVM and pyuvm use the same sim folder.** Both have `sim/Makefile`, `sim/run.sh`, `sim/run.bat` and `sim/out/`. UVM also keeps `sim/run.do`, which Questa launches.

## 0.27.2
- **`sim/out/` is created with the testbench.** `tb_sv/`, `tb_cocotb/` and `pyuvm/` include `sim/out/` so the folder is there before the first run. UVM still writes its build output under `uvm/sim/out/` when the simulation is compiled.

## 0.27.1
- **Verilator UVM without a local UVM tree.** If Verilator is installed but `UVM_HOME` is not set, the UVM run uses the open-source toolchain image, which includes the UVM sources at `/opt/uvm`.

## 0.27.0
- **One design folder.** RTL and its file list live in `design/` (`design/design.f`, paths relative to that folder). A file left in the project root is moved into `design/` when the testbench is written. Add a design file by editing `design/design.f`.
- **Each testbench has `tb.f` and `sim/`.** `tb_sv/`, `uvm/`, `tb_cocotb/` and `pyuvm/` no longer carry their own `design.f`, `files.f`, or `read_design.py`. The Makefile is `sim/Makefile` and build output goes to `sim/out/`. pyuvm matches the UVM shape: `tb_top.py`, `components/`, `sequences/`, `tests/`, `sim/`.

## 0.26.1
- **pyuvm tests are visible to cocotb 2.** `@pyuvm.test()` registers each test under a `__name` on the tests module, and `import *` drops those names, so cocotb reported `No tests were discovered`. The Makefile now loads `<top>_tests`, and the entry module copies the test objects across.

## 0.26.0
- **Two file lists in every testbench folder.** `tb_sv/`, `uvm/`, `tb_cocotb/` and `pyuvm/` each contain `design.f` (RTL), `tb.f` (that testbench) and `files.f` (`-f design.f` then `-f tb.f`, so one list still compiles).
- **Add a design file in one place.** The project `design.f` is the RTL list. A run refreshes each folder's `design.f` from it, and the cocotb/pyuvm Makefiles read it through `read_design.py`. Adding a source does not require editing a Makefile.

## 0.25.0
- **Four testbench folders.** Generate Testbench now writes `tb_sv/` (pure SystemVerilog), `tb_cocotb/` (the same scenarios in cocotb), `uvm/` (SystemVerilog UVM) and `pyuvm/` (the same UVM shape in Python). Older folder names (`simple_sv_tb/`, `uvm_tb/`, `cocotb_simple_tb/`, `pyuvm_tb/`, and the pre-0.20 `tb/` / `cocotb/`) are still found and can still be run.
- **UVM layout matches a hand-written project.** `tb_top.sv` and `files.f` sit at the `uvm/` root. Building blocks (package, interface, driver, monitor, agent, scoreboard, coverage) are in `components/`, stimulus in `sequences/`, tests in `tests/`, and Questa scripts in `sim/`.
- **pyuvm is a real UVM environment.** `pyuvm/` follows the same folders as `uvm/`: `components/` (seq item, driver, monitor, agent, scoreboard, coverage, env), `sequences/`, and `tests/` with one `@pyuvm.test()` per test. The reference model is the same one the cocotb flow uses.
- **cocotb-coverage for the Python flows.** cocotb and pyuvm sample functional coverage with the `cocotb-coverage` library (`CoverPoint` / `CoverCross`) and print `DVFLOW_FUNCCOV`. If the package is not installed, coverage is a no-op and the existing scenario bins still apply. The Docker image installs `cocotb-coverage` on the next image build.

## 0.24.0
- **Sequential custom reference models.** A design described as *state + reset + next-state + output checks* now drives the same expression engine used for combinational blocks, so SystemVerilog, UVM, formal and cocotb reference models are all generated from one `behavior` spec (new `customSeqModel`). `expr` gained a variable-prefix option so state names resolve correctly in the generated models.
- **Bus register-block identification.** APB / AXI4-Lite / Wishbone slaves (including timer-style peripherals) are now recognised as a *bus register block* and verified with bus transfers against the register map from the spec, instead of a generic counter/memory/pipeline model. Added a dedicated `bus_regs` template.
- **Design library behaviour specs.** The library counters, sequential and protocol designs now carry a `behavior` block (state/reset/next/checks) written from each `SPEC.md`, so they exercise the new sequential and bus-register models.

## 0.23.0
- **Renamed to "10x EDA".** Marketplace display name, command-palette category, views, walkthrough, tour, status bar, dashboards, Output channels and docs now all read **10x EDA** (extension ID and publisher are unchanged, so existing installs update in place).
- **Better discoverability (SEO).** Added the **Education** category and many search keywords — SystemVerilog, UVM/pyUVM, ASIC, FPGA, VLSI, design/hardware verification, functional & code coverage, mutation testing, assertions/SVA, sign-off, AXI/AHB/APB/Wishbone, VCD/GTKWave waveform analysis, and more.

## 0.22.1
- **Clearer coverage wording for cocotb/pyuvm.** The dashboard functional-coverage note and the README now state explicitly that these flows attribute bins from the scenarios each run executed (not per-condition covergroup sampling), and point to the UVM testbench on Questa / VCS for sampled covergroups.

## 0.22.0
- **Coverage for the cocotb and pyuvm flows.**
  - **Functional coverage** is now reported for cocotb and pyuvm runs: the testbench bins are attributed from the scenarios each run actually executed (the same approach UVM uses), so the dashboard shows a real functional percentage for these flows instead of *"bins come from the simple testbench."* The functional note makes the attribution explicit.
  - **Code coverage** (line/branch/toggle) is available via `dvflow cocotb|pyuvm --cov both` (or `--cov code`) when running on Verilator: the run builds with `--coverage`, each test × seed's `coverage.dat` is merged with `verilator_coverage`, and the uncovered DUT lines are listed on the dashboard. Icarus runs fall back to functional coverage only, with a note. The internal make flag is `DVFLOW_COVERAGE` so it does not collide with cocotb's own `COVERAGE` (Python) variable.
- Verified on a counter: cocotb/pyuvm on Verilator report code 100% and functional coverage scaled to the scenarios run (e.g. 66.67% for a smoke+boundary subset, 100% for the full set).

## 0.21.3
- **Refreshed screenshots from a real run.** The dashboard, sign-off and mutation images were regenerated from an actual 0.21.x regression of the counter design (SV 12/12 and 100% functional coverage, lint/synthesis sign-off, mutation score). The sign-off and mutation reports are now shown in the README's *Formal, sign-off and testbench quality* section. Documentation/assets only — no behaviour change.

## 0.21.2
- **Expanded README.** The seven-step walkthrough now explains each step in full, with a note on the equivalent `dvflow` CLI/CI commands. Added a step-by-step waveform-viewer walkthrough (adding signals, decoding a protocol, protocol compliance checks, transaction-level diff, X-trace) and a table of the generated UVM environment (interface, sequence item, sequences, sequencer, driver, monitor, scoreboard, coverage, agent/env, tests, top). Documentation only — no behaviour change.

## 0.21.1
- **Bus register-block template fixes.** The generator no longer treats APB's `psel` as a byte strobe, so APB DUTs without `pstrb` are driven with full-width writes and no longer report false `prdata` mismatches (byte strobes are now `pstrb` for APB, `wstrb` for AXI4-Lite, `sel` for Wishbone). Also fixed a corrupted `bustemplate.js` (restored the AXI4-Lite port regex and removed a duplicated copy). Verified: `apb_slave_regs`, `axi4lite_slave_regs` and `wishbone_slave_regs` all pass 12/12 on Icarus.
- **Testbench header shows the interface summary.** Generated SystemVerilog testbenches now carry an `// Interface:` line (e.g. register count, unmapped test addresses, and whether byte strobes were detected), so it is clear why byte-enable checks are or are not present.
- **Mutation report explains clock-polarity survivors.** A surviving `posedge → negedge` mutant is now labelled as a clock-polarity flip — usually indistinguishable to a testbench and not a real coverage hole unless clock polarity is part of the spec — in both the console summary and the HTML report.
- **Friendlier cocotb/pyuvm setup errors.** When neither a local install nor Docker is available, the error now points directly at `pip install cocotb` / `pip install cocotb pyuvm` (plus Icarus or Verilator on PATH) or installing/starting Docker.

## 0.21.0
- **Protocol compliance checks in the waveform viewer.** When signals are decoded as APB, AXI4-Lite, AXI-Stream, valid/ready handshake, I²C, AHB-Lite or Wishbone, the viewer now also checks the bus rules (address/data held stable through a transfer, `valid` not dropped before `ready`, SDA stable while SCL is high, `STB` only asserted with `CYC`, …). Violations show as red rows in the transaction stream with a `⚠ N protocol violation(s)` summary and hint banner.
- **Transaction-level waveform diff.** `Wave: Diff` now asks whether to compare raw values or decoded transactions; the decoded mode guesses roles per run, decodes both, and reports the first differing transaction and the per-run violation counts in the *10xEngineer Wave Diff* output channel.
- **Exact wide-bus values.** Bus values are formatted straight from their raw bits via BigInt, so 64-bit (and wider) addresses/data no longer lose precision above 2^53. SPI frames accumulate with BigInt as well.
- **Transaction filter fixed.** The transaction-table filter now matches on the decoded fields (decoder, kind, address, data, info, error) instead of the raw JSON, and understands `error` / `violation` keywords.
- **Hardened VCD + diff parsing.** `$timescale` tolerates a space before the unit and fractional multipliers (`1 ns`, `10ns`, `2.5 ns`); value normalization in the diff collapses all-x / all-z and leading zeros consistently.

## 0.20.0
- **Testbench folders renamed** for clarity (legacy `tb/`, `uvm/`, `cocotb/` still discovered and run):
  - Simple SV → `simple_sv_tb/`
  - UVM → `uvm_tb/`
  - cocotb → `cocotb_simple_tb/`
  - **pyuvm** → `pyuvm_tb/` (new: Generate Testbench → pyuvm, Run Test → pyuvm, `dvflow pyuvm`)
- **Generate Testbench** mode list includes pyuvm; **All** writes SV + UVM + cocotb + pyuvm.
- **Run Regression** now asks first: full regression or single test; then asks for waveforms. Default remains **waves only on failure** (failing seed re-run writes `waves.vcd`).

## 0.19.0
- **DV Hub** in the activity-bar sidebar: Select DUT, Generate, Run Regression, Dashboard, Check Tools, and a live project-health checklist. Advanced prove actions stay behind *Show advanced*.
- **Status-bar chip** shows `DUT · simulator · last pass/total` and opens the Hub on click (`tenxDebug.ui.statusBar`).
- **First-run start-path wizard** (student / new RTL / existing repo / library). Skip with `tenxDebug.ui.skipOnboarding`.
- **Command menus regrouped** into Start / Run / Review / Prove submenus in the Explorer and editor context menus, instead of a flat dump of actions.
- **Keybindings:** `Ctrl+Alt+H` Hub, `Ctrl+Alt+R` Run Regression, `Ctrl+Alt+D` Dashboard, `Ctrl+Alt+U` Select DUT, `Ctrl+Alt+G` Generate Testbench, `Ctrl+Alt+T` Check Tools (⌘ on macOS).
- **Marketplace polish:** shorter display name and description; Coverage empty-state leads with open-source tools; palette titles drop redundant `DV:` prefixes; counterexample command uses the shared category.
- **Settings grouped** (Interface / DV flow / Toolchain / Lint / Waveforms / Coverage) with `order` markers.
- Example GitHub Actions recipe: [examples/ci/dvflow.yml](examples/ci/dvflow.yml).

## 0.18.1
- **A new README:** shorter and clearer (840 → 153 lines). It covers highlights, a 4-step start, a visual walkthrough, the features with screenshots, the library, the supported tools, the commands and troubleshooting.
- The full feature reference moved to [docs/REFERENCE.md](docs/REFERENCE.md). Release steps moved to [docs/MAINTAINERS.md](docs/MAINTAINERS.md).
- **Help → Welcome → 10xEngineers EDA** has new steps: *Start from the design library* and *Write expected behaviour*. It also explains that the tools download by themselves, and that Select DUT identifies the design and says why.

## 0.18.0
- **Design library: 106 designs, each with SPEC.md and RTL proven against it** by its own self-check. It covers gates, arithmetic, mux/demux, encoders/decoders, codes (parity, CRC, Gray, Hamming, BCD), ALUs and datapath, flip-flops and shifters, counters (LFSR, PC), memories and register files, FIFOs, state machines, and protocol blocks (APB, AHB-Lite, AXI4-Lite, AXI-Stream, Wishbone, SPI, I²C, UART). **DV: New Design from Library** and `dvflow new` / `dvflow library` start a project from any of them.
- **Automatic identification with reasons:** ports, widths, name and code are scored, and protocol interfaces are recognised. On the library 106/106 are right, and on the RTLLM benchmark 47/49. DV: Select DUT shows the suggestion and why.
- **12 new templates:** logic gate, mux, demux, encoder, priority encoder, decoder, comparator, subtractor, adder-subtractor, multiplier, binary ↔ Gray converter, parity. The FIFO template detects first-word-fall-through designs.
- **Custom designs run everywhere:**
  - Expected values are written with plain port names (`a_real + b_real`), checked, and run in the SV, UVM and cocotb testbenches; cocotb used to have only a placeholder.
  - **DV: Write Expected Behaviour** is a form that checks each expression as you type, with an optional AI draft for review.
  - A project never fails to start because the guessed template does not fit: it starts as custom and says why.
- **Expression engine** (`src/dv/expr.js`): SystemVerilog sizing and signedness rules, translated to Python, and checked against Icarus.
- **Fixes:**
  - Icarus "sorry: constant selects in always_*" notices no longer stop a build; loops in `always_comb` are common.
  - UVM builds use at most 2 parallel Verilator jobs, after laptops ran out of memory.

## 0.17.3
Found by a new end-to-end test that runs all 74 commands in a real VS Code (`test/e2e/`). After these fixes: 71 pass, 3 are skipped by design, and the dashboard tabs and waveform viewer show 0 JavaScript errors.
- **DV: Select DUT** with the RTL in `design/` now proposes the project folder (the parent), not `design/` itself. It used to create a second project inside `design/`.
- **UVM: Validate Testbench** understands the 0.17 folder layout (`uvm/tb`, `agent`, `sequences`, `env`, `tests`). It used to report 11 missing files for a correct environment.
- **Generate UVM Environment** opens the tests file in `tests/`. It used to fail after writing the files.
- **Schematic: Synthesize with Yosys** uses Yosys from the Docker image when none is installed. The default setting value `yosys` used to block that fallback.
- **Lint: Waive Finding** from the Command Palette waives the finding at the cursor (or lets you pick one). It used to crash.

## 0.17.2
- **No more dead end when there is no project.** Every DV command (and **Open Demo Tour**) used to stop with "No dvflow.json found" when the open folder had no DV project. It now says why and offers the way forward: **Select DUT in this file** (when an RTL file is open), **Create Demo Project** or **Open the demo project** (reopens the one you made before), and **Open Folder…**.
- The extension now starts when a folder contains `dvflow.json`, so the Demo Tour opens by itself when the demo folder is opened.
- **Laptops no longer freeze on UVM builds.** Verilator used every CPU core (`-j 0`); large UVM builds could exhaust the memory of WSL / Docker. It now uses half the cores, at most 4 (`DVFLOW_VERILATOR_JOBS` overrides).
- **Safer in folders you have not trusted:** settings that name a program or container image (lint tool paths, simulator folders, waveform converters, toolchain image and mounts) come from your user settings only. The dashboard's *Rerun* button checks workspace trust and accepts only this project's simulators and tests.
- Toolchain containers no longer restart by themselves every time Docker starts.

## 0.17.1
- **The tools image is published:** `ghcr.io/engineerwaseem121-dot/eda-tools:1.0.0` is public. A new user with only Docker installed gets it automatically on the first run (tested: download, smoke test, SV, UVM and cocotb runs).
- **cocotb in folders with spaces** (for example `My Projects`): the generated Makefile and the results file now use paths relative to `cocotb/`, because GNU make splits paths at spaces. Regenerate the cocotb testbench to get it.

## 0.17.0
- **A standard project structure.** `design/` for the RTL, `testplan/` for `testplan.yaml` and `testplan.xlsx`, `tb/`, `cocotb/`, and a UVM environment split into `uvm/tb`, `agent`, `sequences`, `env`, `tests` and `scripts`. See *Project structure* in the README.
  - **DV: Select DUT** offers *Move RTL to design/* when the RTL sits in the project folder (open editors follow, and `dvflow.json` is updated).
  - Older projects are reorganised on the next **DV: Generate Testbench**: the plan moves to `testplan/`, the UVM files go into their folders, and the old flat UVM files are kept in `uvm/_old_flat_layout/`. Until then everything still works from the old places.
  - The UVM Questa scripts (`uvm/scripts/run.do`, `Makefile`, `run.sh`, `run.bat`) compile from `uvm/` with `files.f`.
- **cocotb:** a free-running counter (no enable) was checked one cycle late after reset (`expected 1 got 2`), so correct designs failed. The first step after reset now drives on the same edge the reset ended on. Regenerate the cocotb testbench to get the fix.

## 0.16.1
- **Every run updates the test plan.** UVM and cocotb runs (DV: Run Test → UVM / cocotb) now write the results block of `testplan.yaml` and refresh `testplan.xlsx`, like the SV regressions. Before, they updated only the dashboard.
- **Waveforms for failures, automatically.** The new default waveform mode is *only if the test fails*. Passing runs stay fast with no dump. A failing run is repeated once with the same seed and the waveform on, so `waves.vcd` is in the run folder, in the failure folder and in the dashboard. This applies to single runs, regressions and UVM.
  - **DV: Run Test** asks: *Only if the test fails* (recommended), *Always* or *Never*. Command line: `--waves fail|1|0`; `make WAVES=fail|1|0`.
  - Generated UVM `tb_top` dumps only with `+WAVES`. Regenerate the UVM testbench to get it; older ones still dump on every run.

## 0.16.0
- **Docker works on the first run for new users.** Install Docker, install the extension, press Run.
  - The pinned tools image (`ghcr.io/engineerwaseem121-dot/eda-tools:1.0.0`) downloads by itself the first time a tool is needed, with progress in the Output panel. Cancel stops it. Two VS Code windows share one download.
  - Every image is smoke-tested before it is used (Icarus, Verilator, UVM, Yosys, SymbiYosys, GHDL, cocotb). A failing image is never used; the last working one is kept.
  - **10xEngineers EDA: Update Simulation Tools** and a daily check (`tenxDebug.toolchain.autoUpdate`) move to newer compatible images, the same way.
  - Specific messages for: Docker not installed, not running, no permission, offline or proxy, image private or not published, disk full.
  - Each run logs the image tag and tool versions. Modes: `auto`, `container`, `local`.
  - Pinned tool versions in `container/image.json`, licences in `container/THIRD_PARTY_NOTICES.md`, smoke test `tenx-smoke` in the image.
  - CI builds and smoke-tests the image; publishing is a separate workflow (`publish-image.yml`).
- **Projects in folders with spaces** run in Docker (Icarus and Verilator). Verilator's Makefile cannot build in such folders, so in Docker it builds inside the container.
- **UVM: the monitor reads reset through its clocking block.** It used to read reset directly, which raced with reset release on the same clock edge: on some simulators (Questa, Verilator) the reference model counted one cycle too early, and every check of a counter failed (`expected count=1, actual count=0`). Regenerate the UVM testbench to get the fix.
- **Mod-N counters:** `mod10_counter`, `counter_mod6`, `decade_counter` and `bcd_counter` are modelled as counting 0..N-1 (from the module name, when there is no `N` / `MOD` parameter).
- **DV: Doctor is now DV: Check Tools** (`make check-tools`, `dvflow check-tools`; the old names still work).
- Fixed: a UVM run on Verilator did not write its dashboard ("cov is not defined").
- Update checks report an unreachable registry as such, instead of "up to date".
- README: a 4-step get-started guide, a troubleshooting table, a flow diagram, a Docker first-run diagram, and new pictures (Excel test plan viewer, Docker first run).

## 0.15.2
- **UVM waveforms show the interface signals on every simulator.** Questa, VCS and Xcelium do not write SystemVerilog interface contents to a VCD file. The generated `tb_top` now mirrors every interface signal into plain wires under `tb_top.<name>_if_signals`, so they appear in `waves.vcd`. Verilator already dumped the interface, so the mirror is skipped there. Regenerate the UVM testbench (**DV: Generate Testbench → UVM**) to get it.
- **Split buses are regrouped in the waveform viewer.** When a dump writes a bus as separate bits (`wr_data[7]` … `wr_data[0]`, as Questa does for nets driven through an interface), the viewer shows one bus `wr_data[7:0]` with hex values, as it already did for `rd_data`. Only contiguous bits with no real bus of the same name are merged.

## 0.15.1
- **UVM on Questa: functional coverage now shows in the dashboard.** Newer Questa versions print the Covergroups row with `na` in the Hits and Misses columns. That row was skipped, so the dashboard showed only code coverage while the UCDB / HTML report had the covergroups. Fixes:
  - Covergroups are read from that row, from the `TYPE …` lines of the detailed report, and from the Covergroup Bins row.
  - The **Functional** panel of a UVM run shows the covergroup bins (hit / total). The covergroup panel lists each covergroup type.
- **Coverage choice: Functional + code / Functional only / Code only.** What you pick is what is collected and shown.
  - The panel you didn't ask for says "not requested" instead of a misleading "unavailable".
  - On Questa UVM, *functional only* skips the code instrumentation (`+cover` / `-coverage`) but still saves the UCDB for the covergroups. Before this, "functional only" wrote no UCDB, so no covergroups were reported at all.
  - Command line: `--cov both|code|functional|none`; `1` and `0` still work.
- Removed a leftover note that named `adder4_cg` on every design.

## 0.15.0
- **Memory / RAM template.** Single-port memories are detected by their address port; before this, a RAM with `wr_en` / `rd_en` was mistaken for a FIFO and every test failed.
  - Covers: write then read every address; the first and last address with 00 / FF / AA / 55 patterns; the reset value (taken from a `RESET_VALUE` / `INIT_VALUE` parameter); read and write in the same cycle (old or new data); overwrites; random traffic.
  - Works with 1-cycle or combinational reads, in the SV testbench, UVM, cocotb and formal.
- **Counter:** the terminal count now comes from the design's `N` / `MAX` / `MOD` parameter. A `counter #(.N(9))` used to be modelled as 0..15.
- **Adder:** a carry port as wide as the operands (`Cout[SIZE-1:0]`, the carry out of every stage, as in many ripple-carry adders) is now checked. It used to be ignored silently.
- **CLI:** `--seeds 1` now means seed 1. It used to be read as a bare flag, and the default seeds ran.
- `examples/sites/`: ripple-carry adder, D flip-flop, memory and 0..N counter, matching the VLSI Verify, ChipVerify and Verification Guide tutorials (original code; source URLs recorded), plus a list of more sites with designs to try.

## 0.14.0
- **Excel viewer in VS Code.** `testplan.xlsx`, coverage workbooks and any other `.xlsx` open in a read-only tab. No Excel or separate viewer extension needed.
  - Sheet tabs with row counts, search (`/`), sort by any column, a sticky header and coloured status cells (PASS / FAIL / HOLE / NOT RUN …).
  - Paths of files and run folders are clickable. Summary sheets show as key/value lists.
  - **Copy** puts the visible rows on the clipboard as tab-separated text. **Open in Excel** and **Reveal** are also there.
  - The tab follows the file when a regression rewrites it.
  - Open it with **DV: View Test Plan (Excel) in VS Code**, **Excel: View in VS Code**, the right-click menu on `.xlsx`, or **View Excel plan** after generating a test plan.
  - Registered as an optional editor, so it never takes `.xlsx` away from the app you use by default.
- Dependency-free `.xlsx` reader: zip + SpreadsheetML, with shared and inline strings, numbers, booleans and cached formula results.

## 0.13.0
- **FIFO template.** Synchronous FIFOs are now verified out of the box instead of falling back to "custom".
  - Detected from the module name (`fifo`, `queue`) or its ports (full/empty, wr_en/rd_en).
  - Depth comes from `ADDR_WIDTH` / `DEPTH` or the count width; `behavior.depth` and `behavior.fwft` (first-word fall-through) can override.
  - The reference model checks full, empty, wr_ready, count, rd_valid and rd_data. There are 7 scenarios (write/read order, full + write while full, read while empty, read and write in the same cycle when empty, half full and full, pointer wrap, reset, random) and 9 coverage bins.
  - Works in the SV testbench, UVM (including Verilator), cocotb and formal. Formal runs a bounded check on a small instance of the same RTL (4 entries × 4 bits, 12 cycles), about a minute instead of hours.
- **Typographic quotes in the DUT** (`’0`, `1’b0`, curly double quotes, en dashes pasted from documents or chat) are reported with file:line:column before anything runs, instead of a cryptic compiler error. The error offers **Fix quotes**, and the new command **DV: Fix Typographic Quotes in DUT** does the same. Comments are ignored, and the fix can be undone.

## 0.12.4
- Published under the Marketplace publisher `WaseemAbbas`: the extension ID is `WaseemAbbas.10xengineer-eda`.
- README: the coverage dashboard, holes, analysis, testplan and waveform/FSM pictures are re-taken from the current build, with numbered labels. The old sidebar picture is replaced by the UVM architecture diagram. The example VCD header carries the current product name.
- CI: one small job (syntax check, unit tests, Icarus end-to-end with the Excel test plan, `.vsix` package). Tags `v*` publish a GitHub Release.

## 0.12.3
- **Demo in pictures.** 11 labelled screenshots in `images/demo/`, taken from a complete run on one design (`reg_32_bit.sv`). Each has numbered labels with an explanation bar. They appear in the README (*See it working*) and in the Welcome walkthrough steps (demo, dashboard, run, UVM, sign-off, quality).
- Fix: the run panel showed raw Markdown links (`[sim.log](sim.log)`) in the triage notes.
- Fix: X-trace showed raw simulation ticks (*unknown since 15000*); it now shows formatted times (*15 ns*).
- `package.json`: `repository` and `bugs` links.

## 0.12.2
- **testplan.xlsx is created together with testplan.yaml.** This applies to Generate Test Plan, Generate Testbench, `dvflow init` and `dvflow generate --yes`.
  - The workbook has Summary, Requirements, Scenarios, Coverage bins, Checkers and Tests sheets, marked NOT RUN until the first regression, which rewrites it with results.
  - If the plan is already up to date but the Excel file is missing, it is created.
  - Existing results are kept when the latest run covers every scenario.

## 0.12.1
- Marketplace listing: new display name, description, keywords and the Testing category.
- README: new opening, with *Why design-verification engineers switch*, *One extension instead of many* (what it covers, and what to keep alongside it), and a tip to disable overlapping extensions.

## 0.12.0
- **Waveform: SPI-Flash decoder** (on top of SPI). Gives one transaction per chip-select frame, with:
  - the opcode name (READ / FAST_READ / PAGE_PROGRAM / sector, block and chip erase / RDSR / RDID / 4-byte variants …), address, data, and the status bits WIP/WEL
  - an error flag on program, erase or WRSR sent without WREN
- **Waveform: RISC-V instruction-trace decoder** (clk, valid, pc, insn). Disassembles RV32I, M, Zicsr and the common compressed instructions, shows branches as taken or not taken, and flags illegal encodings. Roles are auto-mapped from RVFI / retire / trace names.
- **X-trace through RTL drivers.** Walks an X back through `assign`, `always` blocks (including their if/case conditions) and instance port connections to its origin. Each step links to file:line, and the origin comes with an explanation.
- **Cross-probe.** Right-click → *Go to declaration in RTL*. The opt-in `tenxDebug.wave.crossProbe.followWaveformSelection` setting follows the selection without taking focus. Ambiguous names are never guessed.
- **Contrast floor** for trace colours (`tenxDebug.wave.theme.minContrast`, default 3:1 WCAG), applied live on theme changes.
- **Large files.** VCDs are read in 4 MiB chunks, with a size ceiling (`tenxDebug.wave.maxFileMB`, default 256).
- **One-time prompt** to make the viewer the default for `*.vcd` when an editor opens it as text.
- **VHDL language id** for `.vhd` / `.vhdl`, so inline values work without a VHDL extension.
## 0.11.1
- **Seed ranges.** Run Test, Run Regression, UVM and cocotb prompts, and `--seeds` on the command line, accept one seed (`7`, the same stimulus again), lists (`1,5,9`), ranges (`0:100`, both ends included), stepped ranges (`0:100:10`), `random N` and mixes (`1,2,10:20,random 5`). The prompt validates while you type and shows how many runs it means. Seed 0 is valid. `--seed N --count M` still works.

## 0.11.0
- **Create Demo Project + Demo Tour.** One command creates a ready-made project (a 4-bit adder with SV, UVM and cocotb testbenches and a test plan) and opens a tour with one button per feature: toolchain, generated files, regression, dashboard, Verilator code coverage, UVM, cocotb, plant a bug, formal counterexample, fix and compare, mutation testing, sign-off. Each step explains what it does and why it matters, and runs with no prompts.
- **`dvflow init --file <rtl.sv>`** goes from an RTL file to `dvflow.json` and every testbench in one step (template guessed from the RTL; top module = the one nothing else instantiates).
- **README:** Quick start (5-minute demo), Step by step with your own design (each step with what you get and why it matters), Feature guide for 0.7–0.10, dvflow command line, updated command list.
- Getting Started walkthrough: new first step *Try the demo*.

## 0.10.0
- **Synthesis** (*DV: Synthesize DUT*): Yosys generic synthesis of the DUT reports cells, flip-flops, inferred latches with the signal names, logic depth and design problems (undriven nets, multiple drivers, loops), and writes a gate netlist (Verilog, plus JSON that opens as a schematic).
- **Gate-level simulation** (*DV: Gate-Level Simulation*): the SV testbench re-runs on the synthesized netlist (Icarus or Verilator), with its own dashboard (tagged *gls*; it never overwrites the RTL test plan).
- **Logic equivalence (LEC):** RTL vs netlist is proven formally. Yosys structural `equiv_*` comes first; for sequential designs whose flip-flops were renamed, a miter with temporal induction proves the outputs equal.
- **Formal proof with no hand-written properties** (*DV: Formal Proof*): a harness is generated from the template's reference model (`formal/<top>_formal.sv`, `formal/<top>.sby`), with one assertion per checked output and one cover per coverage bin. SymbiYosys proves the DUT equals the spec for every input sequence (k-induction), names the failing output with a counterexample waveform, and reports which coverage bins are reachable.
- **DV: Sign-off Check** runs lint (Verilator -Wall), synthesis, LEC, gate-level simulation and formal in one go: a checklist report (`runs/<id>-signoff/signoff.html`), a *Sign-off* panel on the dashboard Overview, and `dvflow signoff` on the command line.
- Generated UVM / cocotb / SV testbenches unchanged; walkthrough step added.

## 0.9.0
- **Dashboard for UVM runs.** Every UVM run (any simulator) now gets the same dashboard as a regression: runs with scoreboard check counts, log and waveform, scenarios and requirements (UVM tests mapped to the test plan), failures, History and Compare, plus Rerun from the run panel. Questa covergroup and code coverage show in Coverage.
- **cocotb (Python) testbench generator.** *DV: Generate Testbench → cocotb* (or *All*) writes `cocotb/test_<top>.py` with a Python reference model for each template (adder, counter, up/down counter, register, latch, shift register, pipeline; a fill-in skeleton for custom), tests with the same names and scenario IDs as the SV and UVM testbenches, and a Makefile for Icarus or Verilator.
- **Run cocotb from VS Code:** *DV: Run Test → cocotb testbench*. It runs in the Docker toolchain (or a local cocotb), one test and seed per run, and opens the dashboard. CLI: `dvflow cocotb`, `dvflow generate --mode cocotb|all`.
- Toolchain image: adds `python3-dev`. cocotb needs libpython to embed Python in the simulator; before this it was installed but could not run.

## 0.8.0
- **Mutation testing (DV: Mutation Test / `dvflow mutate`)** measures testbench quality. It plants small bugs in copies of the DUT (operator swaps, flipped constants, edge changes, dropped inversions), runs the regression on each, and reports the share caught. Survivors are formally checked with Yosys, so a mutant that is logically identical to the original is marked *equivalent* instead of being reported as a testbench hole. The report links each mutant to its line; the dashboard Overview gets a *Testbench quality* panel.
- **Verilator code coverage:** with coverage on, the `coverage.dat` of every run is merged (`verilator_coverage`) into line, branch, expression and toggle coverage for the DUT files, a list of uncovered DUT lines with what was missed there (clickable in the dashboard), annotated sources and LCOV. Works in the Docker toolchain, so code coverage no longer needs a commercial license.
- **Getting Started walkthrough** (Welcome page → *10xEngineers EDA: from one RTL file to a verified design*): seven steps with a button each, from toolchain setup to mutation testing.
- Standalone HTML reports (mutation testing) open in an editor panel whose links jump to the source line.

## 0.7.3
- Fixed: picking the DUT file again as a dependency in **DV: Select DUT** listed it twice and every simulator failed with "module already declared". Duplicates are now removed, also in existing `dvflow.json` files.
- Fixed: a project with no coverage bins (the "custom" template) generated a `case` with two `default` items, which Verilator rejects.
- A "custom" project whose reference model is still the placeholder now stops before simulating, and says how to fix it, instead of failing every check.

## 0.7.2
- **Dashboard: History tab.** Pass-rate and coverage trend across every run in runs/ (simple TB and UVM, all simulators), with filters by simulator, testbench and full suites. Runs that executed nothing (for example licence-blocked) show as markers instead of 0%. Click a point to open that run.
- **Compare runs:** newly failing, fixed and unchanged tests, time and coverage-bin differences. Link with `#cmp-<run id>`.
- **Waveform viewer in the run detail panel:** the run's VCD is embedded, with zoom, pan, a cursor showing every signal's value and a signal filter. Times printed in the log (`t=125 ns`, `@ 175000`) jump the cursor.
- **Rerun with waves** from the run detail panel. In VS Code it starts the run and opens its dashboard; in a browser it copies the command.
- **Ctrl+K quick search** across runs, bins, scenarios, requirements, tabs and earlier runs.
- Runs table: duration bar per run.

## 0.7.1
- **UVM on Verilator works** (no commercial license): the toolchain image now ships Verilator 5.054 from the official prebuilt image (image build ~1 min instead of ~20) and the CHIPS Alliance UVM 2020.3.2 kit for Verilator.
- Verilator UVM builds compile inside the container's own filesystem (thousands of C++ files are far too slow on a Windows-mounted folder) with a separate 30-minute build timeout.
- Generated UVM testbenches compile on Verilator: clocking-block modports and covergroups are guarded with `ifndef VERILATOR`.
- DV: Run Test → UVM lets you select several tests at once.
- Fixed: container runs returned before the tool finished (`setsid -w`); WSL no longer stops the toolchain container between runs; SymbiYosys works in the image.

## 0.7.0
- **Open-source toolchain in a container.** Icarus, Verilator (with UVM), GHDL, Yosys, SymbiYosys, cocotb/pyuvm and make can now run from a Docker image, so users only install Docker. The engine can be Docker Desktop, Docker Engine inside WSL, Podman, or Docker on Linux/macOS.
  - In the default `auto` mode, local tools are used when installed and the container otherwise. Every tool call goes through it: DV run/regression/doctor, UVM on Verilator, lint, schematics and formal.
  - New commands: *Set Up Open-Source Toolchain* (build or pull the image), *Status*, *Open Terminal in Container*, *Switch Mode*, *Stop Containers*. A status bar item shows the toolchain state, and the CLI gets `dvflow toolchain status|build|stop` plus `--toolchain`.
  - The extension offers to set it up once when no open-source simulator is installed.
- **DV: Run Test** asks for the testbench (simple or UVM) and the simulator: Icarus/Questa/VCS/Verilator for simple testbenches, Questa/VCS/Verilator for UVM. New `dvflow uvm` command.
- **Questa coverage:** per-run UCDBs are merged with `vcover` into summary, details and HTML reports. Code coverage is reported for the DUT's design units only, and covergroup coverage for UVM runs. Run Test and Run Regression ask whether to collect code coverage.
- **DV dashboard redesigned:** verdict header, KPI rings, a test × seed grid, a run detail panel with the embedded log (error highlighting, search, errors only), coverage heatmap, traceability tree, failure triage, light/dark/auto theme and keyboard shortcuts.
- **UVM: Show Architecture Diagram** (UVM Verification Hierarchy view): components, TLM ports and connections, the sequences started per test, the virtual interface hand-off, a phase map and config_db cross-reference. Generated from the sources, with SVG export.

## 0.6.3
- Lint with Icarus skips files it cannot parse (UVM, classes, concurrent SVA, clocking blocks, covergroups) instead of reporting false errors, and says why when run from the command.
- Lint ignores "Unknown module type" from Icarus: a module defined in another file is not a defect of the file being linted.
- Waveform search accepts full paths without the bit range, e.g. `dut.state == 4`.

## 0.6.2
- FSM extraction understands casts around the next-state value, e.g. `next_state = state_t'(din ? S_1 : S_IDLE);`. Before, such FSMs showed no transitions.
- Lint finds Icarus Verilog in `C:\iverilog\bin` (or `/usr/local/bin`, `/opt/homebrew/bin`) when it is not on PATH.
- DV flow: `dvflow.cmd` generated by the CLI on the editor's runtime now points at that runtime instead of a missing `node`.

## 0.6.1
- Renamed to **10xEngineers EDA**. The extension ID is now `10xengineers.10xengineer-eda`, and the MCP server is named `10xengineer-eda`. Settings (`tenxDebug.*`) and command IDs are unchanged.
- Waveforms: a `<dump>.tenxview.json` file next to a dump sets the starting view (rows, decoders, markers, cursor, tools tab).

## 0.6.0
- Waveform viewer:
  - **named multi-markers** (Markers tab, Δ to cursor and to the previous marker, rename, `N` to jump)
  - per-signal color, stroke and fill, and renderers bus / analog step / linear
  - radix unsigned, UTF-8 and float
  - WaveTrace-compatible settings `tenxDebug.wave.*`: display, keyboard, mouse and palette
- **Tools panel**:
  - 9 protocol decoders (UART, SPI, I²C, APB, AHB-Lite, AXI4-Lite, AXI-Stream, Wishbone, valid/ready) with decoded rows and a transaction table
  - multi-signal pattern search
  - switching activity
  - X-trace
  - log correlation for cocotb, UVM, Questa and `$display` lines
- GTKWave `.gtkw` import. `.fst` / `.lxt` / `.lxt2` / `.ghw` open through configurable converters.
- Waveform diff, opened side by side at the first divergence.
- Signal values at the cursor are shown inline in Verilog, SystemVerilog and VHDL.
- WaveDrom: own renderer, and SVA generation from nodes and edges (exact cycle delays or labelled windows), exported as a `.sv` checker.
- Yosys JSON schematic: click through to the source, "What drives this?" / "What does it drive?" cones, and synthesize with yosys.
- Lint waivers: `.tenx-waivers.json` plus inline `tenx-lint-waive`, with quick fixes.

## 0.1.0
- Initial release.
- VCD waveform viewer: signal browser, zoom/pan, cursor/marker, radix, live reload.
- FSM extraction from Verilog/SystemVerilog, live diagrams, SVG/Mermaid/DOT export, FSM lint checks.
- FSM state decoding and FSM coverage in the waveform viewer.
- Verilog / SystemVerilog / UVM syntax highlighting, outline, go-to-definition, snippets, UVM generator.
- Verilator / Icarus Verilog lint integration.
- Coverage dashboard: code + functional coverage from UCDB / vcover / LCOV / Verilator. Hit, hole, code and assertion sheets, analysis with constraint suggestions, Excel/CSV export, editor highlighting, trend.
- UVM environment generator driven by DUT port parsing: active/passive config, coverage, scoreboard, SVA, source list, Questa scripts.
- Questa integration: auto-detects the install on Windows and Linux, runs simulations, merges UCDBs.
