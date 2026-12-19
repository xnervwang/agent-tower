// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend and a core whose session list has a New bar
 * (src/host.js newAgent): a new conversation that names no agent starts the agent the bar shows, whatever the engine and
 * model settings say; the pages hand the core the agent the settings pick, for the bar to show while none is picked
 * there; setting agentTower.chat.engine to an agent picks it on the bar, auto does not; Choose Model for New
 * Conversations with another agent's model picks that agent; the context key agentTower.chat.newEngine follows the bar.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-new-bar-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
/* No agent program is found: PATH is an empty folder, so no real program runs. */
process.env.PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'at-new-bar-path-'));
const extension = require('../../index');
test.after(() => extension.deactivate());

/* The New bar's side of the core: `bar` is the agent it shows, as a source id. */
const bar = { agent: '', defaults: [], chosen: [], listeners: new Set() };
const tell = () => { for (const fn of bar.listeners) fn(); };
const core = {
  version: '1.20.0',
  features: [],
  sources: [],
  registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
  newAgent: {
    now: () => bar.agent,
    onDidChange: (fn) => { bar.listeners.add(fn); return { dispose: () => bar.listeners.delete(fn) }; },
    choose: (id) => { bar.chosen.push(id); },
    setDefault: (id) => { bar.defaults.push(id); },
  },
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
const AGENT = { 'Claude Code': 'claude', Codex: 'codex', OpenCode: 'opencode' };
const started = async (command, arg) => {
  const from = control.state.progress.length;
  await control.state.handlers[command](arg);
  const title = control.state.progress.slice(from).map((o) => String(o.title || '')).find((t) => /^Starting a new /.test(t)) || '';
  const m = /^Starting a new (.+) conversation$/.exec(title);
  return m ? AGENT[m[1]] || m[1] : `none: ${title}`;
};

test("a new conversation that names no agent starts the New bar's, and the settings' agent goes to the core for the bar", async () => {
  control.state.config['agentTower.chat.engine'] = 'opencode';
  control.state.config['agentTower.chat.model'] = 'claude/sonnet';
  extension.activate(context, { core });
  assert.deepStrictEqual(bar.defaults, ['opencode'], "at activation the core is given the engine setting's agent, which the model setting does not change");
  bar.agent = 'codex';
  tell();
  assert.strictEqual(control.state.context['agentTower.chat.newEngine'], 'codex', 'the context key follows the bar as it changes');
  for (const [command, arg] of [['agentTower.chat.newConversation'], ['agentTower.chat.newConversationInSidebar'], ['agentTower.chat.sidebarNewSession'],
    ['agentTower.chat.newConversationInPrimaryEditor'], ['agentTower.chat.newConversationFromPage', { where: 'tab', setsPreferredLocation: true }]]) {
    assert.strictEqual(await started(command, arg), 'codex', `${command} starts the bar's agent, not the engine setting's or the model's`);
  }
  assert.strictEqual(await started('agentTower.chat.newClaudeConversation'), 'claude', 'a command that names its agent starts that one');
  bar.agent = 'opencode-plus';
  tell();
  assert.deepStrictEqual([await started('agentTower.chat.newConversation'), control.state.context['agentTower.chat.newEngine']], ['opencode', 'opencode'],
    "OpenCode's earlier source id is OpenCode");
  bar.agent = 'other';
  tell();
  assert.strictEqual(await started('agentTower.chat.newConversation'), 'opencode', "an agent these pages do not run on the bar leaves it to the engine setting");
  bar.agent = '';
  control.setConfig('agentTower.chat.engine', 'codex');
  assert.strictEqual(await started('agentTower.chat.newConversation'), 'codex', 'with no bar, the engine setting');
});

test('setting agentTower.chat.engine to an agent picks it on the New bar; auto picks nothing and hands the core the agent auto finds', async () => {
  bar.chosen.length = 0;
  bar.defaults.length = 0;
  control.setConfig('agentTower.chat.engine', 'claude');
  assert.deepStrictEqual([bar.chosen, bar.defaults], [['claude-code'], ['claude-code']]);
  control.setConfig('agentTower.chat.engine', 'auto');
  assert.deepStrictEqual(bar.chosen, ['claude-code'], 'auto picks no agent');
  assert.strictEqual(bar.defaults[bar.defaults.length - 1], 'opencode', 'and the default is the agent auto found, here OpenCode, as no program is on PATH');
  control.setConfig('agentTower.chat.model', 'fake/fake-large');
  assert.deepStrictEqual(bar.chosen, ['claude-code'], 'a model setting picks no agent');
});

test('Choose Model for New Conversations with a model of another agent than the one new conversations start picks that agent', async () => {
  bar.chosen.length = 0;
  bar.agent = 'claude-code';
  tell();
  control.state.pickAnswer = (list) => list.find((x) => x.model && x.model.id === 'fake/fake-large');
  await control.state.handlers['agentTower.chat.chooseModel']();
  assert.deepStrictEqual(bar.chosen, ['opencode'], 'an OpenCode model, with Claude Code on the bar');
  bar.agent = 'opencode';
  tell();
  await control.state.handlers['agentTower.chat.chooseModel']();
  assert.deepStrictEqual(bar.chosen, ['opencode'], 'with OpenCode on the bar already, nothing more is picked');
  control.state.pickAnswer = null;
});
