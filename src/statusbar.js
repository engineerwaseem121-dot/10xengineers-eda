'use strict';
/* Always-visible project chip: DUT · simulator · last run result. Click opens the DV Hub. */
const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const runner = require('./dv/runner');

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
    const fail = t.fail != null ? t.fail : Math.max(0, total - pass);
    return { id, pass, total, fail, ok: fail === 0 && total > 0 };
  } catch (e) { return { id, pass: null, total: null, fail: null, ok: null }; }
}

async function findProjects() {
  const uris = await vscode.workspace.findFiles('**/dvflow.json', '**/{node_modules,.git,runs,.dvflow}/**', 50);
  return uris.map(u => path.dirname(u.fsPath));
}

function pickActive(projects) {
  const ed = vscode.window.activeTextEditor;
  if (ed) {
    const hit = projects.find(d => ed.document.uri.fsPath.toLowerCase().startsWith(d.toLowerCase() + path.sep)
      || ed.document.uri.fsPath.toLowerCase() === d.toLowerCase());
    if (hit) return hit;
  }
  return projects[0] || null;
}

function register(context) {
  const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  item.command = 'tenxDebug.hub.open';
  item.name = '10xEngineers EDA';
  context.subscriptions.push(item);

  let timer = null;
  const enabled = () => vscode.workspace.getConfiguration('tenxDebug').get('ui.statusBar', true);
  const refresh = async () => {
    try {
      if (!enabled()) { item.hide(); return; }
      const projects = await findProjects();
      if (!projects.length) {
        item.text = '$(circuit-board) 10xEDA';
        item.tooltip = 'No DV project in this folder. Click to open the DV Hub.';
        item.backgroundColor = undefined;
        item.show();
        return;
      }
      const root = pickActive(projects);
      let cfg;
      try { cfg = runner.loadConfig(root); } catch (e) {
        item.text = '$(warning) 10xEDA: bad dvflow.json';
        item.tooltip = e.message;
        item.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
        item.show();
        return;
      }
      const dut = (cfg.dut && cfg.dut.top) || '?';
      const sim = cfg.simulator || 'icarus';
      const last = latestResults(root);
      let text = `$(circuit-board) ${dut} · ${sim}`;
      let tip = `${path.basename(root)}\nDUT: ${dut}\nSimulator: ${sim}\nTemplate: ${cfg.template || '—'}`;
      item.backgroundColor = undefined;
      if (last && last.total != null) {
        text += ` · ${last.pass}/${last.total}`;
        tip += `\nLast run: ${last.id} — ${last.pass}/${last.total} passed`;
        if (!last.ok) item.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
      } else {
        tip += '\nNo runs yet — open the Hub to generate and regress.';
      }
      tip += '\n\nClick to open DV Hub';
      item.text = text;
      item.tooltip = tip;
      item.show();
    } catch (e) {
      item.text = '$(circuit-board) 10xEDA';
      item.tooltip = '10xEngineers EDA';
      item.show();
    }
  };

  const schedule = () => { clearTimeout(timer); timer = setTimeout(refresh, 400); };
  context.subscriptions.push({ dispose: () => clearTimeout(timer) });
  context.subscriptions.push(vscode.window.onDidChangeActiveTextEditor(schedule));
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(e => {
    if (e.affectsConfiguration('tenxDebug.ui.statusBar')) schedule();
  }));
  context.subscriptions.push(vscode.workspace.onDidSaveTextDocument(d => {
    if (/dvflow\.json$|results\.json$/i.test(d.fileName)) schedule();
  }));
  const watcher = vscode.workspace.createFileSystemWatcher('**/dvflow.json');
  context.subscriptions.push(watcher);
  watcher.onDidCreate(schedule); watcher.onDidChange(schedule); watcher.onDidDelete(schedule);
  const runWatcher = vscode.workspace.createFileSystemWatcher('**/runs/*/results.json');
  context.subscriptions.push(runWatcher);
  runWatcher.onDidCreate(schedule); runWatcher.onDidChange(schedule);

  refresh();
  return { refresh };
}

module.exports = { register };
