// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend: Open Conversation run with an argument that names no
 * conversation (null, an empty id, an object without one) answers false at once, as a command another extension or a
 * test runs with the id it has; run with no argument, from the Command Palette, it shows the pick, which waits for the
 * user.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-open-arg-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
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

test('Open Conversation with an argument naming no conversation answers at once; with none it shows the pick', async () => {
  control.state.config['agentTower.chat.openCodeNewConversationModel'] = 'fake/fake-small';
  const api = extension.activate(context, { core });
  await api.test.registered;
  const source = core.sources[0];
  control.state.handlers['vscode.openWith'] = () => true;
  const made = await source.runSessionAction('create', [], { where: 'tab' });
  assert.strictEqual(made.results[0].outcome, 'done', 'a conversation of the folder is there to pick');
  /* A pick the user never answers, as a quick pick left open. */
  control.state.pickAnswer = () => new Promise(() => {});
  const run = control.state.handlers['agentTower.chat.openConversation'];
  assert.strictEqual(typeof run, 'function');
  const before = control.state.picks.length;
  for (const arg of [null, '', {}, { id: '' }]) assert.strictEqual(run(arg), false, `${JSON.stringify(arg)} names no conversation, and the command answers false`);
  const palette = run();
  assert.ok(palette && typeof palette.then === 'function', 'run with no argument, it goes to the pick');
  assert.ok(await until(() => control.state.picks.length > before), 'and shows it');
  assert.strictEqual(control.state.picks.length, before + 1, 'only that run showed a pick');
});
