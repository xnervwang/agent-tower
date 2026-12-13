// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The extension's Archive Conversation command (src/host/archive-here.js): what the user is told when there is nothing
 * to archive or no Agent Plus to archive it, with OpenCode's stand-in as the only backend.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-archive-'));
process.env.AGENT_PLUS_CHAT_HOME = HOME;
process.env.AGENT_PLUS_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_PLUS_CHAT_TEST_CONTROL = '1';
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

test('Archive Conversation says why it archives nothing when no conversation is in front or Agent Plus cannot archive', async () => {
  const api = extension.activate(context, {});
  await api.test.registered;
  const run = control.state.handlers['agentPlus.chat.archiveConversation'];
  assert.strictEqual(typeof run, 'function', 'it is registered');
  assert.strictEqual(await run(), false, 'with no chat tab in front nothing is archived');
  assert.strictEqual(api.test.told().pop(), 'Not archived: there is no conversation in front to archive.');
  assert.strictEqual(await run('01a20000-0000-7000-8000-0000000a0002'), false, 'without Agent Plus nothing is archived');
  assert.strictEqual(api.test.told().pop(), 'Not archived: this Agent Plus cannot archive conversations.');
});
