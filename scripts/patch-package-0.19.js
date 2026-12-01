'use strict';
/* One-shot package.json updater for the 0.19 professional polish release. */
const fs = require('fs');
const path = require('path');
const pkgPath = path.join(__dirname, '..', 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

pkg.displayName = '10xEngineers EDA';
pkg.description = 'Verilog, SystemVerilog and UVM verification in VS Code: generate SV/UVM/cocotb testbenches from RTL, run Icarus/Verilator/Questa/VCS regressions, waveforms, coverage, formal and sign-off. Docker installs the open-source tools automatically.';
pkg.version = '0.19.0';

const cmds = pkg.contributes.commands;
const byId = Object.fromEntries(cmds.map(c => [c.command, c]));

function retitle(id, title) {
  if (byId[id]) byId[id].title = title;
}
// Cleaner palette titles (category already prefixes "10xEngineers EDA")
retitle('tenxDebug.dv.selectDut', 'Select DUT');
retitle('tenxDebug.dv.generateTestPlan', 'Generate Test Plan');
retitle('tenxDebug.dv.newFromLibrary', 'New Design from Library');
retitle('tenxDebug.dv.writeBehaviour', 'Write Expected Behaviour');
retitle('tenxDebug.dv.viewTestPlan', 'View Test Plan (Excel)');
retitle('tenxDebug.dv.fixQuotes', 'Fix Typographic Quotes in DUT');
retitle('tenxDebug.dv.generateTestbench', 'Generate Testbench');
retitle('tenxDebug.dv.runTest', 'Run Test');
retitle('tenxDebug.dv.runRegression', 'Run Regression');
retitle('tenxDebug.dv.openDashboard', 'Open Dashboard');
retitle('tenxDebug.dv.rerunFailed', 'Rerun Failed Test');
retitle('tenxDebug.dv.openFailure', 'Open Failure Artifacts');
retitle('tenxDebug.dv.capabilities', 'Show Simulator Capabilities');
retitle('tenxDebug.dv.aiSummarize', 'Summarize Failure with AI (opt-in)');
retitle('tenxDebug.dv.aiDraftScenarios', 'Draft Scenarios with AI (opt-in)');
retitle('tenxDebug.dv.configureSimulators', 'Configure Simulators');
retitle('tenxDebug.dv.doctor', 'Check Tools');
retitle('tenxDebug.dv.retry', 'Retry Last Run');
retitle('tenxDebug.dv.selectSimulator', 'Select Simulator');
retitle('tenxDebug.dv.runFormal', 'Run Formal (SymbiYosys)');
retitle('tenxDebug.dv.exportTestPlanExcel', 'Export Test Plan to Excel');
retitle('tenxDebug.dv.signoff', 'Sign-off Check');
retitle('tenxDebug.dv.synth', 'Synthesize DUT (Yosys)');
retitle('tenxDebug.dv.gls', 'Gate-Level Simulation');
retitle('tenxDebug.dv.formalProve', 'Formal Proof');
retitle('tenxDebug.dv.mutate', 'Mutation Test');
if (byId['tenxDebug.openCounterexample']) {
  byId['tenxDebug.openCounterexample'].category = '10xEngineers EDA';
  byId['tenxDebug.openCounterexample'].title = 'Open Counterexample';
}

const extra = [
  { command: 'tenxDebug.hub.open', title: 'Open DV Hub', category: '10xEngineers EDA', icon: '$(home)' },
  { command: 'tenxDebug.onboarding.wizard', title: 'Choose Start Path', category: '10xEngineers EDA', icon: '$(compass)' }
];
for (const c of extra) {
  if (!byId[c.command]) cmds.push(c);
}

pkg.contributes.submenus = [
  { id: 'tenxDebug.explorer.start', label: '10xEDA: Start' },
  { id: 'tenxDebug.explorer.run', label: '10xEDA: Run' },
  { id: 'tenxDebug.explorer.review', label: '10xEDA: Review' },
  { id: 'tenxDebug.explorer.prove', label: '10xEDA: Prove' },
  { id: 'tenxDebug.editor.nav', label: '10xEngineers EDA' }
];

pkg.contributes.keybindings = [
  { command: 'tenxDebug.hub.open', key: 'ctrl+alt+h', mac: 'cmd+alt+h', when: 'workspaceFolderCount > 0' },
  { command: 'tenxDebug.dv.runRegression', key: 'ctrl+alt+r', mac: 'cmd+alt+r', when: 'workspaceFolderCount > 0' },
  { command: 'tenxDebug.dv.openDashboard', key: 'ctrl+alt+d', mac: 'cmd+alt+d', when: 'workspaceFolderCount > 0' },
  { command: 'tenxDebug.dv.selectDut', key: 'ctrl+alt+u', mac: 'cmd+alt+u', when: 'editorLangId == systemverilog || editorLangId == verilog' },
  { command: 'tenxDebug.dv.generateTestbench', key: 'ctrl+alt+g', mac: 'cmd+alt+g', when: 'workspaceFolderCount > 0' },
  { command: 'tenxDebug.dv.doctor', key: 'ctrl+alt+t', mac: 'cmd+alt+t', when: 'workspaceFolderCount > 0' }
];

// Views: Hub first
pkg.contributes.views.tenxDebug = [
  { id: 'tenxDebug.hub', name: 'DV Hub', type: 'webview' },
  { id: 'tenxDebug.fsmExplorer', name: 'FSM Explorer' },
  { id: 'tenxDebug.waveFiles', name: 'Waveforms' },
  { id: 'tenxDebug.coverageFiles', name: 'Coverage & Testplan' },
  { id: 'tenxDebug.designHierarchy', name: 'Design Hierarchy' },
  { id: 'tenxDebug.uvmHierarchy', name: 'UVM Verification Hierarchy' }
];

pkg.contributes.viewsWelcome = [
  {
    view: 'tenxDebug.fsmExplorer',
    contents: 'No FSMs found yet. Open a Verilog/SystemVerilog file with enum/localparam states and a case statement.\n[Rescan Workspace](command:tenxDebug.refreshFsms)\n[Open DV Hub](command:tenxDebug.hub.open)'
  },
  {
    view: 'tenxDebug.waveFiles',
    contents: 'No waveform dumps in this workspace yet. After a failing regression, waves.vcd appears in the run folder.\n[Open a Waveform](command:tenxDebug.openWaveform)\n[Run Regression](command:tenxDebug.dv.runRegression)\n[Open DV Hub](command:tenxDebug.hub.open)'
  },
  {
    view: 'tenxDebug.coverageFiles',
    contents: 'No coverage reports yet (Verilator coverage.dat, LCOV .info, or UCDB).\n[Check Tools](command:tenxDebug.dv.doctor)\n[Run Regression](command:tenxDebug.dv.runRegression)\n[Open Coverage Report](command:tenxDebug.openCoverage)\n[Open DV Hub](command:tenxDebug.hub.open)'
  }
];

const menus = pkg.contributes.menus;
menus['explorer/context'] = [
  { submenu: 'tenxDebug.explorer.start', when: 'resourceLangId == systemverilog || resourceLangId == verilog', group: '10xeda@1' },
  { submenu: 'tenxDebug.explorer.run', when: 'resourceLangId == systemverilog || resourceLangId == verilog || explorerResourceIsFolder || resourceFilename == run.do || resourceFilename == dvflow.json', group: '10xeda@2' },
  { submenu: 'tenxDebug.explorer.review', group: '10xeda@3' },
  { submenu: 'tenxDebug.explorer.prove', when: 'resourceLangId == systemverilog || resourceLangId == verilog || resourceFilename == dvflow.json', group: '10xeda@4' },
  { command: 'tenxDebug.xlsx.view', when: 'resourceExtname == .xlsx || resourceExtname == .xlsm', group: 'navigation@9' },
  { command: 'tenxDebug.openWaveform', when: 'resourceExtname =~ /^\\.(vcd|fst|ghw|lxt2?)$/', group: 'navigation' },
  { command: 'tenxDebug.wave.diff', when: 'resourceExtname =~ /^\\.(vcd|fst|ghw|lxt2?)$/', group: 'navigation' },
  { command: 'tenxDebug.wavedrom.preview', when: 'resourceExtname == .wavedrom || resourceExtname == .wdjson', group: 'navigation' },
  { command: 'tenxDebug.openCoverage', when: 'resourceExtname == .ucdb || resourceExtname == .info || resourceExtname == .dat || resourceFilename =~ /cov/i', group: 'navigation' }
];

menus['tenxDebug.explorer.start'] = [
  { command: 'tenxDebug.hub.open', group: '1_hub@0' },
  { command: 'tenxDebug.dv.selectDut', group: '1_hub@1' },
  { command: 'tenxDebug.dv.generateTestbench', group: '1_hub@2' },
  { command: 'tenxDebug.dv.writeBehaviour', group: '1_hub@3' },
  { command: 'tenxDebug.dv.newFromLibrary', group: '2_lib@0' },
  { command: 'tenxDebug.demo.create', group: '2_lib@1' },
  { command: 'tenxDebug.newUvmAgent', group: '3_legacy@0' },
  { command: 'tenxDebug.addToSourceList', group: '3_legacy@1' }
];
menus['tenxDebug.explorer.run'] = [
  { command: 'tenxDebug.dv.runRegression', group: '1_run@0' },
  { command: 'tenxDebug.dv.runTest', group: '1_run@1' },
  { command: 'tenxDebug.dv.retry', group: '1_run@2' },
  { command: 'tenxDebug.dv.doctor', group: '2_tools@0' },
  { command: 'tenxDebug.dv.selectSimulator', group: '2_tools@1' },
  { command: 'tenxDebug.runQuesta', when: 'explorerResourceIsFolder || resourceFilename == run.do', group: '3_questa@0' }
];
menus['tenxDebug.explorer.review'] = [
  { command: 'tenxDebug.dv.openDashboard', group: '1_rev@0' },
  { command: 'tenxDebug.dv.viewTestPlan', group: '1_rev@1' },
  { command: 'tenxDebug.openWaveform', group: '1_rev@2' },
  { command: 'tenxDebug.coverageDashboard', group: '1_rev@3' },
  { command: 'tenxDebug.showFsm', when: 'resourceLangId == systemverilog || resourceLangId == verilog', group: '2_rtl@0' },
  { command: 'tenxDebug.netlist.synthesize', when: 'resourceLangId == systemverilog || resourceLangId == verilog', group: '2_rtl@1' },
  { command: 'tenxDebug.netlist.open', when: 'resourceExtname == .json', group: '2_rtl@2' }
];
menus['tenxDebug.explorer.prove'] = [
  { command: 'tenxDebug.dv.signoff', group: '1_prove@0' },
  { command: 'tenxDebug.dv.formalProve', group: '1_prove@1' },
  { command: 'tenxDebug.dv.gls', group: '1_prove@2' },
  { command: 'tenxDebug.dv.mutate', group: '1_prove@3' }
];

menus['editor/context'] = [
  { submenu: 'tenxDebug.editor.nav', when: 'resourceLangId == systemverilog || resourceLangId == verilog', group: '10xeda@1' },
  { command: 'tenxDebug.wavedrom.preview', when: 'resourceExtname == .wavedrom || resourceExtname == .wdjson || resourceExtname == .json', group: '10xeda@2' },
  { command: 'tenxDebug.specToTestplan', when: 'resourceExtname == .md || resourceExtname == .txt', group: '10xeda@3' }
];
menus['tenxDebug.editor.nav'] = [
  { command: 'tenxDebug.hub.open', group: '1_hub@0' },
  { command: 'tenxDebug.dv.selectDut', group: '1_hub@1' },
  { command: 'tenxDebug.showDrivers', group: '2_xref@0' },
  { command: 'tenxDebug.showLoads', group: '2_xref@1' },
  { command: 'tenxDebug.showAssertCover', group: '2_xref@2' },
  { command: 'tenxDebug.netlist.whatDrives', when: 'tenxDebug.showAdvanced', group: '3_adv@0' },
  { command: 'tenxDebug.netlist.whatLoads', when: 'tenxDebug.showAdvanced', group: '3_adv@1' },
  { command: 'tenxDebug.showFsm', group: '4_vis@0' }
];

menus['editor/title'] = [
  { command: 'tenxDebug.hub.open', when: 'resourceLangId == systemverilog || resourceLangId == verilog', group: 'navigation@0' },
  { command: 'tenxDebug.showFsm', when: 'resourceLangId == systemverilog || resourceLangId == verilog', group: 'navigation@1' }
];

menus['view/title'] = [
  { command: 'tenxDebug.hub.open', when: 'view == tenxDebug.hub', group: 'navigation' },
  { command: 'tenxDebug.onboarding.wizard', when: 'view == tenxDebug.hub', group: 'navigation' },
  { command: 'tenxDebug.refreshFsms', when: 'view == tenxDebug.fsmExplorer', group: 'navigation' },
  { command: 'tenxDebug.refreshWaves', when: 'view == tenxDebug.waveFiles', group: 'navigation' },
  { command: 'tenxDebug.openWaveform', when: 'view == tenxDebug.waveFiles', group: 'navigation' },
  { command: 'tenxDebug.refreshCoverage', when: 'view == tenxDebug.coverageFiles', group: 'navigation' },
  { command: 'tenxDebug.openCoverage', when: 'view == tenxDebug.coverageFiles', group: 'navigation' },
  { command: 'tenxDebug.dv.runRegression', when: 'view == tenxDebug.coverageFiles', group: 'navigation' },
  { command: 'tenxDebug.dv.doctor', when: 'view == tenxDebug.coverageFiles', group: 'navigation' },
  { command: 'tenxDebug.loadTestplan', when: 'view == tenxDebug.coverageFiles', group: 'navigation' },
  { command: 'tenxDebug.runQuesta', when: 'view == tenxDebug.coverageFiles && tenxDebug.showAdvanced', group: 'navigation' },
  { command: 'tenxDebug.configureQuesta', when: 'view == tenxDebug.coverageFiles && tenxDebug.showAdvanced', group: 'navigation' },
  { command: 'tenxDebug.filterHierarchy', when: 'view == tenxDebug.designHierarchy || view == tenxDebug.uvmHierarchy', group: 'navigation' },
  { command: 'tenxDebug.refreshHierarchy', when: 'view == tenxDebug.designHierarchy || view == tenxDebug.uvmHierarchy', group: 'navigation' },
  { command: 'tenxDebug.uvmArchitecture', when: 'view == tenxDebug.uvmHierarchy', group: 'navigation@0' },
  { command: 'tenxDebug.classGraph', when: 'view == tenxDebug.uvmHierarchy', group: 'navigation' },
  { command: 'tenxDebug.validateTestbench', when: 'view == tenxDebug.uvmHierarchy', group: 'navigation' }
];

// Settings: add UI group + order markers via markdownDescription prefixes
const props = pkg.contributes.configuration.properties;
props['tenxDebug.ui.showAdvanced'] = {
  type: 'boolean',
  default: false,
  order: 1,
  markdownDescription: '### Interface\nShow advanced commands (Questa-first actions, netlist deep-links, formal extras) in menus. Turn on after your first green regression.'
};
props['tenxDebug.ui.skipOnboarding'] = {
  type: 'boolean',
  default: false,
  order: 2,
  description: 'Do not show the first-run start-path wizard.'
};
props['tenxDebug.ui.statusBar'] = {
  type: 'boolean',
  default: true,
  order: 3,
  description: 'Show the DUT · simulator · last-run chip in the status bar.'
};

// Group existing settings with section headers (order)
const sections = [
  ['tenxDebug.dv.simulator', '### DV flow', 10],
  ['tenxDebug.dv.timeoutSeconds', null, 11],
  ['tenxDebug.dv.icarusBin', null, 12],
  ['tenxDebug.dv.vcsBin', null, 13],
  ['tenxDebug.dv.ai.enable', null, 14],
  ['tenxDebug.regression.parallel', null, 15],
  ['tenxDebug.toolchain.mode', '### Toolchain (Docker)', 20],
  ['tenxDebug.toolchain.engine', null, 21],
  ['tenxDebug.toolchain.image', null, 22],
  ['tenxDebug.toolchain.autoUpdate', null, 23],
  ['tenxDebug.toolchain.wslDistro', null, 24],
  ['tenxDebug.toolchain.mounts', null, 25],
  ['tenxDebug.lint.tool', '### Lint & language', 30],
  ['tenxDebug.lint.onSave', null, 31],
  ['tenxDebug.lint.slangPath', null, 32],
  ['tenxDebug.lint.verilatorPath', null, 33],
  ['tenxDebug.lint.iverilogPath', null, 34],
  ['tenxDebug.lint.extraArgs', null, 35],
  ['tenxDebug.lint.waiversFile', null, 36],
  ['tenxDebug.uvmLint.enable', null, 37],
  ['tenxDebug.inlayHints.enable', null, 38],
  ['tenxDebug.format.collapseBlankLines', null, 39],
  ['tenxDebug.fsm.codeLens', null, 40],
  ['tenxDebug.fsm.diagnostics', null, 41],
  ['tenxDebug.wave.inlineValues', '### Waveforms', 50],
  ['tenxDebug.wave.maxFileMB', null, 51],
  ['tenxDebug.coverage.goal', '### Coverage & Questa', 60],
  ['tenxDebug.coverage.openAfterRun', null, 61],
  ['tenxDebug.questa.path', null, 62],
  ['tenxDebug.questa.reportArgs', null, 63]
];
for (const [key, header, order] of sections) {
  const p = props[key];
  if (!p) continue;
  p.order = order;
  if (header) {
    const body = p.markdownDescription || p.description || '';
    p.markdownDescription = header + '\n\n' + body;
    delete p.description;
  }
}

// Task definition wording
const td = pkg.contributes.taskDefinitions.find(t => t.type === 'dvflow');
if (td && td.properties && td.properties.command) {
  td.properties.command.description = 'dvflow command; regress writes runs/<id>/results.json which the DV Hub and dashboard read';
}

// Walkthrough: insert hub step after demo
const wt = pkg.contributes.walkthroughs && pkg.contributes.walkthroughs[0];
if (wt && !wt.steps.some(s => s.id === 'hub')) {
  wt.steps.splice(1, 0, {
    id: 'hub',
    title: 'Open the DV Hub',
    description: 'The sidebar Hub is the daily control surface: Select DUT, Generate, Run Regression, Dashboard and Check Tools. Advanced prove steps appear after you turn on Show advanced.\n[Open DV Hub](command:tenxDebug.hub.open)',
    media: { markdown: 'media/walkthrough/demo.md' },
    completionEvents: ['onCommand:tenxDebug.hub.open']
  });
}

fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
console.log('package.json patched to', pkg.version, 'commands=', pkg.contributes.commands.length);
