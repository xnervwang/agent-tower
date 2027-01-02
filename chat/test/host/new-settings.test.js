// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The settings of each agent's new conversations in a window (src/host/new-settings.js): what the engines' settings
 * objects give the router, where Set as default for new conversations and Choose Model for New Conversations write
 * them, and agentTower.chat.model, the one model setting of every agent, carried to the model setting of the agent it
 * names at each level that sets it (the user's, the workspace's, each folder's of a multi-root workspace), then taken
 * out there: a value of each agent, one that names no agent's model, an empty one, one the new setting already has;
 * and the two settings that are gone with nothing to carry them to, taken out at each level (takeGone).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const ns = require('../../src/host/new-settings');

const OLD = 'agentTower.chat.model';
const T = { Global: 1, Workspace: 2, WorkspaceFolder: 3 };

/* A window with the user's, the workspace's and, by folder name, each folder's settings; `multi` makes it a multi-root
   workspace. `refuse` names the keys a write of fails. */
function fake({ user = {}, workspace = {}, folders = {}, multi = false, refuse = [] } = {}) {
  const writes = [];
  const levels = { 1: user, 2: workspace };
  const names = Object.keys(folders);
  const vscode = {
    ConfigurationTarget: T,
    workspace: {
      workspaceFolders: names.length ? names.map((n) => ({ name: n, uri: { fsPath: `/w/${n}`, name: n } })) : [{ name: 'w', uri: { fsPath: '/w' } }],
      workspaceFile: multi ? { fsPath: '/w/w.code-workspace' } : undefined,
      getConfiguration: (section, resource) => {
        const full = (k) => (section ? `${section}.${k}` : k);
        const folder = resource && folders[resource.name] ? folders[resource.name] : null;
        return {
          get: (k, d) => { const f = full(k); return folder && f in folder ? folder[f] : f in workspace ? workspace[f] : f in user ? user[f] : d; },
          inspect: (k) => { const f = full(k); return { key: f, globalValue: user[f], workspaceValue: workspace[f], workspaceFolderValue: folder ? folder[f] : undefined }; },
          update: async (k, v, target) => {
            const f = full(k);
            if (refuse.includes(f)) throw new Error(`cannot write ${f}`);
            writes.push([f, v, target, target === T.WorkspaceFolder && resource ? resource.name : '']);
            const at = target === T.WorkspaceFolder ? folder : levels[target];
            if (v === undefined) delete at[f]; else at[f] = v;
          },
        };
      },
    },
  };
  return { vscode, writes, user, workspace, folders };
}

test('the settings objects give each agent\'s two settings, trimmed, the model without its engine\'s prefix', () => {
  const f = fake({ user: { 'agentTower.chat.claudeNewConversationModel': ' claude/opus ', 'agentTower.chat.claudeNewConversationEffort': 'high',
    'agentTower.chat.openCodeNewConversationModel': 'amazon-bedrock/x' } });
  assert.deepEqual(ns.newSettings(f.vscode, 'claude'), { newModel: 'opus', newEffort: 'high' });
  assert.deepEqual(ns.newSettings(f.vscode, 'opencode'), { newModel: 'amazon-bedrock/x', newEffort: '' });
  assert.deepEqual(ns.newSettings(f.vscode, 'antigravity'), { newModel: '', newEffort: '' });
  const changed = (keys) => ({ affectsConfiguration: (k) => keys.includes(k) });
  assert.equal(ns.affects(changed(['agentTower.chat.codexNewConversationEffort']), 'codex'), true);
  assert.equal(ns.affects(changed(['agentTower.chat.codexNewConversationEffort']), 'claude'), false);
  assert.equal(ns.affects(changed(['agentTower.chat.antigravityNewConversationModel'])), true, 'any agent when none is named');
});

test('Set as default and Choose Model write the user\'s settings, or the workspace\'s where it sets the setting', async () => {
  const f = fake({ workspace: { 'agentTower.chat.codexNewConversationEffort': 'low' } });
  await ns.setNew(f.vscode, 'codex', { model: 'codex/gpt-5.5', effort: 'high' });
  assert.deepEqual(f.writes, [['agentTower.chat.codexNewConversationModel', 'gpt-5.5', T.Global, ''], ['agentTower.chat.codexNewConversationEffort', 'high', T.Workspace, '']]);
  f.writes.length = 0;
  await ns.setNew(f.vscode, 'codex', { model: 'gpt-5.4' });
  assert.deepEqual(f.writes, [['agentTower.chat.codexNewConversationModel', 'gpt-5.4', T.Global, '']], 'an effort not given is left alone');
});

test('the old setting in the user\'s settings goes to the model setting of the agent it names, for each agent, and is taken out', async () => {
  for (const [value, key, carried] of [
    ['claude/sonnet', 'agentTower.chat.claudeNewConversationModel', 'sonnet'],
    ['codex/gpt-5.5', 'agentTower.chat.codexNewConversationModel', 'gpt-5.5'],
    ['antigravity/gemini-3-pro', 'agentTower.chat.antigravityNewConversationModel', 'gemini-3-pro'],
    ['amazon-bedrock/us.xai.grok-4.7', 'agentTower.chat.openCodeNewConversationModel', 'amazon-bedrock/us.xai.grok-4.7'],
  ]) {
    const f = fake({ user: { [OLD]: value } });
    const done = await ns.takeOldModel({ vscode: f.vscode });
    assert.deepEqual(done, [['user', key, carried]], value);
    assert.deepEqual(f.user, { [key]: carried }, `${value}: carried, the old one gone`);
  }
});

test('the old setting in the workspace\'s settings goes to the same agent\'s setting there, each level on its own', async () => {
  const f = fake({ user: { [OLD]: 'claude/opus' }, workspace: { [OLD]: 'codex/gpt-5.5' } });
  await ns.takeOldModel({ vscode: f.vscode });
  assert.deepEqual(f.user, { 'agentTower.chat.claudeNewConversationModel': 'opus' });
  assert.deepEqual(f.workspace, { 'agentTower.chat.codexNewConversationModel': 'gpt-5.5' });
  assert.deepEqual(f.writes.map((w) => [w[0], w[2]]), [['agentTower.chat.claudeNewConversationModel', T.Global], [OLD, T.Global],
    ['agentTower.chat.codexNewConversationModel', T.Workspace], [OLD, T.Workspace]]);
});

test('each folder\'s value of a multi-root workspace goes to that folder\'s settings', async () => {
  const f = fake({ multi: true, folders: { a: { [OLD]: 'antigravity/gemini-3-flash' }, b: {} } });
  const done = await ns.takeOldModel({ vscode: f.vscode });
  assert.deepEqual(done, [['folder a', 'agentTower.chat.antigravityNewConversationModel', 'gemini-3-flash']]);
  assert.deepEqual(f.folders.a, { 'agentTower.chat.antigravityNewConversationModel': 'gemini-3-flash' });
  assert.deepEqual(f.writes.map((w) => w[3]), ['a', 'a'], 'written in folder a alone');
});

test('a value that names no agent\'s model, and an empty one, are taken out with nothing carried', async () => {
  for (const value of ['sonnet', '', '   ']) {
    const lines = [];
    const f = fake({ user: { [OLD]: value } });
    const done = await ns.takeOldModel({ vscode: f.vscode, log: (l) => lines.push(l) });
    assert.deepEqual([done, f.user], [[], {}], JSON.stringify(value));
    assert.equal(lines.some((l) => /names no agent's model/.test(l)), true, `${JSON.stringify(value)} is logged`);
  }
});

test('a model setting already set at that level is kept; the old one is taken out', async () => {
  const f = fake({ user: { [OLD]: 'claude/sonnet', 'agentTower.chat.claudeNewConversationModel': 'opus' } });
  assert.deepEqual(await ns.takeOldModel({ vscode: f.vscode }), []);
  assert.deepEqual(f.user, { 'agentTower.chat.claudeNewConversationModel': 'opus' });
});

test('one that could not be carried stays, to be carried at the next start; none set, nothing is written', async () => {
  const f = fake({ user: { [OLD]: 'codex/gpt-5.5' }, refuse: ['agentTower.chat.codexNewConversationModel'] });
  assert.deepEqual(await ns.takeOldModel({ vscode: f.vscode, log: () => {} }), []);
  assert.deepEqual(f.user, { [OLD]: 'codex/gpt-5.5' });
  const g = fake();
  await ns.takeOldModel({ vscode: g.vscode });
  assert.deepEqual(g.writes, []);
});

test('the two settings that let a Claude Code conversation reopen with Claude Code\'s defaults are taken out at each level that sets them', async () => {
  const MODEL = 'agentTower.chat.rememberModelPerConversation';
  const EFFORT = 'agentTower.chat.rememberEffortPerConversation';
  const f = fake({ user: { [MODEL]: false, [EFFORT]: true }, workspace: { [EFFORT]: false }, folders: { a: { [MODEL]: false }, b: {} }, multi: true });
  const lines = [];
  const done = await ns.takeGone({ vscode: f.vscode, log: (l) => lines.push(l) });
  assert.deepEqual(done, [['user', MODEL, false], ['user', EFFORT, true], ['workspace', EFFORT, false], ['folder a', MODEL, false]]);
  assert.deepEqual([f.user, f.workspace, f.folders.a], [{}, {}, {}], 'nothing of them is left');
  assert.equal(f.writes.some(([k]) => k !== MODEL && k !== EFFORT), false, 'and nothing else is written: they have no setting to carry them to');
  assert.equal(lines.length, 1);
  assert.match(lines[0], /rememberModelPerConversation = false \(user\)/);
  assert.deepEqual(await ns.takeGone({ vscode: f.vscode }), [], 'none set, nothing is written');
  const g = fake({ user: { [MODEL]: false }, refuse: [MODEL] });
  const said = [];
  assert.deepEqual(await ns.takeGone({ vscode: g.vscode, log: (l) => said.push(l) }), []);
  assert.match(said[0], /could not be taken out of the user settings/, 'one that could not be taken out is tried again at the next start');
});

test('what the settings of an agent\'s new conversations fix, for the model menu\'s row: the model without its engine\'s prefix and as the router names it, the effort, and the settings set', () => {
  const MODEL = 'agentTower.chat.openCodeNewConversationModel';
  const EFFORT = 'agentTower.chat.openCodeNewConversationEffort';
  const f = fake({ user: { [MODEL]: ' amazon-bedrock/fake-haiku ', 'agentTower.chat.claudeNewConversationModel': 'claude/opus',
    'agentTower.chat.codexNewConversationEffort': 'high' }, workspace: { [EFFORT]: 'max' } });
  assert.deepEqual(ns.fixedOf(f.vscode, 'opencode'), { model: 'amazon-bedrock/fake-haiku', modelId: 'amazon-bedrock/fake-haiku', effort: 'max', keys: [MODEL, EFFORT] },
    'each where it is set, the workspace\'s too');
  assert.deepEqual(ns.fixedOf(f.vscode, 'claude'), { model: 'opus', modelId: 'claude/opus', effort: '', keys: ['agentTower.chat.claudeNewConversationModel'] });
  assert.deepEqual(ns.fixedOf(f.vscode, 'codex'), { model: '', modelId: '', effort: 'high', keys: ['agentTower.chat.codexNewConversationEffort'] });
  assert.equal(ns.fixedOf(f.vscode, 'antigravity'), null, 'neither set: nothing fixed');
  assert.equal(ns.fixedOf(f.vscode, 'nonsense'), null, 'an agent with no such settings');
});

test('the row opens the Settings editor at the setting that fixes it, or at both of the agent\'s when both do', async () => {
  const f = fake({ user: { 'agentTower.chat.antigravityNewConversationModel': 'fake-pro', 'agentTower.chat.codexNewConversationModel': 'gpt-5.5',
    'agentTower.chat.codexNewConversationEffort': 'low' } });
  const ran = [];
  f.vscode.commands = { executeCommand: async (...a) => { ran.push(a); } };
  await ns.openFixed(f.vscode, 'antigravity');
  await ns.openFixed(f.vscode, 'codex');
  await ns.openFixed(f.vscode, 'claude');
  assert.deepEqual(ran, [['workbench.action.openSettings', 'agentTower.chat.antigravityNewConversationModel'],
    ['workbench.action.openSettings', 'agentTower.chat.codexNewConversation'],
    ['workbench.action.openSettings', 'agentTower.chat.claudeNewConversation']], 'one set: that one; both or none: the two of the agent');
});
