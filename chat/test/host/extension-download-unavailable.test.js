// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* extension.js in a window with no OpenCode, on a machine for which no OpenCode download is published. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-ext-dl-none-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(__dirname, 'missing-opencode-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const dl = require('../../src/opencode/download');
dl.available = () => false;
dl.download = async () => { throw new Error('nothing is downloaded on this machine'); };
const extension = require('../../index');

const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')),
  extension: { packageJSON: { version: '0.0.1' } },
};

test('with no download for this machine, starting an OpenCode conversation says OpenCode was not found, with no download offer', async () => {
  const api = extension.activate(context);
  await api.test.registered;
  assert.strictEqual(await control.state.handlers['agentTower.chat.newConversation'](), false);
  const errors = control.state.said.filter((s) => s.kind === 'error' && s.message.startsWith('OpenCode was not found.'));
  assert.strictEqual(errors.length, 1);
  assert.ok(!/Download OpenCode/.test(errors[0].message), 'the message names no download command');
  assert.strictEqual(control.state.said.filter((s) => /^OpenCode was not found\. Download OpenCode/.test(s.message)).length, 0, 'no download is offered');
  assert.strictEqual(api.test.downloadOffered(), false);
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const tab = control.chatTab('ses_restoredTab0002');
  control.setTabs([tab]);
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(tab.input.uri), panel);
  assert.match(panel.webview.html, /could not be opened: OpenCode was not found/);
  assert.ok(!/<button/.test(panel.webview.html), 'a restored tab that found no OpenCode has no download button');
  panel.dispose();
});

test.after(() => {
  const d = extension.deactivate();
  return Promise.resolve(d).then(() => fs.rmSync(HOME, { recursive: true, force: true }));
});
