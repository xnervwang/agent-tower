// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code follow-ups on the window's and the page's side:
 *   - claudeCode.environmentVariables read as Claude Code's extension reads it: the user's and the remote machine's value
 *     only, and not at all in a remote window without that extension (src/host/official-env.js);
 * The ids and paths are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { officialEnv, overOfficialEnv } = require('../../src/host/official-env');

const VARS = [{ name: 'CLAUDE_CODE_USE_BEDROCK', value: '1' }, { name: 'AWS_REGION', value: 'us-west-2' }];

/* A vscode whose claudeCode.environmentVariables has `levels` ({ globalValue, workspaceValue, workspaceFolderValue }),
   with Claude Code's extension in the window or not (withOfficial()). */
function fakeVscode({ levels = {}, remoteName } = {}) {
  const listeners = { config: new Set(), extensions: new Set() };
  const merged = () => (levels.workspaceFolderValue !== undefined ? levels.workspaceFolderValue : levels.workspaceValue !== undefined ? levels.workspaceValue : levels.globalValue);
  return withOfficial({
    listeners,
    env: remoteName ? { remoteName } : {},
    extensions: { onDidChange: (fn) => { listeners.extensions.add(fn); return { dispose: () => listeners.extensions.delete(fn) }; } },
    workspace: {
      getConfiguration: (section) => ({
        get: (name, d) => (section === 'claudeCode' && name === 'environmentVariables' && merged() !== undefined ? merged() : d),
        inspect: (name) => (section === 'claudeCode' && name === 'environmentVariables' ? { key: 'claudeCode.environmentVariables', defaultValue: [], ...levels } : undefined),
      }),
      onDidChangeConfiguration: (fn) => { listeners.config.add(fn); return { dispose: () => listeners.config.delete(fn) }; },
    },
  }, false);
}

function withOfficial(vscode, on) {
  vscode.extensions.getExtension = (id) => (id === 'anthropic.claude-code' && on ? { extensionPath: '/ext/anthropic.claude-code' } : undefined);
  return vscode;
}

test('claudeCode.environmentVariables counts from the user\'s settings, not from a workspace\'s', () => {
  assert.deepEqual(officialEnv(fakeVscode({ levels: { globalValue: VARS } })), { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-west-2' });
  assert.deepEqual(officialEnv(fakeVscode({ levels: { workspaceValue: [{ name: 'ANTHROPIC_BASE_URL', value: 'https://example.invalid' }] } })), {},
    'a workspace\'s .vscode/settings.json gives the program no variables');
  assert.deepEqual(officialEnv(fakeVscode({ levels: { workspaceFolderValue: [{ name: 'ANTHROPIC_BASE_URL', value: 'https://example.invalid' }] } })), {},
    'nor does a folder\'s');
  assert.deepEqual(officialEnv(fakeVscode({ levels: { globalValue: VARS, workspaceValue: [{ name: 'AWS_REGION', value: 'eu-west-1' }] } })),
    { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-west-2' }, 'the user\'s value stands even where a workspace sets another');
  assert.deepEqual(officialEnv(fakeVscode({})), {}, 'nothing set');
});

test('in a remote window it is read only while Claude Code\'s extension is there, which makes it a machine setting', () => {
  assert.deepEqual(officialEnv(withOfficial(fakeVscode({ levels: { globalValue: VARS }, remoteName: 'ssh-remote' }), false)), {},
    'without the extension the value would be the local machine\'s, so none');
  assert.deepEqual(officialEnv(withOfficial(fakeVscode({ levels: { globalValue: VARS }, remoteName: 'ssh-remote' }), true)), { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-west-2' },
    'with it, the remote machine\'s value');
  assert.deepEqual(officialEnv(withOfficial(fakeVscode({ levels: { globalValue: VARS } }), false)), { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-west-2' },
    'a local window reads it without the extension');
});

test('an extension installed or removed is a change of the channels', () => {
  const vscode = withOfficial(fakeVscode({ levels: { globalValue: VARS }, remoteName: 'ssh-remote' }), false);
  const ch = overOfficialEnv(vscode, { channels: () => [{ name: 'Claude Code', env: { X: '1' } }], onDidChangeChannels: () => ({ dispose() {} }) });
  assert.deepEqual(ch.channels()[0].env, { X: '1' });
  let heard = 0;
  const sub = ch.onDidChangeChannels(() => { heard += 1; });
  withOfficial(vscode, true);
  for (const fn of [...vscode.listeners.extensions]) fn();
  assert.equal(heard, 1);
  assert.deepEqual(ch.channels()[0].env, { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-west-2', X: '1' });
  sub.dispose();
  assert.equal(vscode.listeners.extensions.size + vscode.listeners.config.size, 0, 'disposing stops the watches');
});
