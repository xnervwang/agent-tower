// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The process wrapper and the sign-in prompt setting where Agent Tower is installed without Claude Code's extension
 * (src/host/claude-settings.js processWrapperFrom, loginPromptOff): Agent Tower's own agentTower.chat.claude.processWrapper
 * and agentTower.chat.claude.disableLoginPrompt, declared in package.json so that the Settings editor shows them and the
 * configuration API writes them, and Claude Code's claudeCode.* ones read when its own are not set; and the sign-in card
 * of a page following Agent Tower's setting (src/host/claude-extras.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const S = require('../../src/host/claude-settings');
const X = require('../../src/host/claude-extras');
const { createFakeVscode } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');

const PKG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'package.json'), 'utf8'));
const PROPS = Object.assign({}, ...[].concat(PKG.contributes.configuration).map((c) => c.properties || {}));
const OWN_WRAPPER = 'agentTower.chat.claude.processWrapper';
const OWN_PROMPT = 'agentTower.chat.claude.disableLoginPrompt';
const THEIR_WRAPPER = 'claudeCode.claudeProcessWrapper';
const THEIR_PROMPT = 'claudeCode.disableLoginPrompt';

/*
 * A vscode whose settings are `values`, by full key, as { global, workspace, folder } or a plain value for the user's
 * settings; with Claude Code's extension when `installed`, in a remote window when `remote` names one.
 */
function vs(values = {}, { installed = false, remote } = {}) {
  const levels = (key) => {
    const v = values[key];
    return v && typeof v === 'object' && !Array.isArray(v) ? v : v === undefined ? {} : { global: v };
  };
  return {
    env: { remoteName: remote },
    extensions: { getExtension: (id) => (installed && id === 'anthropic.claude-code' ? { extensionPath: '/ext/anthropic.claude-code-2.1.0' } : undefined) },
    workspace: {
      isTrusted: true,
      getConfiguration: (section) => ({
        get: (name, fallback) => {
          const l = levels(`${section}.${name}`);
          for (const v of [l.folder, l.workspace, l.global]) if (v !== undefined) return v;
          return fallback;
        },
        inspect: (name) => {
          const l = levels(`${section}.${name}`);
          return { key: `${section}.${name}`, globalValue: l.global, workspaceValue: l.workspace, workspaceFolderValue: l.folder };
        },
      }),
    },
  };
}

test('Agent Tower declares a process wrapper and a sign-in prompt setting of its own, and none of Claude Code\'s', () => {
  const w = PROPS[OWN_WRAPPER];
  const p = PROPS[OWN_PROMPT];
  assert.deepEqual([w && w.type, w && w.default, w && w.scope], ['string', '', 'machine'], 'the wrapper is a machine setting, as Claude Code\'s is');
  assert.deepEqual([p && p.type, p && p.default, p && p.scope], ['boolean', false, undefined]);
  const restricted = PKG.capabilities.untrustedWorkspaces.restrictedConfigurations;
  assert.deepEqual([restricted.includes(OWN_WRAPPER), restricted.includes(OWN_PROMPT)], [true, false], 'the wrapper decides what program runs, so Restricted Mode leaves it out');
  assert.match(w.markdownDescription, /claudeCode\.claudeProcessWrapper/);
  assert.match(p.markdownDescription, /claudeCode\.disableLoginPrompt/);
  assert.deepEqual(Object.keys(PROPS).filter((k) => k.startsWith('claudeCode.')), [], 'VS Code keeps only the first declaration of a setting, so Claude Code\'s are left to it');
  assert.deepEqual([S.KEYS.processWrapper, S.KEYS.disableLoginPrompt], [OWN_WRAPPER, OWN_PROMPT]);
});

test('without Claude Code\'s extension its process wrapper is still used in a window that is not remote', () => {
  const only = vs({ [THEIR_WRAPPER]: ' /opt/wrap ' });
  assert.deepEqual(S.processWrapperFrom(only), { value: '/opt/wrap', setting: THEIR_WRAPPER });
  const s = S.claudeSettings(only);
  assert.deepEqual([s.processWrapper, s.processWrapperSetting, s.extensionPath], ['/opt/wrap', THEIR_WRAPPER, '']);
  assert.equal(S.processWrapper(vs({ [THEIR_WRAPPER]: { workspace: '/repo/wrap' } })), '', 'a workspace\'s settings do not choose a program to run');
  assert.equal(S.processWrapper(vs({ [THEIR_WRAPPER]: 3 })), '', 'nor does a value that is not text');
  assert.equal(S.processWrapper(vs({})), '');
});

test('in a remote window without Claude Code\'s extension only Agent Tower\'s own wrapper counts', () => {
  const remote = { remote: 'ssh-remote' };
  assert.deepEqual(S.processWrapperFrom(vs({ [THEIR_WRAPPER]: '/Users/me/wrap' }, remote)), { value: '', setting: '' },
    'Claude Code\'s setting there may be the local machine\'s, naming a program of another machine');
  assert.deepEqual(S.processWrapperFrom(vs({ [THEIR_WRAPPER]: '/Users/me/wrap' }, { ...remote, installed: true })), { value: '/Users/me/wrap', setting: THEIR_WRAPPER },
    'with the extension in the window the setting is its machine setting, which VS Code keeps to the remote machine');
  assert.deepEqual(S.processWrapperFrom(vs({ [OWN_WRAPPER]: '/home/me/wrap', [THEIR_WRAPPER]: '/Users/me/wrap' }, remote)), { value: '/home/me/wrap', setting: OWN_WRAPPER });
});

test('Agent Tower\'s own wrapper comes before Claude Code\'s, and leaves it when empty', () => {
  const both = { installed: true };
  assert.deepEqual(S.processWrapperFrom(vs({ [OWN_WRAPPER]: ' /a/wrap ', [THEIR_WRAPPER]: '/c/wrap' }, both)), { value: '/a/wrap', setting: OWN_WRAPPER });
  assert.deepEqual(S.processWrapperFrom(vs({ [OWN_WRAPPER]: '  ', [THEIR_WRAPPER]: '/c/wrap' }, both)), { value: '/c/wrap', setting: THEIR_WRAPPER });
  assert.deepEqual(S.processWrapperFrom(vs({ [OWN_WRAPPER]: { workspace: '/repo/wrap' }, [THEIR_WRAPPER]: '/c/wrap' }, both)), { value: '/c/wrap', setting: THEIR_WRAPPER },
    'Agent Tower\'s is a machine setting too: a workspace\'s value does not count');
  assert.deepEqual(S.processWrapperFrom(vs({ [OWN_WRAPPER]: '/a/wrap' })), { value: '/a/wrap', setting: OWN_WRAPPER });
  const throws = { workspace: { getConfiguration: () => { throw new Error('gone'); } } };
  assert.deepEqual(S.processWrapperFrom(throws), { value: '', setting: '' });
});

test('the sign-in prompt is off as Agent Tower\'s own setting says where it is set, else as Claude Code\'s, with or without its extension', () => {
  assert.equal(S.loginPromptOff(vs({ [THEIR_PROMPT]: true })), true, 'Claude Code\'s setting is read without its extension');
  assert.equal(S.loginPromptOff(vs({ [OWN_PROMPT]: true })), true);
  assert.equal(S.loginPromptOff(vs({ [OWN_PROMPT]: false, [THEIR_PROMPT]: true })), false, 'Agent Tower\'s own, once set, decides');
  assert.equal(S.loginPromptOff(vs({ [OWN_PROMPT]: { workspace: true } })), true, 'in a workspace\'s settings too, as Claude Code\'s may be');
  assert.equal(S.loginPromptOff(vs({ [OWN_PROMPT]: { global: true, workspace: false } })), false, 'the workspace\'s value over the user\'s');
  assert.equal(S.loginPromptOff(vs({ [OWN_PROMPT]: 'yes' })), false);
  assert.equal(S.loginPromptOff(vs({})), false);
  assert.equal(S.claudeSettings(vs({ [OWN_PROMPT]: true })).disableLoginPrompt, true);
});

test('a change of either setting of each may change what the engine is given and how the program starts', () => {
  const e = (k) => ({ affectsConfiguration: (x) => x === k });
  assert.deepEqual([OWN_WRAPPER, THEIR_WRAPPER, OWN_PROMPT, THEIR_PROMPT, 'claudeCode.selectedModel'].map((k) => S.affects(e(k))), [true, true, true, true, false]);
  assert.deepEqual([OWN_WRAPPER, THEIR_WRAPPER, 'agentTower.chat.claude.channels', OWN_PROMPT].map((k) => S.launchAffected(e(k))), [true, true, true, false]);
  assert.deepEqual([OWN_PROMPT, THEIR_PROMPT, OWN_WRAPPER, 'editor.fontSize'].map((k) => S.loginPromptAffected(e(k))), [true, true, false, false]);
  assert.deepEqual([S.loginPromptAffected(null), S.launchAffected({})], [false, false]);
});

test('a page\'s sign-in card goes and comes back with Agent Tower\'s own setting, Claude Code\'s extension absent', () => {
  const vscode = createFakeVscode();
  const conv = createFakeConversation();
  Object.assign(conv, { engine: 'claude', id: 'conv-only-tower', cwd: '/w', readSessionChanges: async () => ({ files: [] }),
    options: () => [{ id: 'mode', value: 'default' }, { id: 'channel', value: 'Claude Code' }] });
  const engine = { accountInfo: () => ({ rows: [], links: [{ label: 'Sign in', command: 'agentTower.chat.signIn', arguments: ['claude'] }] }),
    onDidChangeAccountInfo: () => ({ dispose() {} }) };
  let off = false;
  vscode.extensions = { getExtension: () => undefined };
  vscode.workspace.getConfiguration = (section) => ({
    get: (k, d) => (section === 'agentTower.chat' && k === 'claude.disableLoginPrompt' ? off : d),
    inspect: (k) => (section === 'agentTower.chat' && k === 'claude.disableLoginPrompt' ? { globalValue: off } : undefined),
  });
  const changes = new Set();
  vscode.workspace.onDidChangeConfiguration = (fn) => { changes.add(fn); return { dispose: () => changes.delete(fn) }; };
  const flip = (v) => { off = v; for (const fn of changes) fn({ affectsConfiguration: (k) => k === OWN_PROMPT }); };
  const posted = [];
  const x = X.createClaudeExtras({ vscode, conversation: conv, engine: () => engine, post: (m) => posted.push(m), passesWords: true });
  const cards = () => posted.filter((m) => m.type === 'claudeSignIn');
  x.onMessage({ type: 'claudeReady' });
  assert.deepEqual(cards().pop(), { type: 'claudeSignIn', needed: true }, 'no sign-in found: the card shows');
  flip(true);
  assert.deepEqual(cards().pop(), { type: 'claudeSignIn', needed: false }, 'Agent Tower\'s setting turned on takes it away');
  flip(false);
  assert.deepEqual(cards().pop(), { type: 'claudeSignIn', needed: true }, 'and turned off brings it back');
  x.dispose();
  assert.equal(changes.size, 0);
});
