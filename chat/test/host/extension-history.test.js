// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend and a stand-in for Agent Tower's core: the history list of a
 * chat tab (its history button and /history) and of the sidebar (Session History, the history button in the view's
 * title bar, which is Hide Session History while the list is open), where a pick opens, and the Command Palette's picker
 * when the core gives no rows.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-history-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
const sidebarMod = require('../../src/host/chat-sidebar');
test.after(() => extension.deactivate());

const memento = (m = new Map()) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { if (v === undefined) m.delete(k); else m.set(k, v); }, keys: () => [...m.keys()] });
const contextOf = () => ({
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')),
  globalState: memento(),
  workspaceState: memento(),
  extension: { packageJSON: { version: '0.0.1' } },
});
const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await settle(30);
  }
};

/* A core that registers the chat pages' sources and gives the history `rows()`; it records what it is asked. */
function coreWith(rows) {
  const asked = [];
  const listeners = new Set();
  const core = {
    version: '1.20.0', features: [], sources: [],
    registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
    sessionHistory: {
      snapshot: () => ({ rows: rows(), total: rows().length, running: rows().filter((r) => r.runs).length, waiting: rows().filter((r) => r.needs).length,
        sources: [{ id: 'opencode-plus', label: 'OpenCode' }], logos: {}, restricted: false }),
      onDidChange: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
      open: async (key, where) => { asked.push(['open', key, where]); return 'done'; },
      archive: async (key) => { asked.push(['archive', key]); return 'done'; },
    },
  };
  return { core, asked };
}
const rowOf = (s, id, over = {}) => Object.assign({ key: JSON.stringify([s, id]), s, id, title: `Conversation ${id}`, time: '1h', dot: '', depth: 0,
  runs: false, needs: false, here: false, chatOpen: false, wait: '' }, over);

test('a chat tab\'s history button and /history open the list above the message box; a pick opens there as the chat pages do, or by the session list', async () => {
  let rows = [];
  const { core, asked } = coreWith(() => rows);
  const api = extension.activate(contextOf(), { core });
  try {
    await api.test.registered;
    const own = api.test.source.id;
    const opened = [];
    control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
    await control.state.handlers['agentTower.chat.newConversation']();
    await control.state.handlers['agentTower.chat.newConversation']();
    const idOf = (u) => u.slice('agenttowerchat-session:/'.length).split('/')[0];
    const [a, b] = opened.map(idOf);
    rows = [rowOf(own, b, { runs: true, dot: 'green' }), rowOf(own, a), rowOf('acme', 'x1')];
    const provider = control.state.editors['agentTower.chat.chat'].provider;
    const panel = control.panel();
    await provider.resolveCustomEditor(provider.openCustomDocument(vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${a}` })), panel);
    panel.fromPage({ type: 'ready' });
    panel.fromPage({ type: 'historyReady' });
    await settle(80);
    assert.match(panel.webview.html, /media\/history-list\.js/, 'the page has the list');

    const picks = control.state.picks.length;
    panel.fromPage({ type: 'pageCommand', name: 'history' });
    await until(() => panel.webview.posted.some((m) => m.type === 'historyShow'));
    assert.deepStrictEqual(panel.webview.posted.filter((m) => m.type === 'historyShow'), [{ type: 'historyShow', at: 'bottom', toggle: true }],
      'the button opens the list above the message box, and closes it when open');
    assert.strictEqual(control.state.picks.length, picks, 'and no picker');

    panel.fromPage({ type: 'historyOpen' });
    await until(() => panel.webview.posted.some((m) => m.type === 'historyRows'));
    const sent = panel.webview.posted.filter((m) => m.type === 'historyRows').pop().list;
    assert.deepStrictEqual([sent.rows.map((r) => r.id), sent.self, sent.running], [[b, a, 'x1'], a, 1], 'the rows, with the page\'s own conversation');

    const before = opened.length;
    panel.fromPage({ type: 'historyPick', key: JSON.stringify([own, b]) });
    await until(() => opened.length > before);
    assert.deepStrictEqual(opened.slice(before).map(idOf), [b], 'a conversation of the chat pages opens in a tab, as from the picker');
    panel.fromPage({ type: 'historyPick', key: JSON.stringify(['acme', 'x1']) });
    panel.fromPage({ type: 'historyArchive', key: JSON.stringify([own, a]) });
    await until(() => asked.length >= 2);
    assert.deepStrictEqual(asked, [['open', '["acme","x1"]', 'tab'], ['archive', JSON.stringify([own, a])]],
      'another agent\'s opens by the session list, and Archive archives in it');
  } finally {
    await extension.deactivate();
  }
});

test('Session History shows the sidebar with the list at its top, also with no conversation in it, and Hide Session History closes it; a pick there opens in the sidebar', async () => {
  let rows = [];
  const { core } = coreWith(() => rows);
  const api = extension.activate(contextOf(), { core });
  try {
    await api.test.registered;
    const own = api.test.source.id;
    const viewId = api.test.sidebar().viewId;
    const view = control.view();
    let built = false;
    control.state.handlers[`${viewId}.focus`] = () => { if (!built) { built = true; control.state.views[viewId].provider.resolveWebviewView(view); } view.show(); };
    const opened = [];
    control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
    await control.state.handlers['agentTower.chat.newConversation']();
    const b = opened[0].slice('agenttowerchat-session:/'.length).split('/')[0];
    /* Its tab never built a page, so the sidebar has no tab of it to bring forward instead. */
    rows = [rowOf(own, b)];

    assert.strictEqual(await control.state.handlers['agentTower.chat.showHistory'](), true);
    assert.strictEqual(built, true, 'the view is shown');
    assert.ok(view.webview.html.includes(sidebarMod.EMPTY), 'with no conversation in it');
    assert.match(view.webview.html, /<script src="[^"]*media\/history-list\.js"><\/script>/, 'its empty page has the list');
    assert.match(view.webview.html, /window\.ChatVsCodeApi = \(\) => vscode;/, 'and shares the VS Code API with it');
    assert.deepStrictEqual(view.webview.options.localResourceRoots.map((u) => u.path), [path.posix.join(ROOT, 'media'), path.posix.join(ROOT, '..', 'src/page'),
      path.posix.join(ROOT, '..', 'node_modules/polygon-clipping/dist')], 'and the Sketch editor\'s library, the rest of its files in media');
    view.fromPage({ type: 'historyReady' });
    await until(() => view.webview.posted.some((m) => m.type === 'historyShow'));
    assert.deepStrictEqual(view.webview.posted.filter((m) => m.type === 'historyShow'), [{ type: 'historyShow', at: 'top', toggle: true }], 'the list opens at the top, and the button pressed again closes it');
    view.fromPage({ type: 'historyOpen' });
    assert.strictEqual(control.state.context['agentTower.chat.sidebarHistory'], 'open', 'with it open, the title bar has Hide Session History');
    assert.strictEqual(await control.state.handlers['agentTower.chat.hideHistory'](), true);
    assert.deepStrictEqual(view.webview.posted.filter((m) => m.type === 'historyShow').pop(), { type: 'historyShow', at: 'top', toggle: true }, 'which closes it');
    view.fromPage({ type: 'historyClose' });
    assert.strictEqual(control.state.context['agentTower.chat.sidebarHistory'], 'closed', 'and then Session History again');
    assert.strictEqual(await control.state.handlers['agentTower.chat.hideHistory'](), false, 'with nothing open it has nothing to close');
    view.fromPage({ type: 'historyOpen' });

    view.fromPage({ type: 'historyPick', key: JSON.stringify([own, b]) });
    await until(() => api.test.sidebar().current === b);
    assert.strictEqual(api.test.sidebar().current, b, 'the pick opens in the sidebar');
  } finally {
    await extension.deactivate();
  }
});

test('without the core\'s rows, Session History and /history fall back to the picker', async () => {
  const api = extension.activate(contextOf(), {});
  try {
    await api.test.registered;
    const viewId = api.test.sidebar().viewId;
    const view = control.view();
    control.state.handlers[`${viewId}.focus`] = () => { control.state.views[viewId].provider.resolveWebviewView(view); view.show(); };
    const opened = [];
    control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
    await control.state.handlers['agentTower.chat.newConversation']();
    const picks = control.state.picks.length;
    control.state.pickAnswer = () => undefined;
    assert.strictEqual(await control.state.handlers['agentTower.chat.showHistory'](), false, 'nothing picked');
    control.state.pickAnswer = null;
    assert.strictEqual(control.state.picks.length, picks + 1, 'the picker');
    assert.strictEqual(control.state.picks[picks].opts.title, 'Open a conversation');
  } finally {
    await extension.deactivate();
  }
});
