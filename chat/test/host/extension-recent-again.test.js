// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The latest conversations under an empty page's wordmark (chat-panel.js postRecent), through extension.js with a fake
 * engine: a page left open and empty lists a conversation made after it opened once the folder's conversations change,
 * as Claude Code's panel lists it at once, and a page with a conversation in it is not given the list again.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-recent-again-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(__dirname, 'fork-copy-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
process.env.AGENT_TOWER_CHAT_FAKE_DEMO = '1';
process.env.AGENT_TOWER_CHAT_FAKE_PLAIN = '1';
const extension = require('../../index');
test.after(() => extension.deactivate());

const core = {
  version: '1.27.0',
  features: [],
  sources: [],
  registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
};
const memo = new Map();
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')),
  globalState: { get: (k, d) => (memo.has(k) ? memo.get(k) : d), update: async (k, v) => { memo.set(k, v); } },
  extension: { packageJSON: { version: '0.0.1' } },
};
const until = async (f, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 20)); } };
const recents = (panel) => panel.webview.posted.filter((m) => m.type === 'recent').map((m) => m.items.map((it) => it.id));

test('an empty page left open lists a conversation made since it opened, and a page with a conversation in it is not given the list again', async () => {
  control.state.config['agentTower.chat.openCodeNewConversationModel'] = 'fake/fake-small';
  const api = extension.activate(context, { core });
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
  const idOf = (uri) => uri.slice('agenttowerchat-session:/'.length).split('/')[0];
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const open = async (sid) => {
    const p = control.panel();
    await provider.resolveCustomEditor(provider.openCustomDocument(vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${sid}` })), p);
    p.fromPage({ type: 'ready' });
    return p;
  };

  await control.state.handlers['agentTower.chat.newConversation']();
  const empty = idOf(opened[opened.length - 1]);
  const page = await open(empty);
  await until(() => recents(page).length > 0);
  assert.deepStrictEqual(recents(page), [[]], 'the empty page opens with no other conversation to list');

  await control.state.handlers['agentTower.chat.newConversation']();
  const other = idOf(opened[opened.length - 1]);
  const busy = await open(other);
  await until(() => recents(busy).length > 0);
  busy.fromPage({ type: 'send', text: 'Say: hello' });
  await until(() => api.test.snapshot(other) && api.test.snapshot(other).status === 'idle' && Number(api.test.snapshot(other).lastUserAt) > 0);
  const listed = await until(() => recents(page).some((ids) => ids.includes(other)));
  assert.ok(listed, `the page still empty lists the conversation made since it opened: ${JSON.stringify(recents(page))}`);
  await new Promise((r) => setTimeout(r, 600));
  assert.deepStrictEqual(recents(busy).length, 1, 'the page with a conversation in it was given the list once, when it was ready');
  extension.deactivate();
});
