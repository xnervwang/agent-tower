// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a Claude Code conversation is told when work it left running outside its program has news
 * (src/host/left-running-notices.js claudeSettings(), the Claude engine's ctx.claudeSettings()): the token mode's
 * detached-command notices, and agentTower.chat.claude.detachedEndNotices in Custom; how the conversation host keeps
 * the window's value (src/agent-host/context.js); and Show Status's line for Claude Code conversations.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { claudeSettings, affects, KEYS } = require('../../src/host/left-running-notices');
const tokenMode = require('../../src/shared/token-mode');
const { pack, createContexts } = require('../../../src/agent-host/context');
const { claudeLine } = require('../../../src/token-choice');

const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'package.json'), 'utf8'));

function vscodeWith(config, trusted = true) {
  return {
    workspace: {
      isTrusted: trusted,
      getConfiguration: (section) => ({ get: (name, fallback) => { const k = `${section}.${name}`; return k in config ? config[k] : fallback; } }),
    },
  };
}

test('the notices run as the token mode says, and in Custom as the setting says; never in Restricted Mode', () => {
  const on = (config, trusted) => claudeSettings(vscodeWith(config, trusted)).detachedEndNotices;
  assert.deepEqual(['interface', 'essential', 'all', 'custom'].map((m) => on({ 'agentTower.tokenMode': m, [KEYS.detachedEndNotices]: true })), [false, false, true, true]);
  assert.equal(on({ 'agentTower.tokenMode': 'all', [KEYS.detachedEndNotices]: false }), true, 'outside Custom the mode decides');
  assert.equal(on({ 'agentTower.tokenMode': 'custom', [KEYS.detachedEndNotices]: false }), false, 'in Custom the setting does');
  assert.equal(on({}), true, 'nothing set: All features');
  assert.equal(on({}, false), false, 'not in Restricted Mode');
  assert.ok(tokenMode.switchOf(KEYS.detachedEndNotices), 'the setting is one of the token mode\'s switches');
  const props = Object.assign({}, ...[].concat(PKG.contributes.configuration).map((c) => c.properties));
  const s = props[KEYS.detachedEndNotices];
  assert.deepEqual([s.type, s.default, s.scope, s.markdownDescription.endsWith(tokenMode.ONLY_IN_CUSTOM)], ['boolean', true, 'application', true]);
});

test('a change of the setting or of the token mode may change them, another setting does not', () => {
  const e = (k) => ({ affectsConfiguration: (x) => x === k });
  assert.deepEqual([affects(e(KEYS.detachedEndNotices)), affects(e('agentTower.tokenMode')), affects(e('agentTower.chat.workPlan')), affects(null)], [true, true, false, false]);
});

test('the window gives the Claude engine its settings, and the conversation host keeps those of the latest configure', () => {
  assert.match(INDEX, /claude: \{ \.\.\.engineContext\('claude', 'Claude Code'\), claudeSettings: \(\) => claudeSettings\(vscode\), onDidChangeSettings: \(fn\) => onDidChangeClaudeSettings\(vscode, fn\) \},/);
  let value = { detachedEndNotices: false };
  const window = { claude: { channels: () => [], storageDir: '/s', claudeSettings: () => value } };
  assert.deepEqual(pack(window).claude.claudeSettings, { detachedEndNotices: false });
  const host = createContexts({});
  host.update({ engines: pack(window) });
  assert.deepEqual(host.contexts().claude.claudeSettings(), { detachedEndNotices: false });
  value = { detachedEndNotices: true };
  host.update({ engines: pack(window) });
  assert.deepEqual(host.contexts().claude.claudeSettings(), { detachedEndNotices: true }, 'a later configure replaces them');
  const broken = pack({ claude: { channels: () => [], claudeSettings: () => { throw new Error('x'); } } });
  assert.equal(broken.claude.claudeSettings, null, 'a window that cannot say sends none');
});

test('Show Status names what reaches Claude Code conversations', () => {
  const head = 'Token mode in Claude Code conversations: their work plan plugin is Agent Tower\'s; ';
  assert.equal(claudeLine(vscodeWith({ 'agentTower.tokenMode': 'essential' })),
    `${head}work plan on, time-zone note on, conversation brief off, notices when a detached command stops off`);
  assert.equal(claudeLine(vscodeWith({ 'agentTower.tokenMode': 'custom', 'agentTower.chat.tellClaudeYourTimeZone': false, [KEYS.detachedEndNotices]: false })),
    `${head}work plan on, time-zone note off, conversation brief on, notices when a detached command stops off`);
  assert.equal(claudeLine(vscodeWith({ 'agentTower.tokenMode': 'interface' })),
    `${head}work plan off, time-zone note off, conversation brief off, notices when a detached command stops off`);
});
