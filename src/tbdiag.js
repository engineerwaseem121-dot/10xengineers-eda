'use strict';
/* Testbench block diagram for code Yosys will not synthesize.
 * A module with initial blocks, delays, $fscanf, or an interface is drawn as
 * clock, reset, stimulus, interfaces, the DUT, and monitors. Click a block to open its source line. */
const fs = require('fs');

const KW = new Set('if for while case casex casez repeat wait assert assume cover module function task always always_ff always_comb always_latch initial forever begin end endmodule else assign return property sequence covergroup class package import generate foreach input output inout logic wire reg bit byte int integer string time real genvar parameter localparam const var signed unsigned automatic static virtual unique priority posedge negedge or and iff typedef enum struct union'.split(' '));

function stripComments(src) {
  return String(src)
    .replace(/\/\*[\s\S]*?\*\//g, s => s.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, s => ' '.repeat(s.length));
}
function lineOf(text, index) {
  let n = 1;
  const stop = Math.min(index, text.length);
  for (let i = 0; i < stop; i++) if (text[i] === '\n') n++;
  return n;
}
function skipSpace(s, i) { while (i < s.length && /\s/.test(s[i])) i++; return i; }
function readIdent(s, i) {
  const m = /^[A-Za-z_]\w*/.exec(s.slice(i));
  return m ? { id: m[0], i: i + m[0].length } : null;
}
function skipBalanced(s, i) {
  let d = 0, q = '';
  for (; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '\\') { i++; continue; } if (c === q) q = ''; continue; }
    if (c === '"') { q = c; continue; }
    if (c === '(') d++;
    else if (c === ')') { d--; if (d === 0) return i + 1; }
  }
  return s.length;
}
function readType(s, i) {
  const a = readIdent(s, i);
  if (!a) return null;
  if (s[a.i] === '.') {
    const b = readIdent(s, a.i + 1);
    if (b) return { id: a.id + '.' + b.id, base: a.id, i: b.i };
  }
  return { id: a.id, base: a.id, i: a.i };
}

/** true when Yosys prep is the wrong picture: stimulus, delays, file IO, or an interface */
function isNonSynth(src) {
  const t = stripComments(src);
  return /\binitial\b/.test(t) || /#\s*\d/.test(t) || /\$fscanf|\$fopen|\$readmem/.test(t) || /\binterface\s+[A-Za-z_]\w*/.test(t);
}

function modulesOf(text) {
  const out = [];
  const re = /\bmodule\s+([A-Za-z_]\w*)/g;
  let m;
  while ((m = re.exec(text))) {
    const end = text.indexOf('endmodule', m.index);
    const stop = end < 0 ? text.length : end + 'endmodule'.length;
    out.push({ name: m[1], start: m.index, end: stop, line: lineOf(text, m.index) });
    if (end >= 0) re.lastIndex = stop;
  }
  return out;
}

function findInstances(body) {
  const out = [];
  const re = /(?:^|[;\n])\s*([A-Za-z_]\w*)/g;
  let m;
  while ((m = re.exec(body))) {
    const typeAt = m.index + m[0].lastIndexOf(m[1]);
    if (KW.has(m[1])) continue;
    let i = skipSpace(body, typeAt + m[1].length);
    const type = readType(body, typeAt);
    if (!type || KW.has(type.base)) continue;
    i = type.i;
    i = skipSpace(body, i);
    if (body[i] === '#') {
      i = skipSpace(body, i + 1);
      if (body[i] !== '(') continue;
      i = skipBalanced(body, i);
      i = skipSpace(body, i);
    }
    const name = readIdent(body, i);
    if (!name || KW.has(name.id)) continue;
    i = skipSpace(body, name.i);
    if (body[i] === '[') {
      const end = body.indexOf(']', i);
      if (end < 0) continue;
      i = skipSpace(body, end + 1);
    }
    if (body[i] !== '(') continue;
    const close = skipBalanced(body, i);
    re.lastIndex = close;
    out.push({ type: type.id, base: type.base, name: name.id, conn: body.slice(i + 1, close - 1), index: typeAt });
  }
  return out;
}

function namedPorts(conn) {
  const ports = [];
  let i = 0;
  while (i < conn.length) {
    const m = /\.(\w+)\s*\(/.exec(conn.slice(i));
    if (!m) break;
    const open = i + m.index + m[0].length - 1;
    const end = skipBalanced(conn, open);
    ports.push({ name: m[1], expr: conn.slice(open + 1, end - 1).trim().replace(/\s+/g, ' ') });
    i = end;
  }
  return ports;
}

function lhsNames(text) {
  const names = new Set();
  const re = /(?:^|[\n;])\s*([A-Za-z_]\w*)\s*(?:<=|=)(?!=)/g;
  let m;
  while ((m = re.exec(text))) if (!KW.has(m[1])) names.add(m[1]);
  return names;
}

function blocks(body, kind) {
  const re = new RegExp('\\b' + kind + '\\b', 'g');
  const out = [];
  let m;
  while ((m = re.exec(body))) {
    const slice = body.slice(m.index, Math.min(body.length, m.index + 4000));
    const begin = slice.search(/\bbegin\b/);
    let chunk = slice.slice(0, 500);
    if (begin >= 0) {
      let depth = 0;
      const tok = /\b(begin|end)\b/g;
      tok.lastIndex = begin;
      let t, endAt = slice.length;
      while ((t = tok.exec(slice))) {
        if (t[1] === 'begin') depth++;
        else { depth--; if (depth === 0) { endAt = t.index + t[0].length; break; } }
      }
      chunk = slice.slice(0, endAt);
    }
    out.push({ index: m.index, text: chunk });
  }
  return out;
}

function roleOf(inst, ifaces) {
  if (ifaces.has(inst.base) || inst.type.includes('.') || /_if$|_vif$/i.test(inst.base) || /_if$|_vif$/i.test(inst.name)) return 'interface';
  if (/sva|checker|monitor|scoreboard/i.test(inst.base) || /u_sva|checker|monitor|scoreboard/i.test(inst.name)) return 'monitor';
  if (/^tb_/i.test(inst.base)) return 'block';
  return 'dut';
}

function buildDiagram(src) {
  const text = stripComments(src);
  const mods = modulesOf(text);
  if (!mods.length) return { error: 'No module in this file.', top: '', nonSynth: false, line: 1, nodes: [], edges: [] };
  const mod = mods.find(m => isNonSynth(text.slice(m.start, m.end))) || mods[0];
  const body = text.slice(mod.start, mod.end);
  const ifaces = new Set();
  for (const m of text.matchAll(/\binterface\s+([A-Za-z_]\w*)/g)) ifaces.add(m[1]);

  const nodes = [];
  const edges = [];
  const add = n => { n.id = n.kind + ':' + n.name; nodes.push(n); return n; };
  const at = index => lineOf(text, mod.start + index);

  const clk = /\balways(?:_ff)?\s+#\s*\(?\s*\d+/.exec(body) || /\b(?:clk|clock)\s*(?:<=|=)\s*~\s*(?:clk|clock)\b/.exec(body);
  if (clk) add({ kind: 'clock', name: 'clock', label: 'clock', detail: 'generated in the testbench', line: at(clk.index) });

  const reset = /\b(rst_n|resetn|reset_n|rst|reset)\b\s*(?:<=|=)(?!=)/.exec(body) || /\btask\s+(?:automatic\s+)?do_reset\b/.exec(body);
  if (reset) add({ kind: 'reset', name: 'reset', label: 'reset', detail: 'reset sequence', line: at(reset.index) });

  const instances = findInstances(body).map(inst => Object.assign(inst, { role: roleOf(inst, ifaces), line: at(inst.index), ports: namedPorts(inst.conn) }));
  const duts = instances.filter(i => i.role === 'dut');
  const preferred = duts.find(i => /^(u_dut|dut)$/i.test(i.name));
  if (preferred && duts.length > 1) duts.forEach(d => { if (d !== preferred) d.role = 'block'; });

  const tasks = [];
  const taskRe = /\btask\s+(?:automatic\s+)?([A-Za-z_]\w*)/g;
  let tm;
  while ((tm = taskRe.exec(body))) tasks.push({ name: tm[1], index: tm.index, text: body.slice(tm.index, tm.index + 800) });

  const initials = blocks(body, 'initial');
  const stimulusInits = [];
  let watchdog = null;
  for (const b of initials) {
    const timeout = /TIMEOUT|DVFLOW_TIMEOUT/.test(b.text) && !/\b(apply|drive)\s*\(/.test(b.text);
    if (timeout && !watchdog) watchdog = b;
    else stimulusInits.push(b);
  }
  const driveTasks = tasks.filter(t => /^(drive|apply|do_reset|stimulus)/i.test(t.name));
  const driven = new Set();
  driveTasks.forEach(t => lhsNames(t.text).forEach(n => driven.add(n)));
  stimulusInits.forEach(b => lhsNames(b.text).forEach(n => driven.add(n)));
  const fileStim = /\$fscanf|\$fopen|\$readmem/.test(body);

  if (stimulusInits.length || driveTasks.length || fileStim) {
    const srcb = stimulusInits[0] || driveTasks[0];
    const bits = [];
    if (stimulusInits.length) bits.push('initial');
    if (driveTasks.length) bits.push(driveTasks.map(t => t.name).slice(0, 3).join(', '));
    if (fileStim) bits.push('file');
    add({ kind: 'stimulus', name: 'stimulus', label: 'stimulus', detail: bits.join(' · ') || 'drivers', line: srcb ? at(srcb.index) : mod.line });
  }
  if (watchdog) add({ kind: 'watchdog', name: 'watchdog', label: 'watchdog', detail: 'timeout', line: at(watchdog.index) });

  const model = tasks.find(t => /^model_/.test(t.name));
  if (model) add({ kind: 'reference', name: 'reference', label: 'reference', detail: model.name, line: at(model.index) });

  for (const inst of instances) {
    if (inst.role === 'block') continue;
    add({
      kind: inst.role === 'dut' ? 'dut' : inst.role === 'interface' ? 'interface' : 'monitor',
      name: inst.name,
      label: inst.name,
      detail: inst.type,
      line: inst.line
    });
  }

  const checks = tasks.filter(t => /^(check|sample|monitor)|fail_check/i.test(t.name));
  if (checks.length) add({ kind: 'monitor', name: 'checker', label: 'checker', detail: checks[0].name, line: at(checks[0].index) });

  const byId = new Map(nodes.map(n => [n.id, n]));
  const link = (from, to, label) => { if (byId.has(from) && byId.has(to) && from !== to) edges.push({ from, to, label: label || '' }); };
  const dutNodes = nodes.filter(n => n.kind === 'dut');
  const dutInsts = instances.filter(i => i.role === 'dut' && dutNodes.some(n => n.name === i.name));
  for (const d of dutInsts) {
    const id = 'dut:' + d.name;
    link('clock:clock', id, 'clk');
    link('reset:reset', id, 'rst');
    const inputs = d.ports.filter(p => driven.has(p.expr.replace(/\s+/g, '')) || /^in_/.test(p.expr));
    link('stimulus:stimulus', id, inputs.map(p => p.name).slice(0, 4).join(', '));
    for (const iface of instances.filter(i => i.role === 'interface')) {
      if (d.ports.some(p => p.expr.split(/[.\s]/)[0] === iface.name)) link('interface:' + iface.name, id, iface.name);
    }
    const outs = d.ports.filter(p => !/^(clk|clock|rst|rst_n|reset|resetn)$/i.test(p.name) && !driven.has(p.expr.replace(/\s+/g, '')) && !/^in_/.test(p.expr) && !instances.some(i => i.role === 'interface' && p.expr.split(/[.\s]/)[0] === i.name));
    const outLabel = outs.map(p => p.name).slice(0, 4).join(', ');
    nodes.filter(n => n.kind === 'monitor').forEach(n => link(id, n.id, outLabel));
  }
  link('clock:clock', 'stimulus:stimulus', '');
  link('reference:reference', 'monitor:checker', '');

  const colOf = { clock: 0, reset: 0, watchdog: 0, stimulus: 0, reference: 1, interface: 1, dut: 2, monitor: 3, block: 2 };
  const rows = {};
  nodes.forEach(n => {
    const c = colOf[n.kind] == null ? 1 : colOf[n.kind];
    const row = rows[c] || 0;
    rows[c] = row + 1;
    n.x = 24 + c * 200;
    n.y = 24 + row * 78;
  });
  return { top: mod.name, nonSynth: isNonSynth(body), line: mod.line, nodes, edges };
}

function register(context, deps) {
  const vscode = require('vscode');
  const sub = d => context.subscriptions.push(d);
  let panel = null;
  let currentFile = null;
  let pending = null;

  function ensure() {
    if (panel) return panel;
    panel = vscode.window.createWebviewPanel('tenxDebug.tbdiag', 'Testbench diagram', vscode.ViewColumn.Beside, { enableScripts: true, retainContextWhenHidden: true });
    panel.onDidDispose(() => { panel = null; });
    panel.webview.html = html(panel.webview, deps);
    panel.webview.onDidReceiveMessage(m => {
      if (m.type === 'ready' && pending) { panel.webview.postMessage(pending); pending = null; }
      if (m.type === 'open' && currentFile && m.line) deps.revealLine(vscode.Uri.file(currentFile).toString(), m.line - 1);
    });
    return panel;
  }

  async function show(uri) {
    const ed = vscode.window.activeTextEditor;
    const target = uri instanceof vscode.Uri ? uri : ed && ed.document.uri;
    if (!target || target.scheme !== 'file') return;
    let text = '';
    try { text = fs.readFileSync(target.fsPath, 'utf8'); } catch (e) { vscode.window.showErrorMessage('Testbench diagram: ' + e.message); return; }
    const g = buildDiagram(text);
    if (g.error || !g.nodes.length) {
      vscode.window.showInformationMessage(g.error || 'No testbench structure in this file. A synthesizable module opens with Schematic: Synthesize with Yosys and Show.');
      return;
    }
    currentFile = target.fsPath;
    const p = ensure();
    p.title = 'Testbench: ' + g.top;
    pending = { type: 'graph', top: g.top, nonSynth: g.nonSynth, nodes: g.nodes, edges: g.edges };
    p.reveal(vscode.ViewColumn.Beside, true);
    p.webview.postMessage(pending);
  }

  sub(vscode.commands.registerCommand('tenxDebug.tbdiag.show', show));
  sub(vscode.languages.registerCodeLensProvider([{ language: 'verilog' }, { language: 'systemverilog' }], {
    provideCodeLenses(doc) {
      if (!isNonSynth(doc.getText())) return [];
      const g = buildDiagram(doc.getText());
      if (!g.nodes.length) return [];
      const line = Math.max(0, (g.line || 1) - 1);
      return [new vscode.CodeLens(new vscode.Range(line, 0, line, 0), {
        title: `▣ Testbench diagram · ${g.nodes.filter(n => n.kind === 'dut').length || 0} DUT · ${g.nodes.length} blocks`,
        command: 'tenxDebug.tbdiag.show',
        arguments: [doc.uri]
      })];
    }
  }));
}

function html(webview, deps) {
  const n = deps.nonce();
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="${deps.csp(webview, n)}">
<style>
html,body{height:100%;margin:0}body{display:flex;flex-direction:column;font-family:var(--vscode-font-family);font-size:12px;color:var(--vscode-editor-foreground);background:var(--vscode-editor-background)}
.bar{display:flex;gap:8px;align-items:center;padding:5px 8px;border-bottom:1px solid var(--vscode-panel-border)}
button{background:var(--vscode-button-secondaryBackground,#3a3d41);color:var(--vscode-button-secondaryForeground,#fff);border:0;border-radius:3px;padding:3px 8px;cursor:pointer}
#wrap{flex:1;overflow:hidden;position:relative}svg{width:100%;height:100%;cursor:grab}
.node rect{fill:var(--vscode-editorWidget-background,#252526);stroke:#64748b;stroke-width:1.2;rx:6}
.node.clock rect{stroke:#22c55e}.node.reset rect{stroke:#f87171}.node.stimulus rect{stroke:#f59e0b}
.node.interface rect{stroke:#38bdf8}.node.dut rect{stroke:#fb923c;stroke-width:2;stroke-dasharray:4 2}
.node.monitor rect{stroke:#a78bfa}.node.reference rect{stroke:#94a3b8}.node.watchdog rect{stroke:#eab308}
.node text{fill:var(--vscode-editor-foreground);font-size:12px}.node .ty{fill:var(--vscode-descriptionForeground);font-size:10px}
.node:hover rect{stroke:#facc15}
.edge{fill:none;stroke:#64748b;stroke-opacity:.8}.elabel{fill:var(--vscode-descriptionForeground);font-size:9px}
.muted{color:var(--vscode-descriptionForeground)}#info{padding:4px 8px;border-top:1px solid var(--vscode-panel-border);min-height:18px}
</style></head><body>
<div class="bar"><b id="title">Testbench</b><span class="muted" id="why"></span><span style="flex:1"></span><button id="fit">Fit</button></div>
<div id="wrap"><svg id="svg"><g id="vp"></g></svg></div><div id="info" class="muted">Double-click a block to open its source.</div>
<script nonce="${n}">
const vs=acquireVsCodeApi();const $=i=>document.getElementById(i);let G=null,tx={x:0,y:0,k:1};
const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function apply(){$('vp').setAttribute('transform','translate('+tx.x+','+tx.y+') scale('+tx.k+')');}
function fit(){if(!G||!G.nodes.length)return;const w=Math.max(...G.nodes.map(n=>n.x))+190,h=Math.max(...G.nodes.map(n=>n.y))+70;const W=$('wrap').clientWidth||600,H=$('wrap').clientHeight||400;tx.k=Math.min(1.6,Math.min(W/w,H/h));tx.x=12;tx.y=12;apply();}
function draw(){const by={};G.nodes.forEach(n=>by[n.id]=n);let h='';
G.edges.forEach(e=>{const a=by[e.from],b=by[e.to];if(!a||!b)return;const x1=a.x+160,y1=a.y+24,x2=b.x,y2=b.y+24,mx=(x1+x2)/2;const back=x2<=x1+20;
const d=back?'M'+x1+','+y1+' C'+(x1+40)+','+(y1-36)+' '+(x2-40)+','+(y2-36)+' '+x2+','+y2:'M'+x1+','+y1+' C'+mx+','+y1+' '+mx+','+y2+' '+x2+','+y2;
h+='<path class="edge" d="'+d+'"></path><text class="elabel" x="'+(mx-16)+'" y="'+((y1+y2)/2-4)+'">'+esc(e.label)+'</text>';});
G.nodes.forEach(n=>{h+='<g class="node '+esc(n.kind)+'" data-id="'+esc(n.id)+'" transform="translate('+n.x+','+n.y+')"><rect width="160" height="48"></rect><text x="8" y="20">'+esc(String(n.label).slice(0,22))+'</text><text class="ty" x="8" y="36">'+esc(String(n.detail||n.kind).slice(0,26))+'</text></g>';});
$('vp').innerHTML=h;fit();}
window.addEventListener('message',e=>{const m=e.data;if(m.type!=='graph')return;G=m;$('title').textContent='Testbench: '+m.top;$('why').textContent=m.nonSynth?'non-synthesizable — clocks, stimulus, interfaces, DUT, monitors':'structural blocks';draw();$('info').textContent=m.nodes.length+' blocks · double-click opens the source line';});
$('vp').addEventListener('dblclick',e=>{const g=e.target.closest('.node');if(!g||!G)return;const n=G.nodes.find(x=>x.id===g.dataset.id);if(n)vs.postMessage({type:'open',line:n.line});});
$('fit').onclick=fit;
let pan=null;$('svg').addEventListener('mousedown',e=>{if(e.target.closest('.node'))return;pan={x:e.clientX-tx.x,y:e.clientY-tx.y};});
window.addEventListener('mousemove',e=>{if(pan){tx.x=e.clientX-pan.x;tx.y=e.clientY-pan.y;apply();}});
window.addEventListener('mouseup',()=>pan=null);
$('svg').addEventListener('wheel',e=>{e.preventDefault();const r=$('svg').getBoundingClientRect();const mx=e.clientX-r.left,my=e.clientY-r.top;const k=e.deltaY>0?0.85:1.18;tx.x=mx-(mx-tx.x)*k;tx.y=my-(my-tx.y)*k;tx.k*=k;apply();},{passive:false});
vs.postMessage({type:'ready'});
</script></body></html>`;
}

module.exports = { register, buildDiagram, isNonSynth, stripComments };
