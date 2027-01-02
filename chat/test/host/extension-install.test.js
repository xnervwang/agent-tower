// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* extension.js in a window where OpenCode is installed from a terminal while the window runs, into the folder on PATH
   as npm install -g puts it there: first there is none, then one too old, then a newer one in its place. The window is
   not reloaded, and the conversations run in it (agentTower.chat.runInBackground off). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-ext-install-'));
/* npm's folder of programs, which is on PATH before anything is installed in it. */
const BIN = path.join(HOME, 'npm', 'bin');
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(__dirname, 'installed-opencode-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_OPENCODE_DIR = BIN;
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const { STEPS } = require('../../src/host/agent-install');
const extension = require('../../index');

/* The program needs a POSIX shell; on Windows npm puts an opencode.exe there, which a test cannot make. */
const POSIX = { skip: process.platform === 'win32' && 'the stand-in for OpenCode is a shell script' };

/* As npm install -g does: the package's program in a folder of its own, then the link in BIN pointing at it, swapped in
   in one step. `ago` is how many seconds before now it was installed. */
function install(version, ago) {
  const pkg = path.join(HOME, 'npm', 'lib', version);
  fs.mkdirSync(pkg, { recursive: true });
  const program = path.join(pkg, 'opencode');
  fs.writeFileSync(program, `#!/bin/sh\necho ${version}\n`, { mode: 0o755 });
  const at = Date.now() / 1000 - ago;
  fs.utimesSync(program, at, at);
  fs.mkdirSync(BIN, { recursive: true });
  const link = path.join(BIN, 'opencode');
  fs.symlinkSync(program, `${link}.new`);
  fs.renameSync(`${link}.new`, link);
}

const settle = (ms = 50) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 3000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await settle(20); } };
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')),
  extension: { packageJSON: { version: '0.0.1' } },
};
const OFFER = 'OpenCode was not found. Download OpenCode 2.4.1 from GitHub (';
/* A conversation whose tab VS Code restores while there is no OpenCode to open it with. */
const RESTORED = 'ses_restoredTab0002';
fs.writeFileSync(path.join(HOME, 'fake-backend.json'), JSON.stringify({ sessions: { [RESTORED]: { id: RESTORED, title: 'Restored tab', cwd: HOME,
  lastActiveAt: Date.now(), lastUserAt: 0, lastReplyAt: 0, model: 'fake/fake-small', events: [] } } }));
let restored = null;
let api;
/* What the window said since `from`, of `kind`. */
const saidSince = (from, kind) => control.state.said.slice(from).filter((s) => s.kind === kind).map((s) => s.message);
const testConnection = async () => {
  const from = control.state.said.length;
  await control.state.handlers['agentTower.chat.testConnection']();
  return control.state.said.slice(from);
};

test('no OpenCode: a new conversation says it is not installed; Test OpenCode Connection, the list and a restored tab say it was not found', POSIX, async () => {
  control.state.answers.push([OFFER, undefined]);
  api = extension.activate(context);
  await api.test.registered;
  const source = api.test.source;
  assert.strictEqual(await control.state.handlers['agentTower.chat.newConversation'](), false);
  const from = control.state.said.length;
  assert.strictEqual(await control.state.handlers['agentTower.chat.newConversation'](), false);
  /* A new conversation asks in the dialog of an agent not installed (src/host/agent-install.js), each time. */
  const second = control.state.said.slice(from);
  assert.ok(second.length === 1 && second[0].message === 'OpenCode is not installed.' && second[0].options.modal === true, JSON.stringify(second));
  assert.ok(second[0].options.detail.endsWith(`\n\n${STEPS.opencode.posix}\n\nThen choose "Installed, Check Again".`) && !/reload/i.test(second[0].options.detail),
    'the second start says how to install it, and no reload');
  const tested = await testConnection();
  assert.ok(tested.length === 1 && tested[0].kind === 'error' && tested[0].message.startsWith('OpenCode was not found.'), JSON.stringify(tested));
  assert.ok(tested[0].message.includes(', then try again.') && !/reload/i.test(tested[0].message), 'nor does Test OpenCode Connection');
  assert.deepStrictEqual((await source.listSessions({ folders: [HOME] })).sessions, []);
  assert.match(source.sessionsNotice().text, /^OpenCode was not found\. Download it with the button here, or /);
  assert.doesNotMatch(source.sessionsNotice().text, /reload/i, 'nor does the list');
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const tab = control.chatTab(RESTORED);
  control.setTabs([tab]);
  restored = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(tab.input.uri), restored);
  assert.match(restored.webview.html, /could not be opened: OpenCode was not found/);
  assert.ok(restored.webview.html.includes(', then try again.') && !/reload/i.test(restored.webview.html), 'nor does the tab');
});

test('one too old installed meanwhile is the one found at once: the list and a new conversation say it is too old', POSIX, async () => {
  const source = api.test.source;
  install('1.10.0', 120);
  assert.deepStrictEqual((await source.listSessions({ folders: [HOME] })).sessions, []);
  assert.match(source.sessionsNotice().text, /^OpenCode 1\.10\.0 is too old: Agent Tower needs 1\.19\.6 or later\. Update it with npm install -g opencode-ai@latest\.( |$)/);
  assert.doesNotMatch(source.sessionsNotice().text, /reload/i);
  const from = control.state.said.length;
  assert.strictEqual(await control.state.handlers['agentTower.chat.newConversation'](), false);
  const said = saidSince(from, 'error');
  assert.ok(said.length === 1 && said[0].includes('OpenCode 1.10.0 is too old') && !/reload/i.test(said[0]), JSON.stringify(said));
});

test('updated in its place, the new one is used at once: the list, Test OpenCode Connection, a new conversation and the restored tab opened from the list', POSIX, async () => {
  const source = api.test.source;
  install('2.4.1', 60);
  assert.deepStrictEqual((await source.listSessions({ folders: [HOME] })).sessions.map((r) => r.sessionId), [RESTORED], 'the list reads OpenCode\'s conversations');
  assert.strictEqual(source.sessionsNotice(), null, 'no note left above the list');
  const tested = await testConnection();
  assert.ok(tested.length >= 1 && tested[0].kind !== 'error' && tested[0].message.startsWith('OpenCode 2.4.1 '), JSON.stringify(tested));
  assert.ok(await until(() => control.state.context['agentTower.chat.canRename'] === true), 'the Rename entries come with OpenCode 2');
  assert.strictEqual(await control.state.handlers['agentTower.chat.newConversation'](), true);
  assert.ok(control.state.commands.some((c) => c[0] === 'vscode.openWith'), 'its chat tab opens');
  const r = await source.runSessionAction('open', [RESTORED], { where: 'tab' });
  assert.deepStrictEqual(r.results.map((x) => x.outcome), ['done'], JSON.stringify(r));
  assert.ok(await until(() => api.test.snapshot(RESTORED) !== null && !/could not be opened|Opening this conversation/.test(restored.webview.html)),
    'the restored tab that found no OpenCode opens its conversation once it is picked in the list');
});

test.after(() => {
  if (restored) restored.dispose();
  const d = extension.deactivate();
  return Promise.resolve(d).then(() => fs.rmSync(HOME, { recursive: true, force: true }));
});
