// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* extension.js in a window whose OpenCode on PATH is 1.10.0, too old, with download.js's download() replaced so that
   nothing goes to the network. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-ext-dl-old-'));
/* Named as findOpenCode looks for it on this platform: on Windows it passes over an `opencode` without an extension. */
const OLD = path.join(HOME, 'old-bin', process.platform === 'win32' ? 'opencode.exe' : 'opencode');
fs.mkdirSync(path.dirname(OLD), { recursive: true });
fs.writeFileSync(OLD, '#!/bin/sh\n', { mode: 0o755 });
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(__dirname, 'missing-opencode-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_OLD_OPENCODE = OLD;
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const dl = require('../../src/opencode/download');
const extension = require('../../index');

const fetched = [];
dl.download = async (opts) => {
  fetched.push(opts);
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
const TOO_OLD = /OpenCode 1\.10\.0 is too old: Agent Tower needs 1\.19\.6 or later\./;
const RESTORED = 'ses_restoredOldTab001';
const CONFIGURED = 'ses_restoredOldTab002';
const conversation = (id, title) => ({ id, title, cwd: HOME, lastActiveAt: Date.now(), lastUserAt: 0, lastReplyAt: 0, model: 'fake/fake-small', events: [] });
fs.writeFileSync(path.join(HOME, 'fake-backend.json'), JSON.stringify({ sessions: { [RESTORED]: conversation(RESTORED, 'Restored tab'),
  [CONFIGURED]: conversation(CONFIGURED, 'Another restored tab') } }));
const panels = [];
const button = /<button id="failAction" type="button">Download OpenCode<\/button>/;

let api;
async function restore(id) {
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const tab = control.chatTab(id);
  control.setTabs([tab]);
  const panel = control.panel();
  panels.push(panel);
  await provider.resolveCustomEditor(provider.openCustomDocument(tab.input.uri), panel);
  return panel;
}

test('a too-old OpenCode: the list says so with its version and offers the download, and a new conversation says it is too old', async () => {
  api = extension.activate(context);
  await api.test.registered;
  const source = api.test.source;
  assert.strictEqual(await control.state.handlers['agentTower.chat.newConversation'](), false);
  const errors = control.state.said.filter((s) => s.kind === 'error');
  assert.strictEqual(errors.length, 1);
  assert.match(errors[0].message, TOO_OLD);
  assert.deepStrictEqual((await source.listSessions({ folders: [HOME] })).sessions, []);
  await settle();
  const notice = source.sessionsNotice();
  assert.ok(notice, 'the list has a note');
  assert.match(notice.text, TOO_OLD);
  assert.match(notice.text, /Or download it with the button here\.$/);
  assert.deepStrictEqual(notice.actions.map((a) => [a.label, a.command]), [['Download OpenCode', 'agentTower.chat.downloadOpenCode'], ['Show logs', 'agentTower.chat.showLogs']]);
  assert.strictEqual(control.state.said.filter((s) => /^OpenCode was not found\. Download/.test(s.message)).length, 0, 'no offer made for an OpenCode not found');
});

test('a restored tab says the OpenCode is too old and offers the download, unless the path setting names that OpenCode', async () => {
  const panel = await restore(RESTORED);
  assert.match(panel.webview.html, /could not be opened: OpenCode 1\.10\.0 is too old/);
  assert.match(panel.webview.html, button);
  assert.strictEqual(panel.webview.options.enableScripts, true);
  control.state.config['agentTower.chat.opencode.path'] = OLD;
  const other = await restore(CONFIGURED);
  assert.match(other.webview.html, /could not be opened: OpenCode 1\.10\.0 is too old/);
  assert.doesNotMatch(other.webview.html, button, 'a download is not used in place of the OpenCode the settings name');
  delete control.state.config['agentTower.chat.opencode.path'];
});

test('the download is used in place of the too-old OpenCode: the list reads, and the restored tab opens', async () => {
  const source = api.test.source;
  assert.strictEqual(await control.state.handlers['agentTower.chat.downloadOpenCode'](), true);
  assert.strictEqual(fetched.length, 1);
  assert.ok(await until(() => control.state.said.some((s) => s.message === 'OpenCode 2.4.1 is ready for new conversations.')), 'the downloaded copy is the one used');
  assert.ok(await until(async () => (await source.listSessions({ folders: [HOME] })).sessions.length === 2), 'the list reads OpenCode\'s conversations');
  assert.strictEqual(source.sessionsNotice(), null, 'no note left above the list');
  assert.ok(await until(() => api.test.snapshot(RESTORED) !== null && !/could not be opened/.test(panels[0].webview.html)), 'the restored tab opens its conversation');
});

test('another OpenCode in the path setting has the list read again at once; another OpenCode setting does not', async () => {
  const source = api.test.source;
  await settle(300);
  let changed = 0;
  const sub = source.onDidChangeSessions(() => { changed++; });
  control.setConfig('agentTower.chat.bedrock.region', 'us-west-2');
  await settle(300);
  assert.strictEqual(changed, 0);
  control.setConfig('agentTower.chat.opencode.path', OLD);
  assert.ok(await until(() => changed > 0, 1000), 'told to read again');
  sub.dispose();
});

test.after(() => {
  for (const p of panels) p.dispose();
  const d = extension.deactivate();
  return Promise.resolve(d).then(() => fs.rmSync(HOME, { recursive: true, force: true }));
});
