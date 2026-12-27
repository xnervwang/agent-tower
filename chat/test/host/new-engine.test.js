// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend, in a window with no session list (no core): the agent New
 * Conversation starts is the one agentTower.chat.engine picks; the model set for an agent's new conversations goes with
 * a conversation of that agent and picks none; a command that names its agent starts that one. With a session list,
 * its New bar's agent comes first (new-engine-bar.test.js).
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
   the one the status bar names while it starts, or the one the dialog of an agent not installed names; OpenCode's is the
   fake backend, which records the model it was given. */
process.env.PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'na-engine-path-'));

test("New Conversation starts the engine setting's agent, whatever the model setting says", async () => {
  extension.activate(context);
  const AGENT = { 'Claude Code': 'claude', Codex: 'codex', OpenCode: 'opencode' };
  const started = async (command) => {
    const before = new Set(Object.keys(records()));
    const from = control.state.progress.length;
    const fromSaid = control.state.said.length;
    await control.state.handlers[command]();
    const title = control.state.progress.slice(from).map((o) => String(o.title || '')).find((t) => /^Starting a new /.test(t)) || '';
    const m = /^Starting a new (.+) conversation$/.exec(title);
    const id = Object.keys(records()).find((k) => !before.has(k));
    /* An agent whose program is not found here asks how to install it, naming it, in place of starting (src/host/agent-install.js). */
    const asked = control.state.said.slice(fromSaid).map((x) => /^(.+) is not installed\.$/.exec(x.message)).find(Boolean);
    return [m ? AGENT[m[1]] || m[1] : asked ? AGENT[asked[1]] || asked[1] : `none: ${title}`, id ? records()[id].model : ''];
  };
  control.state.config['agentTower.chat.engine'] = 'opencode';
  control.state.config['agentTower.chat.codexNewConversationModel'] = 'gpt-test';
  const notTaken = ([agent, model]) => [agent, /gpt-test|sonnet/.test(model) ? 'taken' : 'not taken'];
  assert.deepStrictEqual(notTaken(await started('agentTower.chat.newConversation')), ['opencode', 'not taken'], 'a model set for new Codex conversations picks no agent, and an OpenCode conversation does not take it');
  control.state.config['agentTower.chat.claudeNewConversationModel'] = 'sonnet';
  assert.deepStrictEqual(notTaken(await started('agentTower.chat.newConversation')), ['opencode', 'not taken'], 'nor does one set for new Claude Code conversations');
  control.state.config['agentTower.chat.openCodeNewConversationModel'] = 'fake/fake-large';
  assert.deepStrictEqual(await started('agentTower.chat.newConversation'), ['opencode', 'fake/fake-large'], 'the model set for new OpenCode conversations goes with an OpenCode conversation');
  control.state.config['agentTower.chat.engine'] = 'codex';
  assert.deepStrictEqual((await started('agentTower.chat.newConversation'))[0], 'codex', 'an OpenCode model leaves the agent to the engine setting');
  assert.deepStrictEqual((await started('agentTower.chat.newClaudeConversation'))[0], 'claude', 'a command that names its agent starts that one');
  delete control.state.config['agentTower.chat.codexNewConversationModel'];
  delete control.state.config['agentTower.chat.claudeNewConversationModel'];
});

test('the context key agentTower.chat.newEngine follows the agent New Conversation starts, for the title bar\'s Codex button', async () => {
  control.setConfig('agentTower.chat.openCodeNewConversationModel', '');
  control.setConfig('agentTower.chat.engine', 'opencode');
  assert.strictEqual(control.state.context['agentTower.chat.newEngine'], 'opencode');
  control.setConfig('agentTower.chat.codexNewConversationModel', 'gpt-test');
  assert.strictEqual(control.state.context['agentTower.chat.newEngine'], 'opencode', 'a model set for new Codex conversations does not change it');
  control.setConfig('agentTower.chat.claudeNewConversationModel', 'sonnet');
  control.setConfig('agentTower.chat.engine', 'codex');
  assert.strictEqual(control.state.context['agentTower.chat.newEngine'], 'codex', 'the engine setting changes it');
  control.setConfig('agentTower.chat.codexNewConversationModel', '');
  control.setConfig('agentTower.chat.claudeNewConversationModel', '');
  assert.strictEqual(control.state.context['agentTower.chat.newEngine'], 'codex');
});

test('at auto, New Conversation starts the first of Claude Code, Codex, Antigravity and OpenCode whose program is found', async () => {
  const { ORDER, pick } = require('../../src/host/new-engine');
  const engine = (id, program, channels = []) => ({ id, channels: () => channels, program: async () => { if (program instanceof Error) throw program; return program; } });
  assert.deepStrictEqual(ORDER, ['claude', 'codex', 'antigravity', 'opencode'], 'the New bar\'s order');
  assert.strictEqual(await pick([engine('opencode', '/bin/opencode'), engine('codex', '/bin/codex'), engine('claude', '/bin/claude')]), 'claude');
  assert.strictEqual(await pick([engine('claude', ''), engine('codex', '/bin/codex'), engine('opencode', '/bin/opencode')]), 'codex', 'Claude Code not found');
  assert.strictEqual(await pick([engine('claude', new Error('no')), engine('codex', ''), engine('opencode', '/bin/opencode')]), '',
    'a lookup that fails says nothing: no agent later in the order is picked over Claude Code, which may be there');
  assert.strictEqual(await pick([engine('claude', '/bin/claude'), engine('codex', new Error('no'))]), 'claude', 'one that fails after the agent found changes nothing');
  assert.strictEqual(await pick([engine('claude', '', [{ name: 'Mine', program: '/opt/claude' }]), engine('codex', '/bin/codex')]), 'claude',
    'a channel that names its program counts as found');
  assert.strictEqual(await pick([engine('opencode', '/bin/opencode'), engine('antigravity', '/bin/agy'), engine('codex', ''), engine('claude', '')]), 'antigravity',
    'Antigravity after Codex, before OpenCode');
  assert.strictEqual(await pick([engine('claude', ''), engine('codex', ''), engine('antigravity', '')]), 'opencode', 'none found: OpenCode, which can be downloaded');
  assert.strictEqual(await pick(null), 'opencode');

  control.setConfig('agentTower.chat.openCodeNewConversationModel', '');
  control.setConfig('agentTower.chat.engine', 'auto');
  const from = control.state.progress.length;
  await control.state.handlers['agentTower.chat.newConversation']();
  const title = control.state.progress.slice(from).map((o) => String(o.title || '')).find((t) => /^Starting a new /.test(t)) || '';
  assert.deepStrictEqual([title, control.state.context['agentTower.chat.newEngine']], ['Starting a new OpenCode conversation', 'opencode'],
    'here no program is found, so auto starts OpenCode, and the title bar\'s context key says so from then on');
  control.setConfig('agentTower.chat.engine', 'opencode');
});

test("the New bar's agent comes first, then the engine setting, then the agent auto found", () => {
  const { chosen, sourceOf, engineOfSource } = require('../../src/host/new-engine');
  const of = (listed, setting) => chosen({ listed, setting, auto: 'claude' });
  assert.deepStrictEqual([of('codex', 'opencode'), of('opencode', 'auto'), of('claude', 'codex')], ['codex', 'opencode', 'claude'], "the New bar's agent, whatever the setting");
  assert.deepStrictEqual([of('', 'opencode'), of('', 'codex'), of('', 'auto'), of('', undefined), of('other', 'auto'), of('', 'nope')],
    ['opencode', 'codex', 'claude', 'claude', 'claude', 'claude'], "with no known agent on the bar, the setting's agent; at auto or an unknown value, the one auto found");
  assert.deepStrictEqual([of('antigravity', 'codex'), of('', 'antigravity')], ['antigravity', 'antigravity'], 'Antigravity on the bar or in the setting');
  assert.deepStrictEqual(['claude', 'codex', 'antigravity', 'opencode', 'auto', ''].map(sourceOf), ['claude-code', 'codex', 'antigravity', 'opencode', '', '']);
  assert.deepStrictEqual(['claude-code', 'codex', 'antigravity', 'opencode', 'opencode-plus', 'other', ''].map(engineOfSource), ['claude', 'codex', 'antigravity', 'opencode', 'opencode', '', ''],
    "OpenCode's earlier source id is OpenCode too");
});

test("the window names an engine's session list source through sourceOf alone, so a new engine is not taken for OpenCode", () => {
  const fs = require('fs');
  const path = require('path');
  const text = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
  assert.deepStrictEqual(text.match(/\{ claude: 'claude-code', codex: 'codex' \}/g), null, 'no map of its own that leaves an engine out');
  const { sourceOf } = require('../../src/host/new-engine');
  assert.strictEqual(sourceOf('antigravity'), 'antigravity');
});
