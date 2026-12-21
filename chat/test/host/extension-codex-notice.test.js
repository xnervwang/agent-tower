// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The extension's Codex source in a window where Codex is not installed: no codex on PATH and no Codex extension in the
 * home folder. The session list says so only once a Codex conversation has been started here (src/host/engine-source.js
 * sessionsNotice).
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-codex-notice-'));
const BIN = path.join(HOME, 'bin');
fs.mkdirSync(BIN);
/* The Codex engine looks for its program on PATH and in the Codex extension under the home folder. */
process.env.PATH = BIN;
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
delete process.env.CODEX_HOME;
delete process.env.CLAUDE_CONFIG_DIR;
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
/* A check that fails before its own deactivate() would leave OpenCode's stand-in and the timers running. */
test.after(() => extension.deactivate());

const core = {
  version: '1.20.0',
  features: [],
  sources: [],
  registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
};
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
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};

test('no Codex: the session list says nothing of it until a Codex conversation is started here, then how to install it', async () => {
  const api = extension.activate(context, { core });
  await api.test.registered;
  const codex = await until(() => core.sources.find((s) => s.id === 'codex'));
  assert.ok(codex, 'the Codex source is registered');
  assert.ok(codex.features.includes('sessionsNotice'), 'with a row above the list');
  let told = 0;
  codex.onDidChangeSessionsNotice(() => told++);
  assert.deepStrictEqual((await codex.listSessions({ folders: [HOME] })).sessions, []);
  assert.strictEqual(codex.sessionsNotice(), null, 'a list read in the background says nothing of Codex');
  assert.strictEqual(told, 0);

  /* With a folder open, as a Codex conversation is started with none only to be refused for want of one. */
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(HOME), name: 'home', index: 0 }];
  await codex.runSessionAction('create', [], { where: 'tab' });
  assert.ok(control.state.said.some((s) => /^Codex is not installed/.test(s.message)), 'starting one fails, saying why');
  const notice = await until(() => codex.sessionsNotice());
  assert.ok(notice, 'and then the list says Codex was not found');
  assert.match(notice.text, /^Codex was not found\. Install it with the button here, or install OpenAI's Codex extension/);
  assert.deepStrictEqual(notice.actions.map((a) => [a.label, a.command, a.arguments]),
    [['Install Codex', 'agentTower.installAgent', ['codex']], ['Open Settings', 'workbench.action.openSettings', ['agentTower.chat.codex.channels']]]);
  assert.ok(told >= 1, 'and tells the list');
  const opencode = core.sources.find((s) => s.id !== 'codex' && s.id !== 'claude-code');
  assert.ok(!opencode || opencode.sessionsNotice() === null, 'OpenCode, which was not used, says nothing');
});
