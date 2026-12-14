// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex Settings tab's General section (src/host/codex-settings-panel.js): what it reads from this extension's own
 * settings without Codex, what each of its rows writes, and the others' tabs counted from a section read without being
 * shown (peek).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fake = require('./fake-vscode');
const { createCodexSettings, SECTIONS, GENERAL } = require('../../src/host/codex-settings-panel');

function make(config = {}, engine = null) {
  const { vscode, control } = fake.create();
  Object.assign(control.state.config, config);
  /* VS Code's inspect, which General reads to tell a three-way choice the user set from the default. */
  const plain = vscode.workspace.getConfiguration;
  vscode.workspace.getConfiguration = (section) => Object.assign(plain(section), {
    inspect: (k) => { const full = section ? `${section}.${k}` : k; return full in control.state.config ? { key: full, globalValue: control.state.config[full] } : { key: full }; } });
  const posts = [];
  const opened = [];
  vscode.window.createWebviewPanel = () => ({
    webview: { html: '', postMessage: async (m) => { posts.push(m); return true; }, onDidReceiveMessage: () => ({ dispose() {} }), asWebviewUri: (u) => u, cspSource: 'x' },
    onDidDispose: () => ({ dispose() {} }), reveal() {}, dispose() {},
  });
  vscode.env.openExternal = async (u) => { opened.push(String(u)); return true; };
  vscode.Uri.parse = (s) => s;
  const s = createCodexSettings({ vscode, extensionUri: vscode.Uri.file('/x'), engine: () => engine, channels: () => [], conversation: () => null, folder: () => '',
    openConfig: async () => {} });
  s.open({});
  const section = (name) => posts.filter((m) => m.type === 'section' && m.section === name).pop();
  return { s, control, posts, section, opened };
}

test('General comes first and is read from this extension\'s settings, with no Codex running', async () => {
  assert.equal(SECTIONS[0], 'general');
  const t = make({ 'agentTower.chat.codex.reviewDelivery': 'detached', 'agentTower.chat.codex.followUpQueueMode': 'steer', 'agentTower.chat.contextMeter': false,
    'agentTower.chat.useCtrlEnterToSend': true });
  await t.s.onMessage({ type: 'ready' });
  assert.deepEqual(t.section('general').data, { reviewDelivery: 'detached', followUp: 'steer', contextMeter: false, send: 'cmdAlways', threeSends: true, language: 'auto' },
    'Send message follows the Ctrl+Enter switch while the three-way setting is not set');
});

test('each of General\'s rows writes its setting, a value it does not take is left alone, and the section is read again', async () => {
  const t = make();
  await t.s.onMessage({ type: 'setGeneral', key: 'reviewDelivery', value: 'detached' });
  await t.s.onMessage({ type: 'setGeneral', key: 'followUp', value: 'steer' });
  await t.s.onMessage({ type: 'setGeneral', key: 'contextMeter', value: false });
  await t.s.onMessage({ type: 'setGeneral', key: 'send', value: 'cmdAlways' });
  await t.s.onMessage({ type: 'setGeneral', key: 'send', value: 'cmdIfMultiline' });
  await t.s.onMessage({ type: 'setGeneral', key: 'followUp', value: 'sideways' });
  await t.s.onMessage({ type: 'setGeneral', key: 'tokenMode', value: 'x' });
  assert.deepEqual(t.control.state.configWrites.map((w) => [w[0], w[1]]), [['agentTower.chat.codex.reviewDelivery', 'detached'], ['agentTower.chat.codex.followUpQueueMode', 'steer'],
    ['agentTower.chat.contextMeter', false], ['agentTower.chat.codex.composerEnterBehavior', 'cmdAlways'], ['agentTower.chat.codex.composerEnterBehavior', 'cmdIfMultiline']]);
  assert.deepEqual(t.section('general').data.send, 'cmdIfMultiline', 'Send message writes the three-way setting, so all three choices are kept');
  assert.deepEqual(Object.keys(GENERAL), ['reviewDelivery', 'followUp', 'contextMeter']);
});

test('peek reads a section for the tabs\' counts without making it the one shown; Learn more goes only to Codex\'s docs', async () => {
  const engine = { mcpServers: async () => ({ servers: [{ name: 'a', configured: true }] }), pluginList: async () => ({ plugins: [] }), configFile: async () => ({ path: '/c', exists: true }) };
  const t = make({}, engine);
  await t.s.onMessage({ type: 'read', section: 'mcp' });
  await t.s.onMessage({ type: 'peek', section: 'plugins' });
  assert.deepEqual(t.section('plugins').data, { plugins: [] });
  t.posts.length = 0;
  await t.s.onMessage({ type: 'channel', name: 'nope' });
  await t.s.onMessage({ type: 'ready' });
  assert.equal(t.posts.filter((m) => m.type === 'section').pop().section, 'mcp', 'the section shown is still MCP servers');
  await t.s.onMessage({ type: 'openDocs', url: 'https://developers.openai.com/codex/hooks' });
  await t.s.onMessage({ type: 'openDocs', url: 'https://example.com/codex/hooks' });
  assert.deepEqual(t.opened, ['https://developers.openai.com/codex/hooks']);
});
