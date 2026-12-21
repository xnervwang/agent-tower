// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The dependency graph tab: one editor tab per window that draws who waits on whom around the conversations this
 * window shows (src/dep-graph.js viewOf). Opening it again brings the tab that is there to the front. The page
 * (src/page/dep-graph-page.js) lays the graph out and draws it with the chat pages' cards and lines
 * (chat/media/graph-cards.js); this side sends it the model when the graph changes,
 * only while the tab is visible, and the latest one when it comes back into view.
 *
 * The page asks for: 'ready'; 'options' { all, manage } (show the folded conversations, draw supervisors' edges);
 * 'open' { sourceId, sessionId, title }; 'openMap' { sourceId, sessionId, title }, which opens the conversation in its
 * agent map view (src/dep-graph-host.js wantMap).
 */
const crypto = require('crypto');
const { pageUri } = require('./page-mark');

const VIEW_TYPE = 'agentTower.dependencyGraph';
const PAGE_FILES = ['dep-graph-page.js', 'dep-graph-page.css'];
const PALETTE = ['chat', 'media', 'palette.css'];

const WORDS = Object.freeze({
  en: Object.freeze({
    tabTitle: 'Conversation dependencies', title: 'Who waits on whom', updated: 'Updated', showAll: 'Show all', onlyNear: 'Only connected',
    supervisors: 'Supervisor links', fit: 'Fit', waitsYou: 'waits on you', unknown: '?', others: (n, y) => `${n} more${y ? ` · ${y} wait on you` : ''}`,
    here: 'this window', window: 'window', background: 'Tower background', none: 'not open', open: 'Open conversation', openMap: 'Show agent map',
    last: 'Latest', waitingFor: 'Waiting on', subagents: 'Sub-agents', unknownCount: 'not known', nothing: 'nothing', you: 'you',
    unnamed: 'a conversation not named', rowsWait: 'rows wait', empty: 'No conversation in this window has rows under way.',
    legend: ['Solid box: open in this window', 'Grey box: another window', 'Dashed: Agent Tower background', 'Dotted: not open',
      'Yellow: waits on you', 'Red line: two conversations wait on each other', '?: waits on a conversation it does not name', 'Thin dashed: supervisor → managed'],
    more: (n) => `${n} more connected, folded`, doing: 'Doing', waits: 'waits', supervisor: 'supervisor', close: 'Close',
    doingN: (n) => `${n} doing`, windowNamed: (n) => `window ${n}`, backgroundShort: 'background',
    legendItems: { here: 'this window', window: 'another window', background: 'Tower background', none: 'not open', you: 'waits on you',
      wait: 'waits on', mutual: 'wait on each other', manage: 'leads', observe: 'observes', unknown: '?: waits on an unnamed conversation' },
  }),
  zh: Object.freeze({
    tabTitle: '对话依赖图', title: '谁在等谁', updated: '更新于', showAll: '显示全部', onlyNear: '只看相连',
    supervisors: '主管关系', fit: '适应窗口', waitsYou: '等你', unknown: '?', others: (n, y) => `其他 ${n} 个${y ? ` · ${y} 行等你` : ''}`,
    here: '本窗口', window: '窗口', background: 'Tower 后台', none: '未打开', open: '打开对话', openMap: '看 agent map',
    last: '最近一句', waitingFor: '在等', subagents: '子 agent', unknownCount: '不知道', nothing: '没有', you: '你',
    unnamed: '没写是哪个对话', rowsWait: '行在等', empty: '本窗口没有正在做或在等的对话。',
    legend: ['实线框：本窗口', '灰框：别的窗口', '虚线框：Tower 后台', '点线框：未打开', '黄色：在等你', '红线：两个对话互相等', '?：在等别的对话、没写是哪个', '细虚线：主管 → 被管'],
    more: (n) => `另有 ${n} 个相连的已收起`, doing: '在做', waits: '在等', supervisor: '主管', close: '关闭',
    doingN: (n) => `在做 ${n}`, windowNamed: (n) => `窗口 ${n}`, backgroundShort: '后台',
    legendItems: { here: '本窗口', window: '别的窗口', background: 'Tower 后台', none: '未打开', you: '等你', wait: '在等', mutual: '互相等',
      manage: '主管', observe: '旁观', unknown: '?：在等没写名字的对话' },
  }),
});

/* The page's words for the editor's language: Chinese for a Chinese editor, else English. Functions become their
   results for the counts the page needs, so the page gets plain strings and templates. */
function wordsFor(language) {
  const w = /^zh/i.test(String(language || '')) ? WORDS.zh : WORDS.en;
  const out = {};
  for (const [k, v] of Object.entries(w)) out[k] = typeof v === 'function' ? v('{n}', '{y}') : v;
  out.others = w.others('{n}', '{y}');
  out.othersNoYou = w.others('{n}', 0);
  out.more = w.more('{n}');
  out.doingN = w.doingN('{n}');
  out.windowNamed = w.windowNamed('{n}');
  return out;
}

/*
 * `host` is { vscode, extensionUri, graph (src/dep-graph-host.js), open(target), say }.
 */
function createDepGraphView(host) {
  const { vscode, graph, say } = host;
  let panel = null;
  let opts = { all: false, manage: true };
  let sent = '';
  let sub = null;
  const post = (force) => {
    if (!panel || !panel.visible) return;
    let model;
    try { model = graph.view(opts); } catch (e) { say(`dependency graph: ${(e && e.message) || e}`); return; }
    const body = JSON.stringify(model);
    if (!force && body === sent) return;
    sent = body;
    Promise.resolve(panel.webview.postMessage({ type: 'graph', model, at: (graph.graph().at || Date.now()), opts })).catch(() => {});
  };
  function html(webview) {
    const dir = vscode.Uri.joinPath(host.extensionUri, 'src', 'page');
    const [js, css] = PAGE_FILES.map((f) => String(pageUri(webview, vscode.Uri.joinPath(dir, f))));
    const palette = String(pageUri(webview, vscode.Uri.joinPath(host.extensionUri, ...PALETTE)));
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
<link rel="stylesheet" href="${media('graph-cards.css')}">
<link rel="stylesheet" href="${css}">
</head>
<body>
<header id="bar"><span id="heading"></span><span class="spacer"></span><label class="check"><input id="all" type="checkbox"><span id="allWords"></span></label><label class="check"><input id="manage" type="checkbox" checked><span id="manageWords"></span></label><button id="fit" type="button"></button><span id="updated"></span></header>
<main id="stage"><svg id="graph" xmlns="http://www.w3.org/2000/svg"></svg><div id="pop" role="dialog" hidden></div><div id="empty" hidden></div></main>
<footer id="legend"></footer>
<script nonce="${nonce}" id="words" type="application/json">${words}</script>
<script nonce="${nonce}" src="${media('graph-cards.js')}"></script>
<script nonce="${nonce}" src="${js}"></script>
</body>
</html>`;
  }
  function show() {
    if (panel) { panel.reveal(panel.viewColumn, false); post(true); return panel; }
    const dir = vscode.Uri.joinPath(host.extensionUri, 'src', 'page');
    panel = vscode.window.createWebviewPanel(VIEW_TYPE, wordsFor(vscode.env.language).tabTitle,
      { viewColumn: vscode.ViewColumn ? vscode.ViewColumn.Active : 1, preserveFocus: false },
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [dir, vscode.Uri.joinPath(host.extensionUri, ...PALETTE.slice(0, -1))] });
    try { panel.iconPath = new vscode.ThemeIcon('type-hierarchy'); } catch (_) { /* an older editor draws no icon */ }
    sent = '';
    panel.webview.html = html(panel.webview);
    panel.webview.onDidReceiveMessage((msg) => {
      if (!msg || typeof msg !== 'object') return;
      const target = { sourceId: String(msg.sourceId || ''), sessionId: String(msg.sessionId || ''), title: String(msg.title || '') };
      if (msg.type === 'ready') { post(true); return; }
      if (msg.type === 'options') { opts = { all: msg.all === true, manage: msg.manage !== false }; post(true); return; }
      if (msg.type === 'open' && target.sessionId) { Promise.resolve(host.open(target)).catch((e) => say(`dependency graph: ${(e && e.message) || e}`)); return; }
      if (msg.type === 'openMap' && target.sessionId) {
        graph.wantMap(target.sourceId, target.sessionId);
        Promise.resolve(host.open(target)).catch((e) => say(`dependency graph: ${(e && e.message) || e}`));
      }
    });
    panel.onDidChangeViewState(() => { if (panel && panel.visible) post(false); });
    panel.onDidDispose(() => { panel = null; sent = ''; });
    if (!sub) sub = graph.onDidChange(() => post(false));
    return panel;
  }
  return {
    show,
    isOpen: () => !!panel,
    dispose() { if (sub) { sub.dispose(); sub = null; } if (panel) { try { panel.dispose(); } catch (_) { /* closed */ } } panel = null; },
  };
}

module.exports = { createDepGraphView, wordsFor, VIEW_TYPE, PAGE_FILES };
