// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Global Conversations tab: one editor tab per window that lists every conversation on this machine that a window
 * shows or Agent Tower's background process runs, what state each is in and what it is doing now
 * (src/global-conversations.js), by project or by supervisor. Opening it again brings the tab that is there to the
 * front. The page (src/page/global-conversations-page.js) draws it; this side sends it the model while the tab is
 * visible, when the dependency graph or the session list changed, and every REFRESH_MS for what the other windows
 * report, only when the model changed.
 *
 * The page asks for: 'ready'; 'view' { view }, the view the user switched to, kept in the extension's global state
 * (VIEW_KEY); 'open', 'openMap' and 'openGraph' { sourceId, sessionId, title }, which open the conversation (in its
 * window), open it in its agent map view, and open the dependency graph on it.
 */
const crypto = require('crypto');
const { pageUri } = require('./page-mark');
const sources = require('./sources');
const { logoUri } = require('./session-list-view');
const model = require('./global-conversations');
const conversationsText = require('./conversations-text');

const VIEW_TYPE = 'agentTower.globalConversations';
const PAGE_FILES = ['global-conversations-page.js', 'global-conversations-page.css'];
const PALETTE = ['chat', 'media', 'palette.css'];
const VIEW_KEY = 'agentTower.globalConversations.view';
const VIEWS = ['project', 'supervisor'];
const REFRESH_MS = 2000;
/* The icon each state draws, of the agent's row icons (src/sources.js ROW_ICON_STATES), a supervisor's with its crown. */
const ICON_OF = { prompt: 'waiting', needs: 'waiting', working: 'working', unread: 'stopped', idle: 'stopped', stopped: 'closed' };

const WORDS = Object.freeze({
  en: Object.freeze({
    tabTitle: 'Global Conversations', title: 'Global Conversations',
    windows: (n) => `${n} ${n === 1 ? 'window' : 'windows'}`, conversations: (n) => `${n} ${n === 1 ? 'conversation' : 'conversations'}`,
    needs: (n) => `${n} need${n === 1 ? 's' : ''} you`,
    all: 'All', needsYou: 'Needs you', working: 'Working', hideIdle: 'Hide idle', byProject: 'By project', bySupervisor: 'By supervisor',
    notRunning: 'not running', here: 'this window', noWindow: 'no window', folderUnknown: 'Folder not known', window: (n) => `window ${n}`,
    approve: 'Approve: ', asks: 'Asks: ', noStatus: 'No status written', doing: 'doing: ', stale: (n) => `written ${n} ago, ran since`,
    waits: { permission: 'Waiting for your approval', question: 'Has a question for you', plan: 'Has a plan for you to review',
      choice: 'Waiting for you to choose', heldMessage: 'Has a message from another conversation for you to review', '': 'Waiting for you' },
    agentMap: 'Agent map', dependencies: 'Dependencies', supervisorOf: (t) => `Supervisor: ${t}`, leads: (n) => `Supervisor · Leads ${n}`,
    noLead: 'No lead supervisor', count: (n) => `${n} ${n === 1 ? 'conversation' : 'conversations'}`, empty: 'No conversation is open or running on this machine.',
    nothingShown: 'No conversation is in this filter.', openTip: 'Double-click or press Enter to open it in its window',
    supervisorTip: 'Open the supervisor\'s conversation', projectTip: 'Show its project in the By project view',
    mapTip: 'Open the conversation in its agent map view', graphTip: 'Open the dependency graph on this conversation',
    viewTip: 'Group by the conversations\' folders, or by their supervisors', notOpenTip: 'Not open in any window',
    collapse: 'Collapse', expand: 'Expand',
    ages: { s: 's', m: 'min', h: 'h', d: 'd' },
  }),
  zh: Object.freeze({
    tabTitle: '\u6240\u6709\u5bf9\u8bdd', title: '\u6240\u6709\u5bf9\u8bdd',
    windows: (n) => `\u672c\u673a ${n} \u4e2a\u7a97\u53e3`, conversations: (n) => `${n} \u4e2a\u5bf9\u8bdd`, needs: (n) => `${n} \u4e2a\u5728\u7b49\u4f60`,
    all: '\u5168\u90e8', needsYou: '\u5728\u7b49\u4f60', working: '\u5728\u5e72\u6d3b', hideIdle: '\u9690\u85cf\u7a7a\u95f2',
    byProject: '\u6309\u5de5\u7a0b', bySupervisor: '\u6309\u4e3b\u7ba1',
    notRunning: '\u6ca1\u5728\u8dd1', here: '\u672c\u7a97\u53e3', noWindow: '\u6ca1\u5f00\u7a97\u53e3', folderUnknown: '\u4e0d\u77e5\u9053\u5728\u54ea\u4e2a\u6587\u4ef6\u5939',
    window: (n) => `\u7a97\u53e3 ${n}`,
    approve: '\u7b49\u4f60\u6279\u51c6\uff1a', asks: '\u95ee\uff1a', noStatus: '\u6ca1\u5199\u73b0\u72b6', doing: '\u5728\u505a\uff1a',
    stale: (n) => `\u5199\u4e8e ${n} \u524d\uff0c\u4e4b\u540e\u53c8\u8dd1\u8fc7`,
    waits: { permission: '\u5728\u7b49\u4f60\u6279\u51c6', question: '\u6709\u95ee\u9898\u8981\u4f60\u7b54', plan: '\u6709\u8ba1\u5212\u8981\u4f60\u770b',
      choice: '\u5728\u7b49\u4f60\u9009', heldMessage: '\u6709\u522b\u7684\u5bf9\u8bdd\u53d1\u6765\u7684\u6d88\u606f\u8981\u4f60\u770b', '': '\u5728\u7b49\u4f60' },
    agentMap: 'Agent map', dependencies: '\u4f9d\u8d56\u56fe', supervisorOf: (t) => `\u4e3b\u7ba1\uff1a${t}`,
    leads: (n) => `\u4e3b\u7ba1 \u00b7 \u9886 ${n} \u4e2a\u5bf9\u8bdd`, noLead: '\u65e0\u4eba\u76d1\u7763', count: (n) => `${n} \u4e2a\u5bf9\u8bdd`,
    empty: '\u672c\u673a\u6ca1\u6709\u6253\u5f00\u6216\u5728\u8dd1\u7684\u5bf9\u8bdd\u3002', nothingShown: '\u8fd9\u4e2a\u7b5b\u9009\u4e0b\u6ca1\u6709\u5bf9\u8bdd\u3002',
    openTip: '\u53cc\u51fb\u6216\u6309 Enter\uff0c\u5728\u5b83\u7684\u7a97\u53e3\u91cc\u6253\u5f00', supervisorTip: '\u6253\u5f00\u4e3b\u7ba1\u7684\u5bf9\u8bdd',
    projectTip: '\u5728\u6309\u5de5\u7a0b\u89c6\u56fe\u91cc\u770b\u5b83\u7684\u5de5\u7a0b', mapTip: '\u5728 agent map \u89c6\u56fe\u91cc\u6253\u5f00\u8fd9\u4e2a\u5bf9\u8bdd',
    graphTip: '\u6253\u5f00\u4f9d\u8d56\u56fe\uff0c\u628a\u8fd9\u4e2a\u5bf9\u8bdd\u653e\u5728\u6b63\u4e2d', viewTip: '\u6309\u5bf9\u8bdd\u7684\u5de5\u4f5c\u6587\u4ef6\u5939\u5206\u7ec4\uff0c\u6216\u6309\u4e3b\u7ba1\u5206\u7ec4',
    notOpenTip: '\u6ca1\u6709\u5728\u4efb\u4f55\u7a97\u53e3\u91cc\u6253\u5f00', collapse: '\u6298\u53e0', expand: '\u5c55\u5f00', ages: { s: '\u79d2', m: '\u5206\u949f', h: '\u5c0f\u65f6', d: '\u5929' },
  }),
  'zh-tw': Object.freeze({
    tabTitle: '\u6240\u6709\u5c0d\u8a71', title: '\u6240\u6709\u5c0d\u8a71',
    windows: (n) => `\u672c\u6a5f ${n} \u500b\u8996\u7a97`, conversations: (n) => `${n} \u500b\u5c0d\u8a71`, needs: (n) => `${n} \u500b\u5728\u7b49\u4f60`,
    all: '\u5168\u90e8', needsYou: '\u5728\u7b49\u4f60', working: '\u5728\u5de5\u4f5c', hideIdle: '\u96b1\u85cf\u9592\u7f6e',
    byProject: '\u6309\u5c08\u6848', bySupervisor: '\u6309\u4e3b\u7ba1',
    notRunning: '\u6c92\u5728\u57f7\u884c', here: '\u672c\u8996\u7a97', noWindow: '\u6c92\u958b\u8996\u7a97', folderUnknown: '\u4e0d\u77e5\u9053\u5728\u54ea\u500b\u8cc7\u6599\u593e',
    window: (n) => `\u8996\u7a97 ${n}`,
    approve: '\u7b49\u4f60\u6838\u51c6\uff1a', asks: '\u554f\uff1a', noStatus: '\u6c92\u5beb\u73fe\u6cc1', doing: '\u5728\u505a\uff1a',
    stale: (n) => `\u5beb\u65bc ${n} \u524d\uff0c\u4e4b\u5f8c\u53c8\u57f7\u884c\u904e`,
    waits: { permission: '\u5728\u7b49\u4f60\u6838\u51c6', question: '\u6709\u554f\u984c\u8981\u4f60\u7b54', plan: '\u6709\u8a08\u756b\u8981\u4f60\u770b',
      choice: '\u5728\u7b49\u4f60\u9078', heldMessage: '\u6709\u5225\u7684\u5c0d\u8a71\u50b3\u4f86\u7684\u8a0a\u606f\u8981\u4f60\u770b', '': '\u5728\u7b49\u4f60' },
    agentMap: 'Agent map', dependencies: '\u4f9d\u8cf4\u5716', supervisorOf: (t) => `\u4e3b\u7ba1\uff1a${t}`,
    leads: (n) => `\u4e3b\u7ba1 \u00b7 \u9818 ${n} \u500b\u5c0d\u8a71`, noLead: '\u7121\u4eba\u76e3\u7763', count: (n) => `${n} \u500b\u5c0d\u8a71`,
    empty: '\u672c\u6a5f\u6c92\u6709\u6253\u958b\u6216\u5728\u57f7\u884c\u7684\u5c0d\u8a71\u3002', nothingShown: '\u9019\u500b\u7be9\u9078\u4e0b\u6c92\u6709\u5c0d\u8a71\u3002',
    openTip: '\u6309\u5169\u4e0b\u6216\u6309 Enter\uff0c\u5728\u5b83\u7684\u8996\u7a97\u88e1\u6253\u958b', supervisorTip: '\u6253\u958b\u4e3b\u7ba1\u7684\u5c0d\u8a71',
    projectTip: '\u5728\u6309\u5c08\u6848\u6aa2\u8996\u88e1\u770b\u5b83\u7684\u5c08\u6848', mapTip: '\u5728 agent map \u6aa2\u8996\u88e1\u6253\u958b\u9019\u500b\u5c0d\u8a71',
    graphTip: '\u6253\u958b\u4f9d\u8cf4\u5716\uff0c\u628a\u9019\u500b\u5c0d\u8a71\u653e\u5728\u6b63\u4e2d', viewTip: '\u6309\u5c0d\u8a71\u7684\u5de5\u4f5c\u8cc7\u6599\u593e\u5206\u7d44\uff0c\u6216\u6309\u4e3b\u7ba1\u5206\u7d44',
    notOpenTip: '\u6c92\u6709\u5728\u4efb\u4f55\u8996\u7a97\u88e1\u6253\u958b', collapse: '\u647a\u758a', expand: '\u5c55\u958b', ages: { s: '\u79d2', m: '\u5206\u9418', h: '\u5c0f\u6642', d: '\u5929' },
  }),
});

/* The page's words for the editor's language: Chinese for a Chinese editor, Traditional for one the Conversations view
   gives Traditional (src/conversations-text.js language()), else English, with that view's names of the states. A
   function becomes its template, `{n}` for its count or title, and, where one reads otherwise, its template for one
   under the key and One. */
function wordsFor(language) {
  const zh = /^zh/i.test(String(language || ''));
  const tw = conversationsText.language(language) === 'zh-tw';
  const w = tw ? WORDS['zh-tw'] : zh ? WORDS.zh : WORDS.en;
  const out = {};
  for (const [k, v] of Object.entries(w)) {
    if (typeof v !== 'function') { out[k] = v; continue; }
    out[k] = v('{n}');
    const one = v(1).replace(/(?<!\d)1(?!\d)/, '{n}');
    if (one !== out[k]) out[`${k}One`] = one;
  }
  const states = conversationsText.textFor(tw ? 'zh-tw' : zh ? 'zh-cn' : 'en').state;
  out.states = { prompt: states.prompt, needs: states.needs, working: states.working, unread: states.unread, idle: states.idle, stopped: w.notRunning };
  return out;
}

/* The view the user chose last, or the first. */
const viewOf = (memento) => { try { const v = memento && memento.get(VIEW_KEY); return VIEWS.includes(v) ? v : VIEWS[0]; } catch (_) { return VIEWS[0]; } };

/*
 * `host` is { vscode, extensionUri, registry, graph (src/dep-graph-host.js), attention (src/attention.js createAttention),
 * rows() (the session list's rows), elsewhere() (src/session-windows.js elsewhere()), open(target), openGraph(target),
 * say, memento? (the extension's global state) }.
 */
function createGlobalConversationsView(host) {
  const { vscode, graph, say } = host;
  let panel = null;
  let sent = '';
  let ready = false;
  let subs = [];
  let timer = 0;
  const icons = () => {
    const out = {};
    let list = [];
    try { list = host.registry.list(); } catch (_) { list = []; }
    for (const e of list) {
      let set = null;
      try { set = sources.rowIconsOf(e.source); } catch (_) { set = null; }
      if (!set) continue;
      const one = (state) => (set[state] ? { light: logoUri(set[state].light), dark: logoUri(set[state].dark) } : null);
      out[e.id] = {};
      for (const [s, icon] of Object.entries(ICON_OF)) {
        out[e.id][s] = one(icon);
        const steward = `steward${icon.charAt(0).toUpperCase()}${icon.slice(1)}`;
        out[e.id][`steward:${s}`] = one(steward) || out[e.id][s];
      }
    }
    return out;
  };
  const current = () => {
    const a = host.attention;
    const g = graph.graph();
    let rows = [], elsewhere = new Map();
    try { rows = host.rows() || []; } catch (_) { rows = []; }
    try { elsewhere = host.elsewhere() || new Map(); } catch (_) { elsewhere = new Map(); }
    const folders = (vscode.workspace.workspaceFolders || []).filter((f) => f.uri && f.uri.scheme === 'file').map((f) => f.uri.fsPath);
    return model.build({ items: a ? a.all() : [], windows: a && typeof a.windows === 'function' ? a.windows() : new Map(), ownWindow: a && typeof a.ownWindow === 'function' ? a.ownWindow() : '',
      rows, elsewhere, graph: g, here: { name: vscode.workspace.name || '', folders }, at: Date.now() });
  };
  const post = (force) => {
    if (!panel || !panel.visible || !ready) return;
    let m;
    try { m = current(); } catch (e) { say(`global conversations: ${(e && e.message) || e}`); return; }
    const body = JSON.stringify([m.convs, m.projects, m.supervisors, m.noLead, m.windows]);
    if (!force && body === sent) return;
    sent = body;
    Promise.resolve(panel.webview.postMessage({ type: 'model', model: m, icons: icons(), view: viewOf(host.memento) })).catch(() => {});
  };
  const tick = () => {
    if (timer) clearInterval(timer);
    timer = panel && panel.visible ? setInterval(() => post(false), REFRESH_MS) : 0;
  };
  function html(webview) {
    const dir = vscode.Uri.joinPath(host.extensionUri, 'src', 'page');
    const [js, css] = PAGE_FILES.map((f) => String(pageUri(webview, vscode.Uri.joinPath(dir, f))));
    const palette = String(pageUri(webview, vscode.Uri.joinPath(host.extensionUri, ...PALETTE)));
    /* The tip the page draws for anything with a title, as the dependency graph's tab does (chat/media/claude-page-tip.js),
       since the browser does not show a webview's title in every VS Code. */
    const media = (f) => String(pageUri(webview, vscode.Uri.joinPath(host.extensionUri, 'chat', 'media', f)));
    const nonce = crypto.randomBytes(16).toString('hex');
    const words = JSON.stringify(wordsFor(vscode.env.language)).replace(/</g, '\\u003c');
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}'; img-src ${webview.cspSource} data:;">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="${palette}">
<link rel="stylesheet" href="${media('claude-page-tip.css')}">
<link rel="stylesheet" href="${css}">
</head>
<body data-look="panel">
<header id="bar"><h1 id="heading"></h1><span id="counts"></span><span class="spacer"></span><span id="views" role="radiogroup"></span><span id="filters" role="radiogroup"></span></header>
<main id="list" tabindex="0" role="listbox"></main>
<script nonce="${nonce}" id="words" type="application/json">${words}</script>
<script nonce="${nonce}" src="${media('claude-page-tip.js')}"></script>
<script nonce="${nonce}" src="${js}"></script>
</body>
</html>`;
  }
  function show() {
    if (panel) { panel.reveal(panel.viewColumn, false); post(true); return panel; }
    ready = false;
    const dir = vscode.Uri.joinPath(host.extensionUri, 'src', 'page');
    panel = vscode.window.createWebviewPanel(VIEW_TYPE, wordsFor(vscode.env.language).tabTitle,
      { viewColumn: vscode.ViewColumn ? vscode.ViewColumn.Active : 1, preserveFocus: false },
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [dir, vscode.Uri.joinPath(host.extensionUri, ...PALETTE.slice(0, -1))] });
    try { panel.iconPath = new vscode.ThemeIcon('list-flat'); } catch (_) { /* an older editor draws no icon */ }
    sent = '';
    panel.webview.html = html(panel.webview);
    panel.webview.onDidReceiveMessage((msg) => {
      if (!msg || typeof msg !== 'object') return;
      const target = { sourceId: String(msg.sourceId || '').slice(0, 80), sessionId: String(msg.sessionId || '').slice(0, 200), title: String(msg.title || '').slice(0, 200) };
      const fail = (e) => say(`global conversations: ${(e && e.message) || e}`);
      if (msg.type === 'ready') { ready = true; post(true); return; }
      if (msg.type === 'view' && VIEWS.includes(msg.view)) {
        if (host.memento && typeof host.memento.update === 'function') Promise.resolve(host.memento.update(VIEW_KEY, msg.view)).catch(fail);
        return;
      }
      if (!target.sessionId) return;
      if (msg.type === 'open') Promise.resolve(host.open(target)).catch(fail);
      else if (msg.type === 'openMap') { try { graph.wantMap(target.sourceId, target.sessionId); } catch (e) { fail(e); } Promise.resolve(host.open(target)).catch(fail); }
      else if (msg.type === 'openGraph') Promise.resolve(host.openGraph(target)).catch(fail);
    });
    panel.onDidChangeViewState(() => { tick(); if (panel && panel.visible) post(false); });
    panel.onDidDispose(() => { panel = null; sent = ''; ready = false; tick(); for (const s of subs) { try { s.dispose(); } catch (_) { /* gone */ } } subs = []; });
    subs = [graph.onDidChange(() => post(false))];
    if (typeof host.onRowsChange === 'function') { try { subs.push(host.onRowsChange(() => post(false))); } catch (_) { /* polled instead */ } }
    tick();
    return panel;
  }
  return {
    show,
    isOpen: () => !!panel,
    model: current,
    dispose() { if (timer) clearInterval(timer); timer = 0; for (const s of subs) { try { s.dispose(); } catch (_) { /* gone */ } } subs = []; if (panel) { try { panel.dispose(); } catch (_) { /* closed */ } } panel = null; },
  };
}

module.exports = { createGlobalConversationsView, wordsFor, viewOf, VIEW_TYPE, VIEW_KEY, VIEWS, PAGE_FILES, ICON_OF, REFRESH_MS };
