// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend: the model picked at an OpenCode conversation's first
 * message is the one later new OpenCode conversations start with, without asking, and at agentTower.chat.engine auto it
 * is kept out of agentTower.chat.model, which would make New Conversation start OpenCode; at engine opencode it goes in
 * the setting, as in OpenCode Agent Plus. When OpenCode no longer lists the saved model, the user is asked again.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-oc-first-model-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
/* No agent program is found, so no real Claude Code or Codex runs. */
process.env.PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'at-oc-first-model-path-'));
const { KEPT_KEY } = require('../../src/host/models');
const extension = require('../../index');
test.after(() => extension.deactivate());

const memo = new Map();
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')),
  globalState: { get: (k, d) => (memo.has(k) ? memo.get(k) : d), update: async (k, v) => { memo.set(k, v); } },
  extension: { packageJSON: { version: '0.0.1' } },
};
const until = async (f, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 20)); } };
const readDb = () => { try { return JSON.parse(fs.readFileSync(path.join(HOME, 'fake-backend.json'), 'utf8')); } catch (_) { return { sessions: {} }; } };
const sent = (id, text) => (readDb().sessions[id] || { events: [] }).events.some((e) => e.type === 'userMessage' && e.text === text);
const modelWrites = () => control.state.configWrites.filter((w) => w[0] === 'agentTower.chat.model');
const asked = () => control.state.picks.filter((p) => p.opts && p.opts.title === 'Choose a model').length;

test("the first message's model is kept for later OpenCode conversations, in the setting only at engine opencode", async () => {
  control.state.config['agentTower.chat.engine'] = 'auto';
  delete control.state.config['agentTower.chat.model'];
  extension.activate(context);
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  /* New OpenCode Conversation, its page opened, and `text` sent from it. */
  const converse = async (text) => {
    const from = opened.length;
    await control.state.handlers['agentTower.chat.newOpenCodeConversation']();
    assert.strictEqual(opened.length, from + 1, 'one conversation is started');
    const id = opened[from].slice('agenttowerchat-session:/'.length).split('/')[0];
    const panel = control.panel();
    await provider.resolveCustomEditor(provider.openCustomDocument(vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` })), panel);
    panel.fromPage({ type: 'ready' });
    panel.fromPage({ type: 'send', text });
    assert.ok(await until(() => sent(id, text)), `${text} was sent`);
    return id;
  };
  const pickNamed = (full) => { control.state.pickAnswer = (list) => list.find((i) => i.model && i.description === full); };

  pickNamed('fake/fake-large');
  const first = await converse('Say: one');
  assert.strictEqual(asked(), 1, 'the first message asks for a model');
  assert.deepStrictEqual(modelWrites(), [], 'at engine auto agentTower.chat.model is not written');
  assert.strictEqual(((memo.get(KEPT_KEY) || [])[0] || {}).model, 'fake/fake-large', 'the first of Recent models');
  assert.strictEqual(readDb().sessions[first].model, 'fake/fake-large');

  control.state.pickAnswer = () => { throw new Error('must not ask'); };
  const second = await converse('Say: two');
  assert.strictEqual(asked(), 1, 'the next new OpenCode conversation does not ask');
  assert.strictEqual(readDb().sessions[second].model, 'fake/fake-large', 'it starts on the model picked before');
  assert.deepStrictEqual(modelWrites(), []);

  /* A saved model OpenCode no longer lists: the first message asks, and at engine opencode the pick goes in the
     setting. */
  memo.set(KEPT_KEY, [{ model: 'gone/model', effort: '' }]);
  control.state.config['agentTower.chat.engine'] = 'opencode';
  pickNamed('fake/fake-small');
  const third = await converse('Say: three');
  assert.strictEqual(asked(), 2, 'the saved model is not listed, so the user is asked again');
  assert.deepStrictEqual(modelWrites(), [['agentTower.chat.model', 'fake/fake-small', vscode.ConfigurationTarget.Global]], 'at engine opencode the setting has it');
  assert.strictEqual(readDb().sessions[third].model, 'fake/fake-small');
});
