// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend, the first start after OpenCode Agent Plus: its model
 * (opencodeAgentPlus.model) is carried over as the OpenCode model new OpenCode conversations start with
 * (src/host/plus-settings.js), and agentTower.chat.model is not written. So at agentTower.chat.engine auto New
 * Conversation starts the agent it started before, here Claude Code, whose channel names a program, and a new OpenCode
 * conversation starts on the carried model without asking for one.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-oc-plus-model-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
/* No agent program is on PATH, so no real Claude Code or Codex runs; the Claude Code channel names one, which makes
   Claude Code the agent auto finds first (src/host/new-engine.js), and is never started here. */
process.env.PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'at-oc-plus-model-path-'));
control.state.config['agentTower.chat.claude.channels'] = [{ name: 'Test', program: path.join(HOME, 'no-claude') }];
control.state.config['agentTower.chat.engine'] = 'auto';
control.state.config['opencodeAgentPlus.model'] = 'fake/fake-large';
/* This extension as VS Code lists it, whose package.json gives the carrying over the settings' types (plus-settings.js
   propsOf); it has no agentTower interface yet while it activates. And the settings as VS Code's inspect() gives what
   the user set, which the carrying over reads; the fake holds the user's settings alone. */
control.state.extensions.set('xnervwang.agent-tower', { id: 'xnervwang.agent-tower', isActive: true,
  packageJSON: JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8')) });
const getConfiguration = vscode.workspace.getConfiguration;
vscode.workspace.getConfiguration = (section) => ({ ...getConfiguration(section),
  inspect: (k) => { const key = section ? `${section}.${k}` : k; return { key, globalValue: control.state.config[key] }; } });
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

test("OpenCode Agent Plus's model is carried over for new OpenCode conversations alone: New Conversation keeps its agent", async () => {
  extension.activate(context);
  assert.strictEqual(await until(() => memo.get(KEPT_KEY)), 'fake/fake-large', 'carried over at activation as the OpenCode model picked last');
  assert.deepStrictEqual(control.state.configWrites.filter((w) => w[0] === 'agentTower.chat.model'), [], 'agentTower.chat.model is not written');
  assert.strictEqual(control.state.config['agentTower.chat.model'], undefined);

  /* New Conversation: at auto, the agent found first, as before the carrying over. */
  const from = control.state.progress.length;
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
  await control.state.handlers['agentTower.chat.newConversation']();
  const title = control.state.progress.slice(from).map((o) => String(o.title || '')).find((t) => /^Starting a new /.test(t)) || '';
  assert.deepStrictEqual([title, control.state.context['agentTower.chat.newEngine']], ['Starting a new Claude Code conversation', 'claude'],
    'New Conversation starts Claude Code, not OpenCode');

  /* New OpenCode Conversation: on the carried model, its first message asking for none. */
  control.state.pickAnswer = () => { throw new Error('must not ask'); };
  const before = opened.length;
  await control.state.handlers['agentTower.chat.newOpenCodeConversation']();
  assert.strictEqual(opened.length, before + 1, 'one conversation is started');
  const id = opened[before].slice('agenttowerchat-session:/'.length).split('/')[0];
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` })), panel);
  panel.fromPage({ type: 'ready' });
  panel.fromPage({ type: 'send', text: 'Say: carried' });
  assert.ok(await until(() => sent(id, 'Say: carried')), 'the message was sent');
  assert.strictEqual(control.state.picks.filter((p) => p.opts && p.opts.title === 'Choose a model').length, 0, 'no model is asked for');
  assert.strictEqual(readDb().sessions[id].model, 'fake/fake-large', 'the conversation runs on the carried model');
  assert.deepStrictEqual(control.state.configWrites.filter((w) => w[0] === 'agentTower.chat.model'), []);
});
