// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The extension's Pause, Resume and Clear Goal commands (src/host/engine-source.js changeGoal): what the user is told
 * when there is no Codex conversation to change, with OpenCode's stand-in as the only backend.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-goal-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
/* A check that fails before its own deactivate() would leave OpenCode's stand-in and the timers running. */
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

test('the goal commands say why they change nothing when no Codex conversation is there to change', async () => {
  const api = extension.activate(context, {});
  await api.test.registered;
  for (const name of ['pauseGoal', 'resumeGoal', 'clearGoal']) assert.strictEqual(typeof control.state.handlers[`agentTower.chat.${name}`], 'function', `${name} is registered`);

  assert.strictEqual(await control.state.handlers['agentTower.chat.pauseGoal'](), false, 'with no chat tab in front nothing is paused');
  assert.strictEqual(api.test.told().pop(), 'There is no Codex conversation in front to change the goal of.');

  assert.strictEqual(await control.state.handlers['agentTower.chat.clearGoal']('01a20000-0000-7000-8000-0000000d0001'), false,
    'a conversation named while no Codex runs in this window is not changed');
  assert.strictEqual(api.test.told().pop(), 'Codex has not started in this window yet.');
});
