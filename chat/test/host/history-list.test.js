// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of the history list (src/host/history-list.js): which rows a pick opens as the chat pages do and
 * which the session list opens, a request to show the list made before the page or its script has loaded, the rows
 * sent while the list is open and again when they change, archiving, and the archived rows with their Unarchive.
 */
const test = require('node:test');
const assert = require('node:assert');
const H = require('../../src/host/history-list');

const row = (over) => Object.assign({ key: `["codex","${over.id}"]`, s: 'codex', title: over.id.toUpperCase(), time: '1h', dot: '', runs: false, needs: false,
  here: false, chatOpen: true, wait: '', depth: 0 }, over);

/* A core with sessionHistory, recording what it is asked. */
function fakeCore(rows, archived) {
  const asked = [];
  const listeners = new Set();
  const state = { rows, archived };
  const core = {
    sessionHistory: {
      snapshot: () => (state.rows ? Object.assign({ rows: state.rows, total: state.rows.length, running: state.rows.filter((r) => r.runs).length, waiting: 0, sources: [{ id: 'codex', label: 'Codex' }], logos: {}, restricted: false },
        state.archived ? { archived: state.archived, archivedTotal: state.archived.length } : {}) : null),
      onDidChange: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
      open: async (key, where) => { asked.push(['open', key, where]); return 'done'; },
      archive: async (key) => { asked.push(['archive', key]); return 'done'; },
      unarchive: async (key) => { asked.push(['unarchive', key]); return 'done'; },
    },
  };
  return { core, asked, state, change: () => { for (const fn of listeners) fn(); } };
}

/* A webview: the page's messages go to its listeners, and what the host posts is kept. */
function fakeWebview() {
  const heard = new Set();
  const w = {
    posted: [],
    postMessage: async (m) => { w.posted.push(m); return true; },
    onDidReceiveMessage: (fn) => { heard.add(fn); return { dispose: () => heard.delete(fn) }; },
    fromPage: (m) => { for (const fn of [...heard]) fn(m); },
    asWebviewUri: (u) => ({ toString: () => `webview:${u.path}` }),
    cspSource: 'webview:',
    heard,
  };
  return w;
}
const settle = () => new Promise((r) => setTimeout(r, 5));
const of = (w, type) => w.posted.filter((m) => m.type === type);

test('a pick opens as the chat pages do a conversation of an agent they open; the session list opens the rest and those shown here', () => {
  assert.strictEqual(H.routeOf(row({ id: 'a' }), 'opencode-plus'), 'chat', 'Codex');
  assert.strictEqual(H.routeOf(row({ id: 'a', s: 'claude-code' }), 'opencode-plus'), 'chat', 'Claude Code');
  assert.strictEqual(H.routeOf(row({ id: 'a', s: 'opencode-plus', chatOpen: false }), 'opencode-plus'), 'chat', 'the chat pages\' own OpenCode');
  assert.strictEqual(H.routeOf(row({ id: 'a', s: 'mine', chatOpen: false }), 'mine'), 'chat', 'whatever id it has');
  assert.strictEqual(H.routeOf(row({ id: 'a', s: 'acme', chatOpen: false }), 'opencode-plus'), 'list', 'another source\'s');
  assert.strictEqual(H.routeOf(row({ id: 'a', here: true }), 'opencode-plus'), 'list', 'one shown in this window, which the list brings forward where it is');
  assert.strictEqual(H.routeOf({ s: 'codex', chatOpen: true }, 'opencode-plus'), 'list');
  assert.strictEqual(H.routeOf(null, 'opencode-plus'), 'list');
});

test('the page gets the rows while its list is open, with its own conversation, and again only when they change', async () => {
  const f = fakeCore([row({ id: 'a' }), row({ id: 'b', runs: true })]);
  const h = H.createHistoryList({ core: f.core, ownId: () => 'opencode-plus', openChat: () => {} });
  const w = fakeWebview();
  const page = h.attach(w, { where: () => 'tab', self: () => 'a' });
  assert.strictEqual(h.available(), true);
  w.fromPage({ type: 'historyReady' });
  f.change();
  await settle();
  assert.deepStrictEqual(of(w, 'historyRows'), [], 'nothing while the list is closed');
  w.fromPage({ type: 'historyOpen' });
  await settle();
  const sent = of(w, 'historyRows');
  assert.strictEqual(sent.length, 1);
  assert.deepStrictEqual([sent[0].list.rows.map((r) => r.id), sent[0].list.self, sent[0].list.running, sent[0].list.sources], [['a', 'b'], 'a', 1, [{ id: 'codex', label: 'Codex' }]]);
  f.change();
  await settle();
  assert.strictEqual(of(w, 'historyRows').length, 1, 'the same rows are not sent again');
  f.state.rows = [row({ id: 'b', runs: false })];
  f.change();
  await settle();
  assert.deepStrictEqual(of(w, 'historyRows').pop().list.rows.map((r) => [r.id, r.runs]), [['b', false]], 'changed rows are');
  w.fromPage({ type: 'historyClose' });
  f.state.rows = [row({ id: 'c' })];
  f.change();
  await settle();
  assert.strictEqual(of(w, 'historyRows').length, 2, 'and none once the list closed');
  w.fromPage({ type: 'something else' });
  w.fromPage(null);
  page.dispose();
  assert.strictEqual(w.heard.size, 0, 'a page that goes stops listening');
  h.dispose();
});

test('a show waits for the page\'s script, and for a page still being built in that webview, for a while', async () => {
  let clock = 1000;
  const f = fakeCore([row({ id: 'a' })]);
  const h = H.createHistoryList({ core: f.core, openChat: () => {}, now: () => clock });
  const w = fakeWebview();
  h.attach(w, { where: () => 'tab' });
  assert.strictEqual(h.show(w, { at: 'bottom', toggle: true }), true);
  await settle();
  assert.deepStrictEqual(of(w, 'historyShow'), [], 'nothing before the script has loaded');
  w.fromPage({ type: 'historyReady' });
  await settle();
  assert.deepStrictEqual(of(w, 'historyShow'), [{ type: 'historyShow', at: 'bottom', toggle: true }], 'then the show asked for');
  h.show(w, {});
  await settle();
  assert.deepStrictEqual(of(w, 'historyShow').pop(), { type: 'historyShow', at: 'top', toggle: false }, 'at once on a page that has loaded; at the top by default');

  const later = fakeWebview();
  assert.strictEqual(h.show(later, { at: 'top' }), true, 'a webview whose page is not there yet');
  clock += H.PENDING_MS - 1;
  h.attach(later, { where: () => 'sidebar' });
  later.fromPage({ type: 'historyReady' });
  await settle();
  assert.deepStrictEqual(of(later, 'historyShow'), [{ type: 'historyShow', at: 'top', toggle: false }], 'gets the show when its page attaches');

  const stale = fakeWebview();
  h.show(stale, { at: 'top' });
  clock += H.PENDING_MS + 1;
  h.attach(stale, {});
  stale.fromPage({ type: 'historyReady' });
  await settle();
  assert.deepStrictEqual(of(stale, 'historyShow'), [], 'but not one asked for long before');
  assert.strictEqual(h.show(null), false);
  h.dispose();
});

test('a pick in a tab opens it in a tab and one in the sidebar in the sidebar; the session list opens the others; Archive archives', async () => {
  const f = fakeCore([row({ id: 'a' }), row({ id: 'x', s: 'acme', chatOpen: false }), row({ id: 'h', here: true })]);
  const opened = [];
  const h = H.createHistoryList({ core: f.core, ownId: () => 'opencode-plus', openChat: (id, where) => { opened.push([id, where]); } });
  const tab = fakeWebview(), side = fakeWebview();
  h.attach(tab, { where: () => 'tab' });
  h.attach(side, { where: () => 'sidebar' });
  tab.fromPage({ type: 'historyPick', key: '["codex","a"]' });
  side.fromPage({ type: 'historyPick', key: '["codex","a"]' });
  side.fromPage({ type: 'historyPick', key: '["codex","x"]' });
  tab.fromPage({ type: 'historyPick', key: '["codex","h"]' });
  tab.fromPage({ type: 'historyPick', key: 'gone' });
  tab.fromPage({ type: 'historyPick' });
  side.fromPage({ type: 'historyArchive', key: '["codex","a"]' });
  side.fromPage({ type: 'historyArchive' });
  await settle();
  assert.deepStrictEqual(opened, [['a', 'tab'], ['a', 'sidebar']]);
  assert.deepStrictEqual(f.asked, [['open', '["codex","x"]', 'sidebar'], ['open', '["codex","h"]', 'tab'], ['open', 'gone', 'tab'], ['archive', '["codex","a"]']]);
  h.dispose();
});

test('the archived rows go to the page apart from the others; picking one opens it like any other row, and Unarchive asks the core to unarchive it', async () => {
  const f = fakeCore([row({ id: 'a' })], [row({ id: 'old', archived: true }), row({ id: 'far', s: 'acme', chatOpen: false, archived: true })]);
  const opened = [];
  const h = H.createHistoryList({ core: f.core, ownId: () => 'opencode-plus', openChat: (id, where) => { opened.push([id, where]); } });
  const w = fakeWebview();
  h.attach(w, { where: () => 'sidebar' });
  w.fromPage({ type: 'historyReady' });
  w.fromPage({ type: 'historyOpen' });
  await settle();
  const list = of(w, 'historyRows').pop().list;
  assert.deepStrictEqual([list.rows.map((r) => r.id), list.archived.map((r) => r.id), list.archivedTotal], [['a'], ['old', 'far'], 2]);
  w.fromPage({ type: 'historyPick', key: '["codex","old"]' });
  w.fromPage({ type: 'historyPick', key: '["codex","far"]' });
  w.fromPage({ type: 'historyUnarchive', key: '["codex","old"]' });
  w.fromPage({ type: 'historyUnarchive' });
  await settle();
  assert.deepStrictEqual(opened, [['old', 'sidebar']], 'an archived row is opened in a chat page when its agent has them');
  assert.deepStrictEqual(f.asked, [['open', '["codex","far"]', 'sidebar'], ['unarchive', '["codex","old"]']], 'another\'s through the session list; Unarchive asks the core');

  const bare = fakeCore([row({ id: 'a' })]);
  const h2 = H.createHistoryList({ core: bare.core, openChat: () => {} });
  const w2 = fakeWebview();
  h2.attach(w2, { where: () => 'tab' });
  w2.fromPage({ type: 'historyOpen' });
  await settle();
  const l2 = of(w2, 'historyRows').pop().list;
  assert.deepStrictEqual([l2.archived, l2.archivedTotal], [[], 0], 'with a core that keeps no archived rows, the list has none and a total of 0');
  h.dispose();
  h2.dispose();
});

test('without the core\'s rows the list is not there, and its callers fall back to their own', () => {
  assert.strictEqual(H.createHistoryList({ core: null, openChat: () => {} }).available(), false);
  assert.strictEqual(H.createHistoryList({ core: {}, openChat: () => {} }).available(), false);
  assert.strictEqual(H.createHistoryList({ core: fakeCore(null).core, openChat: () => {} }).available(), false, 'a window whose views are not built');
  const none = H.createHistoryList({ core: null, openChat: () => {} }).attach(null);
  assert.strictEqual(typeof none.dispose, 'function', 'a webview that is not one gets nothing to listen to');
});

test('a page other than the chat page loads the row\'s and the list\'s files from their two folders', () => {
  const Uri = { joinPath: (u, ...p) => ({ path: require('path').posix.join(u.path, ...p) }) };
  const parts = H.pageParts({ Uri }, fakeWebview(), { path: '/ext/chat' });
  assert.deepStrictEqual(parts.roots.map((u) => u.path), ['/ext/chat/media', '/ext/src/page']);
  assert.strictEqual(parts.csp, 'webview:');
  assert.strictEqual(parts.head, '<link rel="stylesheet" href="webview:/ext/src/page/session-row.css"><link rel="stylesheet" href="webview:/ext/chat/media/history-list.css">');
  assert.strictEqual(parts.tail, '<script src="webview:/ext/src/page/session-row.js"></script><script src="webview:/ext/chat/media/history-list.js"></script>');
});
