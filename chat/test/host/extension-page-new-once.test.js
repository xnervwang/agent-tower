// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend: New session in a chat page's header (the page's /new)
 * asked for twice before the first new conversation has started, as by a double click, starts one conversation, not a
 * second that would open in front of the first and leave it empty; asked for once that one has started, it starts
 * another. The Command Palette's New OpenCode Conversation run twice starts two.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-page-new-once-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
/* No agent program is found, so no real Claude Code or Codex runs. */
process.env.PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'at-page-new-once-path-'));
const extension = require('../../index');
test.after(() => extension.deactivate());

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
const sessions = () => { try { return Object.keys(JSON.parse(fs.readFileSync(path.join(HOME, 'fake-backend.json'), 'utf8')).sessions); } catch (_) { return []; } };

test("a page's New session clicked again while its new conversation is starting does not start a second one; once that one has started, it starts another", async () => {
  control.state.config['agentTower.chat.model'] = 'fake/fake-large';
  extension.activate(context);
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
  await control.state.handlers['agentTower.chat.newOpenCodeConversation']();
  assert.strictEqual(opened.length, 1);
  const id = opened[0].slice('agenttowerchat-session:/'.length).split('/')[0];
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` })), panel);
  panel.fromPage({ type: 'ready' });

  /* Two clicks on New session, the second before the first has a tab. Both ask for theirs at once, so a second
     conversation would be made before the first's tab opens. */
  const before = sessions().length;
  panel.fromPage({ type: 'pageCommand', name: 'new' });
  panel.fromPage({ type: 'pageCommand', name: 'new' });
  assert.ok(await until(() => opened.length > 1), 'the new conversation opens');
  assert.deepStrictEqual([opened.length, sessions().length], [2, before + 1], 'one conversation is started for the two');

  /* A click once it has started: another. */
  panel.fromPage({ type: 'pageCommand', name: 'new' });
  assert.ok(await until(() => opened.length > 2), 'another opens');
  assert.deepStrictEqual([opened.length, sessions().length], [3, before + 2], 'two new conversations in all');
  assert.notStrictEqual(opened[2], opened[1]);

  /* The Command Palette's command run twice: two new conversations, each asked for on its own. */
  await Promise.all([control.state.handlers['agentTower.chat.newOpenCodeConversation'](), control.state.handlers['agentTower.chat.newOpenCodeConversation']()]);
  assert.deepStrictEqual([opened.length, sessions().length], [5, before + 4]);
});
