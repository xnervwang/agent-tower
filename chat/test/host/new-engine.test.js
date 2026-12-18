// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend: the agent New Conversation starts. A Claude Code or Codex
 * model in agentTower.chat.model picks its agent and goes with it; any other model leaves the choice to
 * agentTower.chat.engine; a command that names its agent starts that one.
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
process.env.AGENT_TOWER_CHAT_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-engine-'));
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
test.after(() => extension.deactivate());

const memo = new Map();
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(process.env.AGENT_TOWER_CHAT_HOME, 'storage')),
  globalState: { get: (k, d) => (memo.has(k) ? memo.get(k) : d), update: async (k, v) => { memo.set(k, v); } },
  extension: { packageJSON: { version: '0.0.1' } },
};
const records = () => { try { return JSON.parse(fs.readFileSync(path.join(process.env.AGENT_TOWER_CHAT_HOME, 'fake-backend.json'), 'utf8')).sessions; } catch (_) { return {}; } };

/* No agent program is found: PATH is an empty folder, so no real program runs. The agent a new conversation goes to is
   the one the status bar names while it starts; OpenCode's is the fake backend, which records the model it was given. */
process.env.PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'na-engine-path-'));

test("New Conversation starts the agent of a Claude Code or Codex model in the model setting, and the engine setting's agent otherwise", async () => {
  extension.activate(context);
  const AGENT = { 'Claude Code': 'claude', Codex: 'codex', OpenCode: 'opencode' };
  const started = async (command) => {
    const before = new Set(Object.keys(records()));
    const from = control.state.progress.length;
    await control.state.handlers[command]();
    const title = control.state.progress.slice(from).map((o) => String(o.title || '')).find((t) => /^Starting a new /.test(t)) || '';
    const m = /^Starting a new (.+) conversation$/.exec(title);
    const id = Object.keys(records()).find((k) => !before.has(k));
    return [m ? AGENT[m[1]] || m[1] : `none: ${title}`, id ? records()[id].model : ''];
  };
  control.state.config['agentTower.chat.engine'] = 'opencode';
  control.state.config['agentTower.chat.model'] = 'codex/gpt-test';
  assert.deepStrictEqual((await started('agentTower.chat.newConversation'))[0], 'codex', 'a Codex model');
  control.state.config['agentTower.chat.model'] = 'claude/sonnet';
  assert.deepStrictEqual((await started('agentTower.chat.newConversation'))[0], 'claude', 'a Claude Code model');
  control.state.config['agentTower.chat.model'] = 'fake/fake-large';
  assert.deepStrictEqual(await started('agentTower.chat.newConversation'), ['opencode', 'fake/fake-large'], 'an OpenCode model with the engine setting at OpenCode');
  control.state.config['agentTower.chat.engine'] = 'codex';
  assert.deepStrictEqual((await started('agentTower.chat.newConversation'))[0], 'codex', 'an OpenCode model leaves the agent to the engine setting');
  control.state.config['agentTower.chat.model'] = 'codex/gpt-test';
  assert.deepStrictEqual((await started('agentTower.chat.newClaudeConversation'))[0], 'claude', 'a command that names its agent starts that one');
});

test('the context key agentTower.chat.newEngine follows the agent New Conversation starts, for the title bar\'s Codex button', async () => {
  control.setConfig('agentTower.chat.model', '');
  control.setConfig('agentTower.chat.engine', 'opencode');
  assert.strictEqual(control.state.context['agentTower.chat.newEngine'], 'opencode');
  control.setConfig('agentTower.chat.model', 'codex/gpt-test');
  assert.strictEqual(control.state.context['agentTower.chat.newEngine'], 'codex', 'a Codex model');
  control.setConfig('agentTower.chat.model', 'claude/sonnet');
  control.setConfig('agentTower.chat.engine', 'codex');
  assert.strictEqual(control.state.context['agentTower.chat.newEngine'], 'claude', 'a Claude Code model before the engine setting');
  control.setConfig('agentTower.chat.model', '');
  assert.strictEqual(control.state.context['agentTower.chat.newEngine'], 'codex');
});

test('at auto, New Conversation starts the first of Claude Code, Codex and OpenCode whose program is found', async () => {
  const { ORDER, pick } = require('../../src/host/new-engine');
  const engine = (id, program, channels = []) => ({ id, channels: () => channels, program: async () => { if (program instanceof Error) throw program; return program; } });
  assert.deepStrictEqual(ORDER, ['claude', 'codex', 'opencode'], 'the New bar\'s order');
  assert.strictEqual(await pick([engine('opencode', '/bin/opencode'), engine('codex', '/bin/codex'), engine('claude', '/bin/claude')]), 'claude');
  assert.strictEqual(await pick([engine('claude', ''), engine('codex', '/bin/codex'), engine('opencode', '/bin/opencode')]), 'codex', 'Claude Code not found');
  assert.strictEqual(await pick([engine('claude', new Error('no')), engine('codex', ''), engine('opencode', '/bin/opencode')]), 'opencode',
    'a lookup that fails counts as not found');
  assert.strictEqual(await pick([engine('claude', '', [{ name: 'Mine', program: '/opt/claude' }]), engine('codex', '/bin/codex')]), 'claude',
    'a channel that names its program counts as found');
  assert.strictEqual(await pick([engine('claude', ''), engine('codex', '')]), 'opencode', 'none found: OpenCode, which can be downloaded');
  assert.strictEqual(await pick(null), 'opencode');

  control.setConfig('agentTower.chat.model', '');
  control.setConfig('agentTower.chat.engine', 'auto');
  const from = control.state.progress.length;
  await control.state.handlers['agentTower.chat.newConversation']();
  const title = control.state.progress.slice(from).map((o) => String(o.title || '')).find((t) => /^Starting a new /.test(t)) || '';
  assert.deepStrictEqual([title, control.state.context['agentTower.chat.newEngine']], ['Starting a new OpenCode conversation', 'opencode'],
    'here no program is found, so auto starts OpenCode, and the title bar\'s context key says so from then on');
  control.setConfig('agentTower.chat.engine', 'opencode');
});

test('at auto an OpenCode model, provider/model, in the model setting, as Choose Model writes it, picks OpenCode; a set engine and a bare name leave it', () => {
  const { chosen } = require('../../src/host/new-engine');
  const { engineOfModel } = require('../../../src/engines/index');
  const of = (model, setting) => chosen({ model, engineOfModel, setting, auto: 'claude' });
  assert.deepStrictEqual([of('amazon-bedrock/us.anthropic.claude-haiku-4-5', 'auto'), of('amazon-bedrock/us.anthropic.claude-haiku-4-5', undefined)], ['opencode', 'opencode']);
  assert.deepStrictEqual([of('amazon-bedrock/us.anthropic.claude-haiku-4-5', 'codex'), of('sonnet', 'auto'), of('', 'auto'), of('', 'opencode')],
    ['codex', 'claude', 'claude', 'opencode'], 'an engine set by hand wins, and a name with no provider or no model leaves the agent to auto');
  assert.deepStrictEqual([of('claude/sonnet', 'codex'), of('codex/gpt-test', 'opencode')], ['claude', 'codex'], 'a Claude Code or Codex model picks its agent');
});
