// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The extension's Archive Conversation and Set Goal... commands (src/host/archive-here.js, src/host/goal-set.js): what
 * the user is told when there is nothing to archive or no Agent Tower to archive it, and when there is no Codex
 * conversation to set a goal for, with OpenCode's stand-in as the only backend.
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
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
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

test('Archive Conversation and Set Goal... say why they change nothing when there is no conversation for them', async () => {
  const api = extension.activate(context, {});
  await api.test.registered;
  const run = control.state.handlers['agentTower.chat.archiveConversation'];
  assert.strictEqual(typeof run, 'function', 'it is registered');
  assert.strictEqual(await run(), false, 'with no chat tab in front nothing is archived');
  assert.strictEqual(api.test.told().pop(), 'Not archived: there is no conversation in front to archive.');
  assert.strictEqual(await run('01a20000-0000-7000-8000-0000000a0002'), false, 'without Agent Tower nothing is archived');
  assert.strictEqual(api.test.told().pop(), 'Not archived: this Agent Tower cannot archive conversations.');

  const set = control.state.handlers['agentTower.chat.setGoal'];
  assert.strictEqual(typeof set, 'function', 'Set Goal is registered');
  assert.strictEqual(await set(), false, 'with no chat tab in front no goal is set');
  assert.strictEqual(api.test.told().pop(), 'There is no Codex conversation in front to set a goal for.');
  assert.strictEqual(await set('01a20000-0000-7000-8000-0000000a0003', 'Make the tests pass'), false, 'nor while no Codex runs in this window');
  assert.strictEqual(api.test.told().pop(), 'Codex has not started in this window yet.');
  assert.strictEqual(await set('01a20000-0000-7000-8000-0000000a0003'), false, 'with no words it asks for none before Codex runs');
  assert.strictEqual(api.test.told().pop(), 'Codex has not started in this window yet.');
});
