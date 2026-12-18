// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js: each conversation keeps its own Focus view and subagent filter (src/host/view-record.js). The
 * Focus button on one conversation's page and Toggle Focus View on the conversation in front switch that conversation
 * alone, and the filter set on one page goes to that conversation's other pages alone; a page opened again, and the
 * same conversations after the extension starts again, show what was kept; agentTower.chat.focusView is what a
 * conversation shows until it has its own, and changing the setting leaves the ones already set as they are; deleting
 * a conversation deletes its record.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-focus-each-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
const { KEY } = require('../../src/host/view-record');
/* A check that fails before its own deactivate() would leave OpenCode's stand-in and the timers running. */
test.after(() => extension.deactivate());

const memento = (m) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); }, keys: () => [...m.keys()] });
const kept = new Map();
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')),
  globalState: memento(kept),
  workspaceState: memento(new Map()),
  extension: { packageJSON: { version: '0.0.1' } },
};

const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await settle(30);
  }
};
/* The Focus view sent in each 'view' message to a page, in order. */
const views = (p) => p.webview.posted.filter((m) => m.type === 'view').map((m) => m.focus);
const last = (p) => views(p)[views(p).length - 1];
/* The subagent filter of the last 'view' message to a page. */
const subOf = (p) => { const v = p.webview.posted.filter((m) => m.type === 'view'); return v.length ? v[v.length - 1].sub : undefined; };

test('each conversation keeps its own Focus view and subagent filter across reopening and restarts; the setting applies to new ones; deleting a conversation drops them', async () => {
  let api = extension.activate(context);
  await api.test.registered;
  const run = (c, arg) => control.state.handlers[`agentTower.chat.${c}`](arg);
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => { opened.push(uri); return true; };
  const tabOf = async (uri) => {
    const panel = control.panel();
    await control.state.editors['agentTower.chat.chat'].provider.resolveCustomEditor(control.state.editors['agentTower.chat.chat'].provider.openCustomDocument(uri), panel);
    panel.fromPage({ type: 'ready' });
    await until(() => views(panel).length > 0);
    return panel;
  };
  const make = async () => { await run('newConversation'); const uri = opened[opened.length - 1]; return { uri, id: uri.path.slice(1).split('/')[0], panel: await tabOf(uri) }; };
  const front = (...list) => control.setTabs(list.map((x) => control.chatTab(x.id, x.uri)), list.length - 1);

  const a = await make();
  const b = await make();
  assert.notStrictEqual(a.id, b.id);
  assert.deepStrictEqual([last(a.panel), last(b.panel)], [false, false], 'both start off, following the setting');

  // The Focus button on A's page: A alone.
  const bSeen = views(b.panel).length;
  const aSeen = views(a.panel).length;
  a.panel.fromPage({ type: 'setFocusView', on: true });
  await until(() => kept.get(KEY) && kept.get(KEY)[a.id]);
  assert.strictEqual(kept.get(KEY)[a.id].on, true, 'kept in global storage under A\'s id');
  assert.strictEqual(kept.get(KEY)[b.id], undefined, 'nothing for B');
  await settle();
  assert.strictEqual(views(b.panel).length, bSeen, 'B\'s page is not told anything');
  assert.strictEqual(views(a.panel).length, aSeen, 'A\'s page made the change, so nothing is sent back to it');
  assert.strictEqual(control.state.config['agentTower.chat.focusView'], undefined, 'the setting is not written');

  // A's tab closed and opened again: on.
  a.panel.dispose();
  a.panel = await tabOf(a.uri);
  assert.strictEqual(last(a.panel), true, 'A reopened shows Focus view on');

  // Toggle Focus View (Ctrl+Alt+F) switches only B while B is in front, then only A while A is in front.
  front(a, b);
  assert.strictEqual(await run('toggleFocusView'), true, 'the command returns true: Focus view is now on in B');
  assert.deepStrictEqual([last(a.panel), last(b.panel)], [true, true]);
  front(b, a);
  assert.strictEqual(await run('toggleFocusView'), false);
  assert.deepStrictEqual([last(a.panel), last(b.panel)], [false, true], 'A off, B still on');
  assert.deepStrictEqual([kept.get(KEY)[a.id].on, kept.get(KEY)[b.id].on], [false, true]);
  assert.strictEqual(control.state.config['agentTower.chat.focusView'], undefined, 'the setting is still not written');

  // Ctrl+Alt+F in the chat sidebar ({ where: 'sidebar' }): the sidebar's conversation, not the tab in front.
  const viewId = api.test.sidebar().viewId;
  const side = control.view();
  let built = false;
  control.state.handlers[`${viewId}.focus`] = () => { if (!built) { built = true; control.state.views[viewId].provider.resolveWebviewView(side); } side.show(); };
  await run('newConversationInSidebar');
  const s = await until(() => api.test.sidebar().current);
  assert.ok(s && s !== a.id && s !== b.id, 'a conversation in the sidebar');
  await until(() => side.webview.html.includes('chat.js'));
  side.fromPage({ type: 'ready' });
  await until(() => views(side).length > 0);
  assert.strictEqual(last(side), false);
  front(b, a);
  assert.strictEqual(await run('toggleFocusView', { where: 'sidebar' }), true);
  assert.deepStrictEqual([last(side), last(a.panel), last(b.panel)], [true, false, true], 'the sidebar\'s on, the tab in front (A) still off');
  assert.strictEqual(await run('toggleFocusView', { where: 'sidebar' }), false);
  assert.deepStrictEqual([last(side), last(a.panel)], [false, false]);

  // The subagent filter set on B's page is saved for B, so B's reopened page shows it; A's page gets nothing.
  assert.deepStrictEqual([subOf(a.panel), subOf(b.panel)], ['all', 'all']);
  const aViews = views(a.panel).length;
  b.panel.fromPage({ type: 'setSubView', view: 'main' });
  await until(() => kept.get(KEY)[b.id] && kept.get(KEY)[b.id].sub === 'main');
  await settle();
  assert.strictEqual(views(a.panel).length, aViews, 'A\'s page is not told anything');
  b.panel.dispose();
  b.panel = await tabOf(b.uri);
  assert.deepStrictEqual([subOf(b.panel), last(b.panel)], ['main', true], 'B opened again shows Main, Focus view still on');

  // The setting changed: a conversation whose view was never switched follows it; A and B keep theirs.
  control.setConfig('agentTower.chat.focusView', true);
  await settle();
  assert.deepStrictEqual([last(a.panel), last(b.panel)], [false, true], 'A and B keep their own');
  const c = await make();
  assert.strictEqual(last(c.panel), true, 'a new conversation starts on, following the setting');
  control.setConfig('agentTower.chat.focusView', false);
  await settle();
  assert.deepStrictEqual([last(a.panel), last(b.panel), last(c.panel)], [false, true, false], 'C follows the setting back, A and B do not');

  // The extension started again, as after a reload: each conversation's page shows its own.
  for (const x of [a, b, c]) x.panel.dispose();
  await extension.deactivate();
  api = extension.activate(context);
  await api.test.registered;
  control.state.handlers['vscode.openWith'] = (uri) => { opened.push(uri); return true; };
  for (const x of [a, b, c]) x.panel = await tabOf(x.uri);
  assert.deepStrictEqual([last(a.panel), last(b.panel), last(c.panel)], [false, true, false], 'A off, B on, C following the setting');
  assert.deepStrictEqual([subOf(a.panel), subOf(b.panel)], ['all', 'main'], 'B\'s filter too');

  // A deleted: its record is removed; B's stays.
  a.panel.dispose();
  await until(() => !api.test.snapshot(a.id));
  assert.deepStrictEqual((await api.test.source.runSessionAction('delete', [a.id], {})).results, [{ sessionId: a.id, outcome: 'done' }]);
  assert.strictEqual(kept.get(KEY)[a.id], undefined, 'A\'s Focus view is not kept once A is deleted');
  assert.deepStrictEqual([kept.get(KEY)[b.id].on, kept.get(KEY)[b.id].sub], [true, 'main']);
  for (const x of [b, c]) x.panel.dispose();
});
