// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js, on the fake backend's OpenCode conversations: the chat page that took the keyboard last is the
 * one Cmd+Esc from the editor goes back to (focusInput) and the one the editor's commands add a reference to
 * (insertAtMention), on every agent's page, as Claude Code's panel goes back to the chat it was used in last. With the
 * chat sidebar and a chat tab both open, a click into the sidebar's page after the tab came to the front makes the
 * sidebar's page that one, and a click into the tab's page makes it the tab's again.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-front-page-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
test.after(() => extension.deactivate());

const memento = (m) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); }, keys: () => [...m.keys()] });
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')),
  globalState: memento(new Map()),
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
/* How many messages of `type` a page has been sent. */
const count = (p, type) => p.webview.posted.filter((m) => m.type === type).length;

test('Cmd+Esc from the editor and Add to chat go to the page that took the keyboard last, the sidebar\'s or the tab\'s, on an OpenCode conversation', async () => {
  const api = extension.activate(context);
  await api.test.registered;
  const run = (c, arg) => control.state.handlers[`agentTower.chat.${c}`](arg);
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => { opened.push(uri); return true; };

  // A conversation in a tab.
  await run('newConversation');
  const uri = opened[opened.length - 1];
  const tab = control.panel();
  const editors = control.state.editors['agentTower.chat.chat'];
  await editors.provider.resolveCustomEditor(editors.provider.openCustomDocument(uri), tab);
  tab.fromPage({ type: 'ready' });
  await until(() => count(tab, 'options') > 0);

  // Another in the chat sidebar.
  const viewId = api.test.sidebar().viewId;
  const side = control.view();
  let built = false;
  control.state.handlers[`${viewId}.focus`] = () => { if (!built) { built = true; control.state.views[viewId].provider.resolveWebviewView(side); } side.show(); };
  await run('newConversationInSidebar');
  assert.ok(await until(() => api.test.sidebar().current), 'a conversation in the sidebar');
  await until(() => side.webview.html.includes('chat.js'));
  side.fromPage({ type: 'ready' });
  await until(() => count(side, 'options') > 0);
  const sideId = api.test.sidebar().current;
  assert.notStrictEqual(sideId, uri.path.slice(1).split('/')[0]);

  // The tab comes to the front after the sidebar showed; then the sidebar's page is clicked into.
  tab.setActive(true);
  await settle();
  side.fromPage({ type: 'pageFocused' });
  side.fromPage({ type: 'pageBlurred' });
  await settle();
  const before = { tab: count(tab, 'focus'), side: count(side, 'focus') };
  await run('focusInput', 'editor');
  await settle();
  assert.deepStrictEqual({ tab: count(tab, 'focus') - before.tab, side: count(side, 'focus') - before.side }, { tab: 0, side: 1 },
    'Cmd+Esc from the editor goes back to the sidebar\'s page, the one that took the keyboard last');

  // Add to chat from a file editor: the reference goes to that page too.
  const file = path.join(HOME, 'notes.txt');
  fs.writeFileSync(file, 'one\ntwo\n');
  control.setFolders([HOME]);
  vscode.window.activeTextEditor = { document: { uri: vscode.Uri.file(file), lineCount: 2 }, selection: { isEmpty: true } };
  const composed = { tab: count(tab, 'compose'), side: count(side, 'compose') };
  await run('insertAtMention');
  await settle();
  assert.deepStrictEqual({ tab: count(tab, 'compose') - composed.tab, side: count(side, 'compose') - composed.side }, { tab: 0, side: 1 },
    'the editor\'s reference goes to the sidebar\'s page');

  // A click into the tab's page: Cmd+Esc goes back to the tab's page.
  tab.fromPage({ type: 'pageFocused' });
  tab.fromPage({ type: 'pageBlurred' });
  await settle();
  const again = { tab: count(tab, 'focus'), side: count(side, 'focus') };
  await run('focusInput', 'editor');
  await settle();
  assert.deepStrictEqual({ tab: count(tab, 'focus') - again.tab, side: count(side, 'focus') - again.side }, { tab: 1, side: 0 },
    'Cmd+Esc from the editor goes back to the tab\'s page once it took the keyboard');
  vscode.window.activeTextEditor = undefined;
  tab.dispose();
});
