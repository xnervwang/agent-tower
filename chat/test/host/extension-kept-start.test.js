// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * extension.js in a window with no codex: a supervisor's new Codex conversation (the Codex source's 'create' with
 * `first`, as src/supervisors/window.js asks for one) is not started; a notification says Codex is not installed, with
 * Install Codex, whose dialog finds codex once a channel names the stand-in app-server (test/fake-codex-app-server.js).
 * The conversation is then started with no tab, as asked, its first message goes to it through the core's deliver(),
 * and the supervisor gets one notice that Codex was installed, the conversation is open and the message reached it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-ext-kept-start-'));
const BIN = path.join(HOME, 'bin');
fs.mkdirSync(BIN);
process.env.PATH = BIN;
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
const CODEX_HOME = path.join(HOME, 'codex');
fs.mkdirSync(CODEX_HOME);
process.env.CODEX_HOME = CODEX_HOME;
delete process.env.CLAUDE_CONFIG_DIR;
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
test.after(() => Promise.resolve(extension.deactivate()).then(() => fs.rmSync(HOME, { recursive: true, force: true })));

const SUP = { sourceId: 'claude-code', sessionId: '0b0e3c4c-1d1e-4f6a-9b1b-2b8f3c4d5e6f' };
const delivered = [];
const core = {
  version: '1.20.0',
  features: [],
  sources: [],
  registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
  deliver: async (target) => { delivered.push(target); return { outcome: 'submitted', reason: '' }; },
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
const until = async (fn, ms = 20000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};

test("a supervisor's conversation of an agent not installed starts with its first message once installed, and the supervisor is told once", async () => {
  const api = extension.activate(context, { core });
  await api.test.registered;
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(HOME), name: 'home', index: 0 }];
  const codex = await until(() => core.sources.find((s) => s.id === 'codex'));
  assert.ok(codex, 'the Codex source is registered');
  /* The notification's Install Codex is chosen; the dialog it brings up is answered Installed, Check Again once a
     channel names the stand-in codex, as after the user installed it. */
  let answer;
  const dialogAnswer = new Promise((r) => { answer = r; });
  control.state.answers.push(['so the conversation a supervisor asked for has not started', 'Install Codex'], ['Codex is not installed.', dialogAnswer]);
  const r = await codex.runSessionAction('create', [], { where: 'tab', unshown: true, first: { text: 'Fix the parser.', supervisor: SUP } });
  assert.deepStrictEqual(r.results.map((x) => [x.sessionId, x.outcome]), [['', 'done']], 'answered at once with no id, so the supervisor learns it is not known');
  const note = await until(() => control.state.said.find((s) => /so the conversation a supervisor asked for has not started/.test(s.message)));
  assert.ok(note && note.kind === 'error' && JSON.stringify(note.buttons) === JSON.stringify(['Install Codex']), 'a notification says Codex is not installed, with Install Codex');
  assert.ok(await until(() => control.state.said.some((s) => s.message === 'Codex is not installed.')), 'Install Codex brings up the dialog');
  assert.strictEqual(delivered.length, 0, 'nothing is delivered before Codex is found');
  control.state.config['agentTower.chat.codex.channels'] = [{ name: 'Test', program: process.execPath, args: [path.join(REPO, 'test', 'fake-codex-app-server.js')], env: { CODEX_HOME } }];
  answer('Installed, Check Again');
  assert.ok(await until(() => delivered.length >= 2, 30000), 'the conversation starts, then the supervisor is told');
  const [first, notice] = delivered;
  assert.deepStrictEqual([first.sourceId, first.text], ['codex', 'Fix the parser.'], 'the first message goes to the new Codex conversation');
  assert.ok(typeof first.sessionId === 'string' && first.sessionId, first.sessionId);
  assert.deepStrictEqual([notice.sourceId, notice.sessionId], [SUP.sourceId, SUP.sessionId], 'the notice goes to the supervisor');
  assert.ok(notice.text.startsWith(`Supervisor notice from Agent Tower, not a message from the user: Codex was installed, and the conversation you asked for is open (codex:${first.sessionId}). Your first message was delivered to it.`), notice.text);
  await new Promise((r2) => setTimeout(r2, 200));
  assert.strictEqual(delivered.length, 2, 'once');
});
