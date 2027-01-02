// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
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
 * agent map view (src/dep-graph-host.js wantMap); 'pin' { key, x, y }, a card the user dragged and dropped there;
 * 'resetPositions', which forgets every dragged card.
 *
 * show(target) with { sourceId, sessionId } (a chat page's agent map view, chat/src/ui/chat-panel.js
 * 'openDependencyGraph') opens the tab on that conversation: the next model sent once the page is ready carries
 * `focus`, the conversation's key, and the page selects its card and puts it in the middle of the view. One the graph
 * folds into "N more" is drawn with Show all on, so that its card is there; one the graph does not draw, and any other
 * target (an editor title bar's button hands its command the editor's file), carries none.
 *
 * Where the user dropped a card is kept per workspace (`memento`, the extension's workspace state), keyed by the
 * conversation's key, so it survives closing the tab and reloading the window; another window on another folder keeps
 * its own. A kept place whose conversation is gone from both the graph and the session list is dropped.
 */
const crypto = require('crypto');
const { pageUri } = require('./page-mark');
const keys = require('./supervisors/keys');
const { sourceOf } = require('./dep-graph-host');
const overlapText = require('./supervisors/overlap-text');

const VIEW_TYPE = 'agentTower.dependencyGraph';
const PAGE_FILES = ['dep-graph-page.js', 'dep-graph-page.css'];
const PALETTE = ['chat', 'media', 'palette.css'];
const POSITIONS = 'agentTower.dependencyGraph.positions';
/* No more places kept than this: the oldest dropped go first. */
const MAX_POSITIONS = 500;
const COORD = 1e6;

const WORDS = Object.freeze({
  en: Object.freeze({
    tabTitle: 'Conversation dependencies', title: 'Who waits on whom', updated: 'Updated', showAll: 'Show all', onlyNear: 'Only connected',
    supervisors: 'Supervisor links', fit: 'Fit', resetLayout: 'Reset layout', waitsYou: 'waits on you', unknown: '?', others: (n, y) => `${n} more${y ? ` · ${y} ${y === 1 ? 'waits' : 'wait'} on you` : ''}`,
    here: 'this window', window: 'window', background: 'Tower background', none: 'not open', open: 'Open conversation', openMap: 'Show agent map',
    last: 'Latest', waitingFor: 'Waiting on', subagents: 'Subagents', unknownCount: 'not known', nothing: 'nothing', you: 'you',
    unnamed: 'a conversation not named', rowsWait: 'rows wait', empty: 'No conversation in this window has rows under way.',
    legend: ['Solid box: open in this window', 'Grey box: another window', 'Dashed: Agent Tower background', 'Dotted: not open',
      'Yellow: waits on you', 'Red line: two conversations wait on each other', '?: waits on a conversation it does not name', 'Thin dashed: supervisor → managed'],
    more: (n) => `${n} more connected, folded`, doing: 'Doing', waits: 'waits', supervisor: 'supervisor', close: 'Close',
    doingN: (n) => `${n} doing`, windowNamed: (n) => `window ${n}`, backgroundShort: 'background',
    legendItems: { here: 'this window', window: 'another window', background: 'Tower background', none: 'not open', you: 'waits on you',
      wait: 'waits on', mutual: 'wait on each other', manage: 'leads', observe: 'observes', unknown: '?: waits on an unnamed conversation' },
    /* The hovers, one fact a line. */
    dots: { working: 'working', waiting: 'waiting', background: 'work in the background', stopped: 'idle', idle: 'idle' },
    rowsTip: (n, y) => `Rows: ${n} doing, ${y} waiting`, waitsYouTip: (n) => `${n} ${n === 1 ? 'row waits' : 'rows wait'} on your answer`,
    unknownTip: (n) => `${n} ${n === 1 ? 'row waits' : 'rows wait'} on a conversation the plan does not name`,
    waitedByTip: (n) => `${n} ${n === 1 ? 'row' : 'rows'} of other conversations ${n === 1 ? 'waits' : 'wait'} on it`,
    subagentsTip: (n) => `${n} ${n === 1 ? 'subagent' : 'subagents'} running`, supervisorTip: 'Supervises other conversations', latestTip: (n, y) => `Latest, ${n}: ${y}`,
    foldedTip: 'Folded into this box:', othersClick: 'A click draws them all',
    waitTip: (n, y) => `${n} waits on ${y}`, mutualTip: (n, y) => `${n} and ${y} wait on each other`, leadsTip: (n, y) => `${n} leads ${y}`,
    observesTip: (n, y) => `${n} observes ${y}`, rowsWaitTip: (n) => `${n} ${n === 1 ? 'row waits' : 'rows wait'}`,
    allTip: 'Also draw the conversations folded into the more box', manageTip: 'Draw the lines from supervisors to what they manage',
    fitTip: 'Fit the whole graph to the view', resetTip: 'Put every card you moved back where the layout puts it', updatedTip: (n) => `The graph as read at ${n}`,
  }),
  zh: Object.freeze({
    tabTitle: '对话依赖图', title: '谁在等谁', updated: '更新于', showAll: '显示全部', onlyNear: '只看相连',
    supervisors: '主管关系', fit: '适应窗口', resetLayout: '恢复自动排列', waitsYou: '等你', unknown: '?', others: (n, y) => `其他 ${n} 个${y ? ` · ${y} 行等你` : ''}`,
    here: '本窗口', window: '窗口', background: 'Tower 后台', none: '未打开', open: '打开对话', openMap: '看 agent map',
    last: '最近一句', waitingFor: '在等', subagents: '子 agent', unknownCount: '不知道', nothing: '没有', you: '你',
    unnamed: '没写是哪个对话', rowsWait: '行在等', empty: '本窗口没有正在做或在等的对话。',
    legend: ['实线框：本窗口', '灰框：别的窗口', '虚线框：Tower 后台', '点线框：未打开', '黄色：在等你', '红线：两个对话互相等', '?：在等别的对话、没写是哪个', '细虚线：主管 → 被管'],
    more: (n) => `另有 ${n} 个相连的已收起`, doing: '在做', waits: '在等', supervisor: '主管', close: '关闭',
    doingN: (n) => `在做 ${n}`, windowNamed: (n) => `窗口 ${n}`, backgroundShort: '后台',
    legendItems: { here: '本窗口', window: '别的窗口', background: 'Tower 后台', none: '未打开', you: '等你', wait: '在等', mutual: '互相等',
      manage: '主管', observe: '旁观', unknown: '?：在等没写名字的对话' },
    dots: { working: '在做', waiting: '在等', background: '后台在跑', stopped: '空闲', idle: '空闲' },
    rowsTip: (n, y) => `行：在做 ${n}，在等 ${y}`, waitsYouTip: (n) => `${n} 行在等你回答`,
    unknownTip: (n) => `${n} 行在等计划没写名字的对话`, waitedByTip: (n) => `别的对话有 ${n} 行在等它`,
    subagentsTip: (n) => `${n} 个子 agent 在跑`, supervisorTip: '主管别的对话', latestTip: (n, y) => `最近一句（${n}）：${y}`,
    foldedTip: '收在这个框里的：', othersClick: '点一下全部画出来',
    waitTip: (n, y) => `${n} 在等 ${y}`, mutualTip: (n, y) => `${n} 和 ${y} 互相等`, leadsTip: (n, y) => `${n} 主管 ${y}`,
    observesTip: (n, y) => `${n} 旁观 ${y}`, rowsWaitTip: (n) => `${n} 行在等`,
    allTip: '把收进“其他”框的对话也画出来', manageTip: '画出主管到被管对话的线',
    fitTip: '把整张图缩放到窗口里', resetTip: '把挪过的卡片都放回自动排列的位置', updatedTip: (n) => `这张图读于 ${n}`,
  }),
  'zh-tw': Object.freeze({
    tabTitle: '對話依賴圖', title: '誰在等誰', updated: '更新於', showAll: '顯示全部', onlyNear: '只看相連',
    supervisors: '主管關係', fit: '符合視窗', resetLayout: '恢復自動排列', waitsYou: '等你', unknown: '?', others: (n, y) => `其他 ${n} 個${y ? ` · ${y} 行等你` : ''}`,
    here: '本視窗', window: '視窗', background: 'Tower 背景', none: '未打開', open: '打開對話', openMap: '看 agent map',
    last: '最近一句', waitingFor: '在等', subagents: '子代理', unknownCount: '不知道', nothing: '沒有', you: '你',
    unnamed: '沒寫是哪個對話', rowsWait: '行在等', empty: '本視窗沒有正在做或在等的對話。',
    legend: ['實線框：本視窗', '灰框：別的視窗', '虛線框：Tower 背景', '點線框：未打開', '黃色：在等你', '紅線：兩個對話互相等', '?：在等別的對話、沒寫是哪個', '細虛線：主管 → 被管'],
    more: (n) => `另有 ${n} 個相連的已收起`, doing: '在做', waits: '在等', supervisor: '主管', close: '關閉',
    doingN: (n) => `在做 ${n}`, windowNamed: (n) => `視窗 ${n}`, backgroundShort: '背景',
    legendItems: { here: '本視窗', window: '別的視窗', background: 'Tower 背景', none: '未打開', you: '等你', wait: '在等', mutual: '互相等',
      manage: '主管', observe: '旁觀', unknown: '?：在等沒寫名字的對話' },
    dots: { working: '在做', waiting: '在等', background: '背景在執行', stopped: '閒置', idle: '閒置' },
    rowsTip: (n, y) => `行：在做 ${n}，在等 ${y}`, waitsYouTip: (n) => `${n} 行在等你回答`,
    unknownTip: (n) => `${n} 行在等計畫沒寫名字的對話`, waitedByTip: (n) => `別的對話有 ${n} 行在等它`,
    subagentsTip: (n) => `${n} 個子代理在執行`, supervisorTip: '主管別的對話', latestTip: (n, y) => `最近一句（${n}）：${y}`,
    foldedTip: '收在這個框裡的：', othersClick: '點一下全部畫出來',
    waitTip: (n, y) => `${n} 在等 ${y}`, mutualTip: (n, y) => `${n} 和 ${y} 互相等`, leadsTip: (n, y) => `${n} 主管 ${y}`,
    observesTip: (n, y) => `${n} 旁觀 ${y}`, rowsWaitTip: (n) => `${n} 行在等`,
    allTip: '把收進「其他」框的對話也畫出來', manageTip: '畫出主管到被管對話的線',
    fitTip: '把整張圖縮放到視窗裡', resetTip: '把移動過的卡片都放回自動排列的位置', updatedTip: (n) => `這張圖讀於 ${n}`,
  }),
});

/* `text` with its first lone 1 (no digit beside it) written as `mark`, or its last with `last`. */
const oneAs = (text, mark, last) => text.replace(last ? /(?<!\d)1(?!\d)(?![\s\S]*(?<!\d)1(?!\d))/ : /(?<!\d)1(?!\d)/, mark);

/* The page's words for the editor's language: Chinese for a Chinese editor, Traditional for one the Conversations view
   gives Traditional (src/conversations-text.js language()), else English. Functions become their results for the
   counts the page needs, so the page gets plain strings and templates; where a count of one reads otherwise ("1 row
   waits", not "1 rows wait"), the template for one too, under the key and One, as the overlap badge's overlapHeadOne.
   The overlap badge's are the Supervisor panel's (src/supervisors/overlap-text.js). */
function wordsFor(language) {
  const zh = /^zh/i.test(String(language || ''));
  const tw = overlapText.langOf(language) === 'zh-tw';
  const w = tw ? WORDS['zh-tw'] : zh ? WORDS.zh : WORDS.en;
  const out = { ...overlapText.textFor(tw ? 'zh-tw' : zh ? 'zh-cn' : 'en') };
  for (const [k, v] of Object.entries(w)) {
    if (typeof v !== 'function') { out[k] = v; continue; }
    out[k] = v('{n}', '{y}');
    const one = oneAs(v(1, '{y}'), '{n}');
    if (one !== out[k]) out[`${k}One`] = one;
  }
  out.others = w.others('{n}', '{y}');
  out.othersNoYou = w.others('{n}', 0);
  /* The more box's words when one of the conversations folded into it waits on you. */
  const oneYou = oneAs(w.others('{n}', 1), '{y}', true);
  if (oneYou !== out.others) out.othersOneYou = oneYou;
  out.more = w.more('{n}');
  out.doingN = w.doingN('{n}');
  out.windowNamed = w.windowNamed('{n}');
  return out;
}

/* The kept places read back: only finite numbers in range and keys that are strings, whatever the stored value. */
function readPositions(memento) {
  let raw;
  try { raw = memento && typeof memento.get === 'function' ? memento.get(POSITIONS) : null; } catch (_) { raw = null; }
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, p] of Object.entries(raw)) {
    if (!k || !p || typeof p !== 'object') continue;
    const x = Number(p.x), y = Number(p.y);
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > COORD || Math.abs(y) > COORD) continue;
    out[k] = { x, y, at: Number.isFinite(+p.at) ? +p.at : 0 };
  }
  return out;
}

/* The graph's key of the conversation `target` names ({ sourceId, sessionId }, the source id or the engine's), or ''. */
function keyOfTarget(target) {
  if (!target || typeof target !== 'object' || typeof target.sessionId !== 'string' || !target.sessionId) return '';
  return keys.keyOf(sourceOf(String(target.sourceId || '').slice(0, 80)), target.sessionId.slice(0, 200));
}
/* Whether view model `m` (src/dep-graph.js viewOf) draws a card for `key`. */
const draws = (m, key) => !!m && [m.center, m.ring, m.outer].some((list) => (list || []).some((n) => n && n.key === key));

/* The keys a kept place may stay for: every conversation the graph has, and every row of the session list. */
function liveKeys(graph, rows) {
  const keep = new Set();
  const g = graph && typeof graph.graph === 'function' ? graph.graph() : null;
  const nodes = g && g.nodes;
  if (nodes instanceof Map) for (const k of nodes.keys()) keep.add(k);
  else if (Array.isArray(nodes)) for (const n of nodes) if (n && n.key) keep.add(n.key);
  let list = [];
  try { list = typeof rows === 'function' ? rows() || [] : []; } catch (_) { list = []; }
  for (const r of list) if (r && r.sessionId) keep.add(keys.keyOf(r.sourceId, r.sessionId));
  return keep;
}

/*
 * `host` is { vscode, extensionUri, graph (src/dep-graph-host.js), open(target), say, memento?, rows? }: `memento` keeps
 * the dragged cards' places (the extension's workspace state), `rows()` is the session list's rows.
 */
function createDepGraphView(host) {
  const { vscode, graph, say } = host;
  const memento = host.memento || null;
  let panel = null;
  let opts = { all: false, manage: true };
  let sent = '';
  /* The key of the conversation the page is to select (show(target)), until the page is ready to be told. */
  let focus = '';
  let ready = false;
  let sub = null;
  let positions = readPositions(memento);
  const store = () => {
    if (!memento || typeof memento.update !== 'function') return;
    Promise.resolve(memento.update(POSITIONS, Object.keys(positions).length ? positions : undefined)).catch((e) => say(`dependency graph: ${(e && e.message) || e}`));
  };
  /* Drop the places of conversations that are gone, once the graph has read the plan folders at least once. */
  const prune = () => {
    const g = graph.graph();
    if (!g || !g.at || !Object.keys(positions).length) return false;
    const keep = liveKeys(graph, host.rows);
    let gone = false;
    for (const k of Object.keys(positions)) if (!keep.has(k)) { delete positions[k]; gone = true; }
    if (gone) store();
    return gone;
  };
  const pinnedOut = () => {
    const out = {};
    for (const [k, p] of Object.entries(positions)) out[k] = { x: p.x, y: p.y };
    return out;
  };
  const post = (force) => {
    if (!panel || !panel.visible) return;
    let model;
    try { model = graph.view(opts); } catch (e) { say(`dependency graph: ${(e && e.message) || e}`); return; }
    let picked = '';
    if (focus && ready) {
      picked = focus;
      focus = '';
      if (!draws(model, picked) && !opts.all) {
        let every = null;
        try { every = graph.view({ ...opts, all: true }); } catch (_) { every = null; }
        if (draws(every, picked)) { opts = { ...opts, all: true }; model = every; }
      }
      if (!draws(model, picked)) picked = '';
    }
    const pinned = pinnedOut();
    const body = JSON.stringify([model, pinned]);
    if (!force && !picked && body === sent) return;
    sent = body;
    Promise.resolve(panel.webview.postMessage({ type: 'graph', model, at: (graph.graph().at || Date.now()), opts, pinned, ...(picked ? { focus: picked } : {}) })).catch(() => {});
  };
  const pin = (msg) => {
    const k = typeof msg.key === 'string' ? msg.key : '';
    const x = Number(msg.x), y = Number(msg.y);
    if (!k || k.length > 400 || !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > COORD || Math.abs(y) > COORD) return;
    positions[k] = { x: Math.round(x), y: Math.round(y), at: Date.now() };
    const all = Object.keys(positions);
    if (all.length > MAX_POSITIONS) {
      all.sort((a, b) => positions[a].at - positions[b].at);
      for (const old of all.slice(0, all.length - MAX_POSITIONS)) delete positions[old];
    }
    store();
    /* The page drew it already; the next model it gets carries the same place. */
    sent = JSON.stringify([graph.view(opts), pinnedOut()]);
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
<link rel="stylesheet" href="${media('claude-page-tip.css')}">
<link rel="stylesheet" href="${css}">
</head>
<body data-look="panel">
<header id="bar"><span id="heading"></span><span class="spacer"></span><label class="check"><input id="all" type="checkbox"><span id="allWords"></span></label><label class="check"><input id="manage" type="checkbox" checked><span id="manageWords"></span></label><button id="fit" type="button"></button><button id="reset" type="button"></button><span id="updated"></span></header>
<main id="stage"><svg id="graph" xmlns="http://www.w3.org/2000/svg"></svg><div id="pop" role="dialog" hidden></div><div id="empty" hidden></div></main>
<footer id="legend"></footer>
<script nonce="${nonce}" id="words" type="application/json">${words}</script>
<script nonce="${nonce}" src="${media('claude-page-tip.js')}"></script>
<script nonce="${nonce}" src="${media('graph-cards.js')}"></script>
<script nonce="${nonce}" src="${js}"></script>
</body>
</html>`;
  }
  function show(target) {
    focus = keyOfTarget(target);
    if (panel) { panel.reveal(panel.viewColumn, false); post(true); return panel; }
    ready = false;
    positions = readPositions(memento);
    prune();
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
      if (msg.type === 'ready') { ready = true; post(true); return; }
      if (msg.type === 'options') { opts = { all: msg.all === true, manage: msg.manage !== false }; post(true); return; }
      if (msg.type === 'pin') { try { pin(msg); } catch (e) { say(`dependency graph: ${(e && e.message) || e}`); } return; }
      if (msg.type === 'resetPositions') { positions = {}; store(); post(true); return; }
      if (msg.type === 'open' && target.sessionId) { Promise.resolve(host.open(target)).catch((e) => say(`dependency graph: ${(e && e.message) || e}`)); return; }
      if (msg.type === 'openMap' && target.sessionId) {
        graph.wantMap(target.sourceId, target.sessionId);
        Promise.resolve(host.open(target)).catch((e) => say(`dependency graph: ${(e && e.message) || e}`));
      }
    });
    panel.onDidChangeViewState(() => { if (panel && panel.visible) post(false); });
    panel.onDidDispose(() => { panel = null; sent = ''; ready = false; focus = ''; });
    if (!sub) sub = graph.onDidChange(() => { prune(); post(false); });
    return panel;
  }
  return {
    show,
    isOpen: () => !!panel,
    positions: () => pinnedOut(),
    dispose() { if (sub) { sub.dispose(); sub = null; } if (panel) { try { panel.dispose(); } catch (_) { /* closed */ } } panel = null; },
  };
}

module.exports = { createDepGraphView, wordsFor, readPositions, VIEW_TYPE, PAGE_FILES, POSITIONS, MAX_POSITIONS };
