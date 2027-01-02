// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* extension.js in a window with no OpenCode, with download.js's download() replaced so that nothing goes to the
   network. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-ext-dl-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(__dirname, 'missing-opencode-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const dl = require('../../src/opencode/download');
const extension = require('../../index');

const fetched = [];
dl.download = async (opts) => {
  fetched.push(opts);
  opts.onProgress(1, 2);
  opts.onProgress(2, 2);
  fs.mkdirSync(dl.home(), { recursive: true });
  fs.writeFileSync(dl.executable(), '#!/bin/sh\n', { mode: 0o755 });
  return { ok: true, path: dl.executable(), said: `OpenCode 2.4.1 is in ${dl.home()}.` };
};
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
const RESTORED = 'ses_restoredTab0001';
fs.writeFileSync(path.join(HOME, 'fake-backend.json'), JSON.stringify({ sessions: { [RESTORED]: { id: RESTORED, title: 'Restored tab', cwd: HOME,
  lastActiveAt: Date.now(), lastUserAt: 0, lastReplyAt: 0, model: 'fake/fake-small', events: [] } } }));
let restored = null;

let api;
test('no OpenCode: with OpenCode the agent of new conversations the list says how to install it at once; a new conversation asks in a dialog that offers the download, the only thing said', async () => {
  control.state.answers.push([OFFER, undefined]);
  api = extension.activate(context);
  await api.test.registered;
  const source = api.test.source;
  assert.deepStrictEqual((await source.listSessions({ folders: [HOME] })).sessions, []);
  await settle();
  const early = source.sessionsNotice();
  assert.match((early && early.text) || '', /^OpenCode was not found\. Download it with the button here/,
    'agentTower.chat.engine names OpenCode here: a list read in the background says it is missing (src/host/opencode-wanted.js)');
  assert.strictEqual(control.state.said.filter((s) => s.message.startsWith(OFFER)).length, 0, 'and offers no download');
  assert.strictEqual(await control.state.handlers['agentTower.chat.newConversation'](), false);
  await source.listSessions({ folders: [HOME] });
  await settle();
  const notice = source.sessionsNotice();
  assert.ok(notice, 'once one has been asked for, the list says OpenCode is missing');
  assert.match(notice.text, /^OpenCode was not found\. Download it with the button here/);
  assert.deepStrictEqual(notice.actions.map((a) => [a.label, a.command]), [['Download OpenCode', 'agentTower.chat.downloadOpenCode'], ['Show logs', 'agentTower.chat.showLogs']]);
  /* The dialog of an agent not installed (src/host/agent-install.js) has the download among its buttons. */
  const dialogs = () => control.state.said.filter((s) => s.message === 'OpenCode is not installed.');
  assert.strictEqual(dialogs().length, 1);
  assert.deepStrictEqual(dialogs()[0].buttons, ['Download OpenCode', 'Installed, Check Again', 'Copy Install Command', 'How to Install']);
  assert.strictEqual(control.state.said.filter((s) => s.message.startsWith(OFFER)).length, 0, 'no notification offers it besides');
  const notFound = () => control.state.said.filter((s) => s.kind === 'error' && s.message.startsWith('OpenCode was not found.'));
  assert.strictEqual(notFound().length, 0, 'nothing was started to fail');
  assert.strictEqual(api.test.downloadOffered(), false);
  assert.strictEqual(await control.state.handlers['agentTower.chat.newConversation'](), false);
  assert.deepStrictEqual([dialogs().length, notFound().length], [2, 0], 'the next start asks again');
  assert.deepStrictEqual(fetched, [], 'dismissed: nothing fetched');
  assert.notStrictEqual(control.state.context['agentTower.chat.canRename'], true, 'no Rename entries without OpenCode');
});

test('a restored tab of an OpenCode conversation says OpenCode was not found', async () => {
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const tab = control.chatTab(RESTORED);
  control.setTabs([tab]);
  restored = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(tab.input.uri), restored);
  assert.match(restored.webview.html, /could not be opened: OpenCode was not found/);
  assert.match(restored.webview.html, /<button id="failAction" type="button">Download OpenCode<\/button>/, 'with a button that downloads OpenCode');
  assert.ok(!restored.webview.html.includes('Or run'), 'and no sentence naming the download command');
  assert.strictEqual(restored.webview.options.enableScripts, true);
});

test('the command downloads OpenCode, and the list and a new conversation work without a reload', async () => {
  const source = api.test.source;
  let changed = 0;
  source.onDidChangeSessions(() => { changed++; });
  assert.strictEqual(await control.state.handlers['agentTower.chat.downloadOpenCode'](), true);
  assert.strictEqual(fetched.length, 1);
  assert.strictEqual(fetched[0].userAgent, 'agent-tower', 'the request\'s user agent is the package name');
  assert.ok(control.state.progress.some((p) => p.cancellable === true && /^Downloading OpenCode 2\.4\.1 from GitHub \(\d+ MB\)$/.test(p.title)), JSON.stringify(control.state.progress));
  assert.ok(await until(() => changed > 0), 'the list is told to read again');
  assert.deepStrictEqual((await source.listSessions({ folders: [HOME] })).sessions.map((r) => r.sessionId), [RESTORED], 'the list reads OpenCode\'s conversations');
  assert.strictEqual(source.sessionsNotice(), null, 'no note left above the list');
  assert.ok(control.state.said.some((s) => s.message === 'OpenCode 2.4.1 is ready for new conversations.'));
  assert.ok(await until(() => control.state.context['agentTower.chat.canRename'] === true), 'the Rename entries come back');
  assert.strictEqual(await control.state.handlers['agentTower.chat.newConversation'](), true);
  assert.ok(control.state.commands.some((c) => c[0] === 'vscode.openWith'), 'its chat tab opens');
  assert.strictEqual(control.state.said.filter((s) => s.message.startsWith(OFFER)).length, 1, 'no second offer');
  assert.ok(await until(() => api.test.snapshot(RESTORED) !== null && !/could not be opened|Opening this conversation/.test(restored.webview.html)), 'the restored tab that found no OpenCode opens its conversation');
  assert.doesNotMatch(restored.webview.html, /could not be opened/);
});

test('the download command is left out of the Command Palette: Download OpenCode in the notice, the dialog and the Conversations sidebar\'s OpenCode note runs it', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
  assert.deepStrictEqual(pkg.contributes.commands.find((c) => c.command === 'agentTower.chat.downloadOpenCode'),
    { command: 'agentTower.chat.downloadOpenCode', title: 'Download OpenCode 2.4.1', category: 'Agent Tower' });
  assert.deepStrictEqual(pkg.contributes.menus.commandPalette.find((c) => c.command === 'agentTower.chat.downloadOpenCode'),
    { command: 'agentTower.chat.downloadOpenCode', when: 'false' });
  assert.strictEqual(pkg.contributes.commands.find((c) => c.command === 'agentTower.chat.downloadOpenCode').title.endsWith(dl.VERSION), true);
});

test.after(() => {
  /* The restored tab's conversation goes with its tab. */
  if (restored) restored.dispose();
  const d = extension.deactivate();
  return Promise.resolve(d).then(() => fs.rmSync(HOME, { recursive: true, force: true }));
});
