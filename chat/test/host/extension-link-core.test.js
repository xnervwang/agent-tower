// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend and Agent Tower's core: a click on a link to an OpenCode
 * conversation that has no page in this window goes to the core's agentTower.openConversation, which opens it in the
 * window of its project (src/views.js openAnywhere), rather than opening it here; one that has a page here comes to the
 * front here.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');
const { within, WAIT_MS } = require('../hang-guard');

const ROOT = path.join(__dirname, '..', '..');
const { vscode, control } = fake.create();
fake.install(vscode);
process.env.AGENT_TOWER_CHAT_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-link-core-'));
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
test.after(() => within(Promise.resolve(extension.deactivate()), WAIT_MS, 'deactivate()'));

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
  globalStorageUri: vscode.Uri.file(path.join(process.env.AGENT_TOWER_CHAT_HOME, 'storage')),
  globalState: memento(new Map()),
  workspaceState: memento(new Map()),
  extension: { packageJSON: { version: '0.0.1' } },
};
const settle = (ms = 60) => new Promise((r) => setTimeout(r, ms));

test('with the core, a link to a conversation with no page here goes to agentTower.openConversation', async () => {
  const api = extension.activate(context, { core });
  await within(api.test.registered, WAIT_MS, 'the registration with the stand-in Agent Tower (api.test.registered)');
  const opened = [], asked = [];
  control.state.handlers['vscode.openWith'] = (uri) => { opened.push(uri.toString()); return true; };
  control.state.handlers['agentTower.openConversation'] = (target) => { asked.push(target); };
  const newConversation = () => within(control.state.handlers['agentTower.chat.newConversation'](), WAIT_MS, 'New Conversation (agentTower.chat.newConversation)');
  await newConversation();
  await newConversation();
  const idOf = (u) => u.slice('agenttowerchat-session:/'.length).split('/')[0];
  const [a, b] = opened.map(idOf);
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const panel = control.panel();
  await within(provider.resolveCustomEditor(provider.openCustomDocument(vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${a}` })), panel), WAIT_MS,
    "the first conversation's chat tab, opening (resolveCustomEditor)");
  panel.fromPage({ type: 'ready' });
  await settle(80);

  const before = opened.length;
  panel.fromPage({ type: 'openConversation', sourceId: 'opencode', sessionId: b });
  await settle();
  assert.deepStrictEqual([opened.slice(before), asked.map((t) => t.sessionId)], [[], [b]],
    'the core is asked to open it, and no tab of it opens here');
  const shown = panel.revealed;
  panel.fromPage({ type: 'openConversation', sourceId: 'opencode', sessionId: a });
  await settle();
  assert.deepStrictEqual([panel.revealed, asked.length], [shown + 1, 1], 'one with a page here comes to the front here, without the core');
  extension.deactivate();
});
