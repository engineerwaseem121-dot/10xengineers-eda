'use strict';
/* DV Hub sidebar + first-run role wizard. Primary surface for the daily path. */
const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const runner = require('./runner');

const ROLE_KEY = 'tenxDebug.onboarding.role';
const WIZARD_KEY = 'tenxDebug.onboarding.seen';

function latestResults(root) {
  const dir = path.join(root, 'runs');
  let ids = [];
  try { ids = fs.readdirSync(dir).filter(n => /^\d{8}-\d{6}/.test(n)).sort(); } catch (e) { return null; }
  if (!ids.length) return null;
  const id = ids[ids.length - 1];
  try {
    const res = JSON.parse(fs.readFileSync(path.join(dir, id, 'results.json'), 'utf8'));
    const t = res.totals || {};
    const pass = t.pass != null ? t.pass : (res.runs || []).filter(r => r.status === 'PASS').length;
    const total = t.runs != null ? t.runs : (res.runs || []).length;
    return { id, pass, total, fail: Math.max(0, total - pass) };
  } catch (e) { return { id, pass: null, total: null, fail: null }; }
}

function health(root, cfg) {
  const items = [];
  const push = (ok, label, fix) => items.push({ ok, label, fix });
  push(!!cfg, 'dvflow.json', 'Select DUT');
  if (cfg) {
    push(!!(cfg.dut && cfg.dut.top), `DUT: ${cfg.dut && cfg.dut.top || '—'}`, 'Select DUT');
    const hasTb = fs.existsSync(path.join(root, 'tb')) || fs.existsSync(path.join(root, 'uvm')) || fs.existsSync(path.join(root, 'cocotb'));
    push(hasTb, 'Testbench generated', 'Generate Testbench');
    const tpl = cfg.template || 'custom';
    const needsBeh = tpl === 'custom' && !(cfg.behavior && (cfg.behavior.checks || cfg.behavior.expr || cfg.behavior.outputs));
    if (needsBeh) push(false, 'Expected behaviour', 'Write Expected Behaviour');
    else push(true, `Template: ${tpl}`, null);
    const last = latestResults(root);
    if (last && last.total != null) push(last.fail === 0, `Last run ${last.pass}/${last.total}`, last.fail ? 'Open Dashboard' : null);
    else push(false, 'No regression yet', 'Run Regression');
  }
  return items;
}

async function findProjects() {
  const uris = await vscode.workspace.findFiles('**/dvflow.json', '**/{node_modules,.git,runs,.dvflow}/**', 50);
  return uris.map(u => path.dirname(u.fsPath));
}

function pickActive(projects) {
  const ed = vscode.window.activeTextEditor;
  if (ed) {
    const hit = projects.find(d => ed.document.uri.fsPath.toLowerCase().startsWith(d.toLowerCase() + path.sep));
    if (hit) return hit;
  }
  return projects[0] || null;
}

function hubHtml(nonce, state) {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const role = state.role || 'unset';
  const advanced = !!state.advanced;
  const actions = state.hasProject ? [
    { id: 'generate', label: 'Generate Testbench', icon: 'wand', primary: !state.hasTb },
    { id: 'regress', label: 'Run Regression', icon: 'run-all', primary: state.hasTb },
    { id: 'dashboard', label: 'Open Dashboard', icon: 'dashboard' },
    { id: 'doctor', label: 'Check Tools', icon: 'pulse' },
    ...(advanced || state.hasPass ? [
      { id: 'signoff', label: 'Sign-off', icon: 'verified' },
      { id: 'mutate', label: 'Mutation Test', icon: 'bug' }
    ] : []),
    { id: 'behaviour', label: 'Expected Behaviour', icon: 'edit' },
    { id: 'sim', label: 'Select Simulator', icon: 'server' }
  ] : [
    { id: 'selectDut', label: 'Select DUT', icon: 'target', primary: true },
    { id: 'demo', label: 'Create Demo', icon: 'rocket' },
    { id: 'library', label: 'Design Library', icon: 'library' },
    { id: 'doctor', label: 'Check Tools', icon: 'pulse' }
  ];

  const healthRows = (state.health || []).map(h =>
    `<li class="${h.ok ? 'ok' : 'bad'}"><span>${esc(h.label)}</span>${h.ok || !h.fix ? '' : `<button data-cmd="${esc(h.fix)}">Fix</button>`}</li>`
  ).join('');

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"/>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';"/>
<style nonce="${nonce}">
:root{--fg:var(--vscode-foreground);--muted:var(--vscode-descriptionForeground);--bd:var(--vscode-widget-border,#444);--btn:var(--vscode-button-background);--btnFg:var(--vscode-button-foreground);--sec:var(--vscode-button-secondaryBackground);--secFg:var(--vscode-button-secondaryForeground);--err:var(--vscode-errorForeground);--ok:var(--vscode-testing-iconPassed,#3fb950)}
*{box-sizing:border-box}body{margin:0;padding:10px 12px 16px;font:12px/1.45 var(--vscode-font-family);color:var(--fg)}
h1{font-size:13px;font-weight:600;margin:0 0 4px} .sub{color:var(--muted);margin:0 0 12px;font-size:11px}
.card{border:1px solid var(--bd);border-radius:6px;padding:10px;margin:0 0 10px}
.meta{font-size:11px;color:var(--muted);margin:0 0 8px} .meta b{color:var(--fg);font-weight:600}
.grid{display:grid;gap:6px} button{appearance:none;border:0;border-radius:4px;padding:7px 10px;text-align:left;cursor:pointer;font:inherit;background:var(--sec);color:var(--secFg)}
button.primary{background:var(--btn);color:var(--btnFg);font-weight:600}
button:hover{filter:brightness(1.08)}
ul.health{list-style:none;margin:0;padding:0} ul.health li{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px solid color-mix(in srgb,var(--bd) 60%,transparent);font-size:11px}
ul.health li:last-child{border-bottom:0} ul.health li.ok::before{content:"✓ ";color:var(--ok)} ul.health li.bad::before{content:"○ ";color:var(--err)}
ul.health button{padding:2px 8px;font-size:10px}
.row{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.row button{flex:1;min-width:90px;text-align:center;padding:6px}
.foot{margin-top:10px;font-size:10px;color:var(--muted)}
a{color:var(--vscode-textLink-foreground);cursor:pointer;text-decoration:none}
</style></head><body>
<h1>DV Hub</h1>
<p class="sub">${state.hasProject ? esc(state.projectName) : 'Start a verification project from RTL, the demo, or the library.'}</p>
${state.hasProject ? `<div class="card"><p class="meta"><b>${esc(state.dut)}</b> · ${esc(state.sim)}${state.last ? ` · last ${esc(state.last.pass)}/${esc(state.last.total)}` : ''}</p>
<ul class="health">${healthRows}</ul></div>` : ''}
<div class="grid">
${actions.map(a => `<button class="${a.primary ? 'primary' : ''}" data-act="${a.id}">${esc(a.label)}</button>`).join('')}
</div>
<div class="row">
<button data-act="tour">Demo Tour</button>
<button data-act="toggleAdvanced">${advanced ? 'Hide advanced' : 'Show advanced'}</button>
</div>
<p class="foot">Role: ${esc(role)} · <a data-act="wizard">Change start path</a></p>
<script nonce="${nonce}">
const vscode = acquireVsCodeApi();
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act],[data-cmd]');
  if (!b) return;
  if (b.dataset.act) vscode.postMessage({ type: 'act', id: b.dataset.act });
  if (b.dataset.cmd) vscode.postMessage({ type: 'fix', id: b.dataset.cmd });
});
</script>
</body></html>`;
}

class HubViewProvider {
  constructor(context) {
    this.context = context;
    this.view = null;
  }
  resolveWebviewView(webviewView) {
    this.view = webviewView;
    webviewView.webview.options = { enableScripts: true };
    webviewView.webview.onDidReceiveMessage(m => this.onMessage(m));
    this.refresh();
    webviewView.onDidChangeVisibility(() => { if (webviewView.visible) this.refresh(); });
  }
  async snapshot() {
    const cfgv = () => vscode.workspace.getConfiguration('tenxDebug');
    const projects = await findProjects();
    const root = pickActive(projects);
    const advanced = !!cfgv().get('ui.showAdvanced', false);
    const role = this.context.globalState.get(ROLE_KEY) || 'unset';
    if (!root) {
      return { hasProject: false, role, advanced, projectName: '', dut: '', sim: '', hasTb: false, hasPass: false, last: null, health: [] };
    }
    let cfg = null;
    try { cfg = runner.loadConfig(root); } catch (e) { cfg = null; }
    const hasTb = !!(cfg && (fs.existsSync(path.join(root, 'tb')) || fs.existsSync(path.join(root, 'uvm')) || fs.existsSync(path.join(root, 'cocotb'))));
    const last = latestResults(root);
    const hasPass = !!(last && last.total && last.fail === 0);
    return {
      hasProject: true,
      role,
      advanced,
      projectName: path.basename(root),
      root,
      dut: (cfg && cfg.dut && cfg.dut.top) || '?',
      sim: (cfg && cfg.simulator) || 'icarus',
      hasTb,
      hasPass,
      last,
      health: health(root, cfg)
    };
  }
  async refresh() {
    if (!this.view) return;
    const state = await this.snapshot();
    const nonce = [...Array(16)].map(() => Math.random().toString(36)[2]).join('');
    this.view.webview.html = hubHtml(nonce, state);
  }
  async onMessage(m) {
    if (!m) return;
    if (m.type === 'fix') {
      const map = {
        'Select DUT': 'tenxDebug.dv.selectDut',
        'Generate Testbench': 'tenxDebug.dv.generateTestbench',
        'Write Expected Behaviour': 'tenxDebug.dv.writeBehaviour',
        'Run Regression': 'tenxDebug.dv.runRegression',
        'Open Dashboard': 'tenxDebug.dv.openDashboard'
      };
      if (map[m.id]) await vscode.commands.executeCommand(map[m.id]);
      return;
    }
    if (m.type !== 'act') return;
    const map = {
      selectDut: 'tenxDebug.dv.selectDut',
      generate: 'tenxDebug.dv.generateTestbench',
      regress: 'tenxDebug.dv.runRegression',
      dashboard: 'tenxDebug.dv.openDashboard',
      doctor: 'tenxDebug.dv.doctor',
      signoff: 'tenxDebug.dv.signoff',
      mutate: 'tenxDebug.dv.mutate',
      behaviour: 'tenxDebug.dv.writeBehaviour',
      sim: 'tenxDebug.dv.selectSimulator',
      demo: 'tenxDebug.demo.create',
      library: 'tenxDebug.dv.newFromLibrary',
      tour: 'tenxDebug.demo.tour',
      wizard: 'tenxDebug.onboarding.wizard'
    };
    if (m.id === 'toggleAdvanced') {
      const cfg = vscode.workspace.getConfiguration('tenxDebug');
      const cur = !!cfg.get('ui.showAdvanced', false);
      await cfg.update('ui.showAdvanced', !cur, vscode.ConfigurationTarget.Global);
      await vscode.commands.executeCommand('setContext', 'tenxDebug.showAdvanced', !cur);
      this.refresh();
      return;
    }
    if (map[m.id]) await vscode.commands.executeCommand(map[m.id]);
    setTimeout(() => this.refresh(), 800);
  }
}

async function runWizard(context) {
  const pick = await vscode.window.showQuickPick([
    { label: 'Student / learning', description: 'Start with the demo project and guided tour', role: 'student', detail: 'Best if you are new to UVM or this extension' },
    { label: 'DV engineer — new RTL', description: 'Select DUT → generate testbenches → regress', role: 'engineer', detail: 'Open your .sv file first for the fastest path' },
    { label: 'Existing UVM / DV repo', description: 'Attach tools around an existing project', role: 'existing', detail: 'Check tools, open waveforms, coverage and hierarchy' },
    { label: 'Browse the design library', description: '106 proven designs with specs', role: 'library', detail: 'Gates through AXI — ready to run' }
  ], { title: '10xEngineers EDA — how do you want to start?', ignoreFocusOut: true, placeHolder: 'Choose a start path (you can change this later from DV Hub)' });
  if (!pick) return;
  await context.globalState.update(ROLE_KEY, pick.role);
  await context.globalState.update(WIZARD_KEY, true);
  if (pick.role === 'student') await vscode.commands.executeCommand('tenxDebug.demo.create');
  else if (pick.role === 'engineer') await vscode.commands.executeCommand('tenxDebug.dv.selectDut');
  else if (pick.role === 'library') await vscode.commands.executeCommand('tenxDebug.dv.newFromLibrary');
  else if (pick.role === 'existing') {
    await vscode.commands.executeCommand('tenxDebug.hub.open');
    await vscode.commands.executeCommand('tenxDebug.dv.doctor');
  }
}

function register(context) {
  const provider = new HubViewProvider(context);
  context.subscriptions.push(vscode.window.registerWebviewViewProvider('tenxDebug.hub', provider, { webviewOptions: { retainContextWhenHidden: true } }));

  const syncAdvanced = () => {
    const on = !!vscode.workspace.getConfiguration('tenxDebug').get('ui.showAdvanced', false);
    vscode.commands.executeCommand('setContext', 'tenxDebug.showAdvanced', on);
  };
  syncAdvanced();
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(e => {
    if (e.affectsConfiguration('tenxDebug.ui.showAdvanced')) syncAdvanced();
  }));

  context.subscriptions.push(vscode.commands.registerCommand('tenxDebug.hub.open', async () => {
    try { await vscode.commands.executeCommand('workbench.view.extension.tenxDebug'); } catch (e) { /* */ }
    try { await vscode.commands.executeCommand('tenxDebug.hub.focus'); } catch (e) { /* auto-registered by VS Code for the view */ }
    provider.refresh();
  }));
  context.subscriptions.push(vscode.commands.registerCommand('tenxDebug.onboarding.wizard', () => runWizard(context)));

  const maybeWizard = async () => {
    if (process.env.TENX_E2E_HOOK) return;
    if (context.globalState.get(WIZARD_KEY)) return;
    const skip = vscode.workspace.getConfiguration('tenxDebug').get('ui.skipOnboarding', false);
    if (skip) { await context.globalState.update(WIZARD_KEY, true); return; }
    const projects = await findProjects();
    if (projects.length) { await context.globalState.update(WIZARD_KEY, true); return; }
    const a = await vscode.window.showInformationMessage(
      'Welcome to 10xEngineers EDA. Choose a start path to keep the sidebar focused on what you need.',
      'Choose start path', 'Skip'
    );
    if (a === 'Choose start path') await runWizard(context);
    else await context.globalState.update(WIZARD_KEY, true);
  };
  setTimeout(maybeWizard, 1200);

  const refresh = () => provider.refresh();
  context.subscriptions.push(vscode.window.onDidChangeActiveTextEditor(refresh));
  const w1 = vscode.workspace.createFileSystemWatcher('**/dvflow.json');
  const w2 = vscode.workspace.createFileSystemWatcher('**/runs/*/results.json');
  context.subscriptions.push(w1, w2);
  w1.onDidChange(refresh); w1.onDidCreate(refresh); w1.onDidDelete(refresh);
  w2.onDidChange(refresh); w2.onDidCreate(refresh);

  return { refresh, provider };
}

module.exports = { register, runWizard };
