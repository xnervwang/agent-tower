// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat pages' Claude Code channels start with the variables set in the official extension's
 * claudeCode.environmentVariables, each channel's own env over them (src/host/official-env.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { officialEnv, withEnv, overOfficialEnv } = require('../../src/host/official-env');
const { createChannels } = require('../../../src/engines/channels');

const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');

function fake(config) {
  const listeners = new Set();
  return {
    listeners,
    change: (keys) => { for (const fn of [...listeners]) fn({ affectsConfiguration: (k) => keys.includes(k) }); },
    workspace: {
      getConfiguration: (section) => ({ get: (name, d) => { const k = `${section}.${name}`; return k in config ? config[k] : d; },
        inspect: (name) => { const k = `${section}.${name}`; return { globalValue: k in config ? config[k] : undefined }; } }),
      onDidChangeConfiguration: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    },
  };
}

test('the official setting\'s variables, with an entry that is not usable left out', () => {
  const vscode = fake({ 'claudeCode.environmentVariables': [{ name: 'CLAUDE_CODE_USE_BEDROCK', value: '1' }, { name: 'AWS_PROFILE', value: 'work' },
    { name: 'bad name', value: 'x' }, { name: 'N', value: 3 }, null, 'AWS_REGION=x'] });
  assert.deepEqual(officialEnv(vscode), { CLAUDE_CODE_USE_BEDROCK: '1', AWS_PROFILE: 'work' });
  assert.deepEqual(officialEnv(fake({})), {});
  assert.deepEqual(officialEnv(fake({ 'claudeCode.environmentVariables': { AWS_PROFILE: 'x' } })), {}, 'not a list');
});

test('each Claude Code channel starts with them, its own env over them, and a change of either is a change of the channels', () => {
  const vscode = fake({ 'claudeCode.environmentVariables': [{ name: 'AWS_PROFILE', value: 'work' }, { name: 'AWS_REGION', value: 'us-east-1' }],
    'agentTower.chat.claude.channels': [{ name: 'Claude Code' }, { name: 'Personal', env: { AWS_PROFILE: 'home' } }] });
  const ch = overOfficialEnv(vscode, createChannels({ vscode, section: 'agentTower.chat', engine: { id: 'claude', label: 'Claude Code' } }));
  assert.deepEqual(ch.channels().map((c) => [c.name, c.env]), [
    ['Claude Code', { AWS_PROFILE: 'work', AWS_REGION: 'us-east-1' }],
    ['Personal', { AWS_PROFILE: 'home', AWS_REGION: 'us-east-1' }],
  ]);
  let heard = 0;
  const sub = ch.onDidChangeChannels(() => { heard += 1; });
  vscode.change(['claudeCode.environmentVariables']);
  vscode.change(['agentTower.chat.claude.channels']);
  vscode.change(['editor.fontSize']);
  assert.equal(heard, 2);
  sub.dispose();
  assert.equal(vscode.listeners.size, 0, 'disposing stops both watches');
  assert.deepEqual(withEnv([{ name: 'a' }], { X: '1' }), [{ name: 'a', env: { X: '1' } }]);
});

test('the chat pages do it for Claude Code only', () => {
  assert.match(INDEX, /const ch = id === 'claude' \? overOfficialEnv\(vscode, own\) : own;/);
});
