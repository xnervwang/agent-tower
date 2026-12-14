// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for src/host/claude-settings.js: the token mode and Restricted Mode deciding whether the Claude Code engine's
 * notices about the work a conversation left running start turns, the changes that make the window send that again to
 * the conversation host, and the host keeping the latest of it for the engine (src/agent-host/context.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fake = require('./fake-vscode');
const { claudeSettings, onDidChangeSettings, KEYS } = require('../../src/host/claude-settings');
const tokenMode = require('../../src/shared/token-mode');
const { pack, createContexts } = require('../../../src/agent-host/context');

const make = (config = {}, trusted = true) => {
  const { vscode, control } = fake.create();
  Object.assign(control.state.config, config);
  vscode.workspace.isTrusted = trusted;
  return vscode;
};
const on = (s) => s.detachedEndNotices;

test('the notices follow the token mode, and in Custom their own setting', () => {
  assert.equal(on(claudeSettings(make())), true, 'the default mode, All features, turns them on');
  for (const mode of ['all', 'essential', 'interface']) {
    const by = tokenMode.onIn(mode, 'detachedEndNotices');
    assert.equal(on(claudeSettings(make({ 'agentTower.tokenMode': mode, [KEYS.detachedEndNotices]: !by }))), by,
      `${mode}: the mode's table decides, whatever the setting says`);
  }
  assert.equal(on(claudeSettings(make({ 'agentTower.tokenMode': 'essential' }))), false, 'Essential features leaves them out');
  assert.equal(on(claudeSettings(make({ 'agentTower.tokenMode': 'custom' }))), true, 'Custom: on until turned off');
  assert.equal(on(claudeSettings(make({ 'agentTower.tokenMode': 'custom', [KEYS.detachedEndNotices]: false }))), false);
});

test('the setting is the token mode\'s switch for the feature on these pages, and a setting in package.json', () => {
  const props = require('../../../package.json').contributes.configuration.properties;
  const s = tokenMode.switchOf(KEYS.detachedEndNotices);
  assert.deepEqual(s && [s.feature, s.extension, s.default], ['detachedEndNotices', 'xnervwang.agent-tower', true]);
  const p = props[KEYS.detachedEndNotices] || {};
  assert.deepEqual([p.type, p.default], ['boolean', true]);
  assert.match(p.markdownDescription || '', /Used only while `#agentTower\.tokenMode#` is Custom\.$/);
});

test('in Restricted Mode no notice starts a turn', () => {
  assert.equal(on(claudeSettings(make({}, false))), false);
  assert.equal(on(claudeSettings(make({ 'agentTower.tokenMode': 'custom' }, false))), false);
});

test('a change of the setting, of the token mode or of trust is heard, and nothing else', () => {
  const { vscode, control } = fake.create();
  let heard = 0;
  const sub = onDidChangeSettings(vscode, () => { heard++; });
  control.setConfig(KEYS.detachedEndNotices, false);
  control.setConfig(tokenMode.SETTING, 'essential');
  assert.equal(heard, 2);
  control.setConfig('agentTower.chat.claude.channels', []);
  control.setConfig('agentTower.chat.codex.detachedEndNotices', false);
  assert.equal(heard, 2, 'not the channels, nor the Codex setting');
  control.grantTrust();
  assert.equal(heard, 3, 'trusting the workspace changes whether the notices run');
  sub.dispose();
  control.setConfig(KEYS.detachedEndNotices, true);
  assert.equal(heard, 3, 'nothing once disposed');
});

test('the conversation host keeps the latest settings of the window for the Claude Code engine', () => {
  let now = { detachedEndNotices: true };
  const packed = pack({ claude: { channels: () => [], storageDir: '/s', claudeSettings: () => now } });
  assert.deepEqual(packed.claude.claudeSettings, { detachedEndNotices: true }, 'they cross the line with the channels');
  const ctxs = createContexts({ log: () => {} });
  ctxs.update({ engines: packed });
  const claude = ctxs.contexts().claude;
  assert.deepEqual(claude.claudeSettings(), { detachedEndNotices: true });
  now = { detachedEndNotices: false };
  ctxs.update({ engines: pack({ claude: { channels: () => [], storageDir: '/s', claudeSettings: () => now } }) });
  assert.deepEqual(claude.claudeSettings(), { detachedEndNotices: false }, 'a later configure applies at once to what the engine reads each time');
  const none = createContexts({ log: () => {} });
  none.update({ engines: pack({ claude: { channels: () => [], storageDir: '/s' } }) });
  assert.deepEqual(none.contexts().claude.claudeSettings(), {}, 'a window that sends none leaves the engine to its default');
});
