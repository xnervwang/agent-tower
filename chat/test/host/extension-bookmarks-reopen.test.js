// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js, on the fake backend: a conversation whose last tab is closed and opened again gets its
 * bookmarks from the one place they are kept, the conversation's file in the extension's global storage
 * (src/host/bookmark-store.js), once and whole, as the official Claude Code panel keeps its own. Nothing of them goes
 * into VS Code's global or workspace state, and a page that reports them back after opening adds none.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-marks-reopen-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
process.env.AGENT_TOWER_CHAT_FAKE_PLAIN = '1';
const extension = require('../../index');
const { ChatPanel } = require('../../src/ui/chat-panel');
const forkMarks = require('../../src/ui/fork-marks');
test.after(() => extension.deactivate());

const memento = (m) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { if (v === undefined) m.delete(k); else m.set(k, v); }, keys: () => [...m.keys()] });
const globalKept = new Map();
const workspaceKept = new Map();
const STORAGE = path.join(HOME, 'storage');
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(STORAGE),
  globalState: memento(globalKept),
  workspaceState: memento(workspaceKept),
  extension: { packageJSON: { version: '0.0.1' } },
};
const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await settle(30); } };
const marksTold = (p) => p.webview.posted.filter((m) => m.type === 'marks').map(({ now, ...m }) => m);

/* The chat panels the extension makes, in the order made, as their pages have no other way back to them here. */
const made = [];
const ready = ChatPanel.prototype.postKeptMarks;
ChatPanel.prototype.postKeptMarks = function (...a) { if (!made.includes(this)) made.push(this); return ready.apply(this, a); };

test("a conversation's last tab closed and opened again: all its bookmarks come from its file in one message, and none goes into VS Code's state", async () => {
  control.state.config['agentTower.chat.openCodeNewConversationModel'] = 'fake/fake-small';
  const api = extension.activate(context);
  await api.test.registered;
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => { opened.push(uri); return true; };
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const tabOf = async (uri) => {
    const panel = control.panel();
    await provider.resolveCustomEditor(provider.openCustomDocument(uri), panel);
    panel.fromPage({ type: 'ready', bookmarks: [] });
    await settle(200);
    return panel;
  };
  await control.state.handlers['agentTower.chat.newConversation']();
  const uri = opened[opened.length - 1];
  const id = uri.path.slice(1).split('/')[0];
  let page = await tabOf(uri);
  const items = () => { const c = made.filter((x) => !x.disposed).pop(); return c ? c.state.items : []; };
  page.fromPage({ type: 'send', text: 'Say: the first reply' });
  await until(() => { const s = api.test.snapshot(id); return s && s.status === 'idle' && forkMarks.bookmarkable(items()).size >= 1; });
  page.fromPage({ type: 'send', text: 'Say: the second reply' });
  await until(() => { const s = api.test.snapshot(id); return s && s.status === 'idle' && forkMarks.bookmarkable(items()).size >= 2; });
  const replies = [...forkMarks.bookmarkable(items())];
  assert.strictEqual(replies.length, 2, 'two replies that can be bookmarked');
  page.fromPage({ type: 'bookmarks', ids: replies });
  await settle(100);
  assert.strictEqual((api.test.keptBookmarks(id) || []).length, 2, 'both kept in the conversation\'s file');

  page.dispose();
  await settle(100);
  const stateKeys = [...globalKept.keys(), ...workspaceKept.keys()].filter((k) => /bookmark/i.test(k));
  assert.deepStrictEqual(stateKeys, [], 'closing the last tab writes no bookmarks into VS Code\'s state');

  page = await tabOf(uri);
  await settle(300);
  assert.deepStrictEqual(marksTold(page), [{ type: 'marks', all: replies }], 'the reopened page is sent all of them in one message, and nothing more');
  page.fromPage({ type: 'bookmarks', ids: replies });
  await settle(100);
  assert.strictEqual((api.test.keptBookmarks(id) || []).length, 2, 'reported back, they are still two');
  page.dispose();
});
