// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for src/host/codex-settings.js: the settings the Codex engine reads, the token mode and Restricted Mode
 * deciding whether wake-ups and detached-command notices start turns, and the changes that make the window send them
 * to the conversation host again.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fake = require('./fake-vscode');
const { codexSettings, onDidChangeSettings, KEYS } = require('../../src/host/codex-settings');
const tokenMode = require('../../src/shared/token-mode');

const make = (config = {}, trusted = true) => {
  const { vscode, control } = fake.create();
  Object.assign(control.state.config, config);
  vscode.workspace.isTrusted = trusted;
  return vscode;
};
const pair = (s) => [s.wakeUps, s.detachedEndNotices];

test('the Codex settings are passed as they are', () => {
  const s = codexSettings(make({ 'agentTower.chat.codex.contextWindow': { 'gpt-x': '512K' }, 'agentTower.chat.codex.skillsListBudget': 4000,
    'agentTower.chat.codex.disabledSkills': ['a:b'] }));
  assert.deepEqual(s.contextWindow, { 'gpt-x': '512K' });
  assert.equal(s.skillsListBudget, 4000);
  assert.deepEqual(s.disabledSkills, ['a:b']);
});

test('wake-ups and detached-command notices follow the token mode, and in Custom their own settings', () => {
  assert.deepEqual(pair(codexSettings(make())), [true, true], 'the default mode, All features, turns both on');
  for (const mode of ['all', 'essential', 'interface']) {
    const on = tokenMode.onIn(mode, 'wakeUps');
    assert.deepEqual(pair(codexSettings(make({ 'agentTower.tokenMode': mode, [KEYS.wakeUps]: !on, [KEYS.detachedEndNotices]: !on }))), [on, on],
      `${mode}: the mode's table decides, whatever the settings say`);
  }
  assert.deepEqual(pair(codexSettings(make({ 'agentTower.tokenMode': 'interface' }))), [false, false], 'Interface features adds nothing to the context');
  assert.deepEqual(pair(codexSettings(make({ 'agentTower.tokenMode': 'custom' }))), [true, true], 'Custom: on until turned off');
  assert.deepEqual(pair(codexSettings(make({ 'agentTower.tokenMode': 'custom', [KEYS.wakeUps]: false }))), [false, true]);
  assert.deepEqual(pair(codexSettings(make({ 'agentTower.tokenMode': 'custom', [KEYS.detachedEndNotices]: false }))), [true, false]);
});

test('each is the token mode\'s switch for its feature on these pages, and a setting in package.json', () => {
  const props = require('../../../package.json').contributes.configuration.properties;
  for (const [id, key] of Object.entries(KEYS)) {
    const s = tokenMode.switchOf(key);
    assert.deepEqual(s && [s.feature, s.extension, s.default], [id, 'xnervwang.agent-tower', true], key);
    assert.deepEqual([(props[key] || {}).type, (props[key] || {}).default], ['boolean', true], key);
  }
});

test('in Restricted Mode neither starts a turn', () => {
  assert.deepEqual(pair(codexSettings(make({}, false))), [false, false]);
  assert.deepEqual(pair(codexSettings(make({ 'agentTower.tokenMode': 'custom' }, false))), [false, false]);
});

test('when wake-ups are not sent, it says why: Restricted Mode, the switch in Custom, or the token mode', () => {
  assert.equal('wakeUpsOff' in codexSettings(make()), false, 'nothing while they are sent');
  assert.equal(codexSettings(make({}, false)).wakeUpsOff, 'restricted');
  assert.equal(codexSettings(make({ 'agentTower.tokenMode': 'all' }, false)).wakeUpsOff, 'restricted', 'Restricted Mode first, whatever the mode');
  assert.equal(codexSettings(make({ 'agentTower.tokenMode': 'custom', [KEYS.wakeUps]: false })).wakeUpsOff, 'switch');
  assert.equal(codexSettings(make({ 'agentTower.tokenMode': 'essential' })).wakeUpsOff, `mode:${tokenMode.labelOf('essential')}`);
  assert.equal(codexSettings(make({ 'agentTower.tokenMode': 'interface' })).wakeUpsOff, 'mode:Interface features');
});

test('a follow-up behavior of interrupt reads as steer and is written back as steer, as Codex\'s page does', async () => {
  const { vscode, control } = fake.create();
  control.state.config['agentTower.chat.codex.followUpQueueMode'] = 'interrupt';
  assert.equal(codexSettings(vscode).followUpQueueMode, 'steer');
  codexSettings(vscode);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(control.state.configWrites.map((w) => w.slice(0, 2)), [['agentTower.chat.codex.followUpQueueMode', 'steer']], 'once, however often it is read');
  assert.equal(control.state.configWrites[0][2], vscode.ConfigurationTarget.Global, 'in the user\'s settings: the setting is the application\'s');
  control.state.configWrites.length = 0;
  codexSettings(vscode);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(control.state.configWrites, [], 'steer is left as it is');
});

test('a change of any of them is heard, and nothing else', () => {
  const { vscode, control } = fake.create();
  let heard = 0;
  const sub = onDidChangeSettings(vscode, () => { heard++; });
  for (const key of ['agentTower.chat.codex.contextWindow', 'agentTower.chat.codex.skillsListBudget', 'agentTower.chat.codex.disabledSkills',
    'agentTower.chat.codex.reviewDelivery', 'agentTower.chat.codex.followUpQueueMode', 'agentTower.chat.tellCodexYourTimeZone',
    KEYS.wakeUps, KEYS.detachedEndNotices, tokenMode.SETTING]) control.setConfig(key, 'x');
  assert.equal(heard, 9, 'each of the settings codexSettings() reads, and the token mode: a conversation host keeps the last ones it was sent');
  control.setConfig('agentTower.chat.codex.channels', []);
  control.setConfig('agentTower.chat.fontSize', 14);
  assert.equal(heard, 9, 'not the channels, which are sent again on their own, nor a setting the engine does not read');
  control.grantTrust();
  assert.equal(heard, 10, 'trusting the workspace changes whether wake-ups and notices run');
  sub.dispose();
  control.setConfig('agentTower.chat.codex.contextWindow', {});
  assert.equal(heard, 10, 'nothing once disposed');
});

test('the follow-up behaviour, where /review runs and the reader\'s time zone go to Codex with the other settings', () => {
  const { codexSettings } = require('../../src/host/codex-settings');
  const values = { 'codex.followUpQueueMode': 'steer', 'codex.reviewDelivery': 'detached', tellCodexYourTimeZone: false };
  const vscode = { workspace: { isTrusted: true, getConfiguration: () => ({ get: (k, d) => (k in values ? values[k] : d) }) } };
  const s = codexSettings(vscode, { zone: () => 'America/Los_Angeles' });
  assert.equal(s.followUpQueueMode, 'steer');
  assert.equal(s.reviewDelivery, 'detached');
  assert.equal(s.timeZone, 'America/Los_Angeles');
  values['codex.followUpQueueMode'] = 'interrupt';
  assert.equal(codexSettings(vscode).followUpQueueMode, 'steer', 'interrupt is steer, as Codex\'s own page reads it');
  values['codex.followUpQueueMode'] = 'elsewhere';
  values['codex.reviewDelivery'] = 'elsewhere';
  const t = codexSettings(vscode);
  assert.deepEqual([t.followUpQueueMode, t.reviewDelivery, 'timeZone' in t], ['queue', 'inline', false], 'anything else is the default, and no zone without one');
  assert.equal(typeof t.tellTimeZone, 'boolean');
});

test("the folder of Codex's extension is passed as VS Code reports it, and an extension change is heard", () => {
  const { vscode, control } = fake.create();
  assert.equal('extensionPath' in codexSettings(vscode), false, 'not given while Codex\'s extension is not installed');
  control.state.extensions.set('openai.chatgpt', { id: 'openai.chatgpt', extensionPath: '/elsewhere/exts/openai.chatgpt-26.1209.41427' });
  assert.equal(codexSettings(vscode).extensionPath, '/elsewhere/exts/openai.chatgpt-26.1209.41427', 'wherever VS Code keeps it');
  const listeners = [];
  vscode.extensions.onDidChange = (fn) => { listeners.push(fn); return { dispose: () => listeners.splice(listeners.indexOf(fn), 1) }; };
  let heard = 0;
  const sub = onDidChangeSettings(vscode, () => { heard++; });
  for (const fn of [...listeners]) fn();
  assert.equal(heard, 1, 'an extension installed, updated or removed is heard');
  sub.dispose();
  assert.equal(listeners.length, 0, 'and let go once disposed');
});
