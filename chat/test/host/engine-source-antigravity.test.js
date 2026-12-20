// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Antigravity conversations' source for the session list (src/host/engine-source.js AGENTS): registered as
 * 'antigravity', its home ~/.gemini and its plans in the work plan plugin's data folder there, as the other agents'
 * are in theirs; its rows can be opened, made and forked, not renamed, deleted or started as temporary ones, which agy
 * cannot do. It reads no work plan until there is a plugin to write one (chat/index.js planOn).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { createEngineSource, planDirFor, AGENTS } = require('../../src/host/engine-source');

const vscode = {
  Uri: { file: (p) => ({ fsPath: p }) },
  extensions: { getExtension: () => undefined },
  workspace: { isTrusted: true },
  window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } },
};
const deps = (more = {}) => ({
  vscode, log: () => {}, isChatTab: () => false, sessionOfUri: () => '', folders: () => [],
  backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => '' },
  manager: { has: () => false, snapshot: () => null, list: () => [], onDidChange: () => ({ dispose() {} }) },
  ...more,
});

test('Antigravity is the third agent with a source of its own, its plans under ~/.gemini', () => {
  assert.deepEqual(AGENTS.map((a) => [a.engine, a.id, a.label]), [['claude', 'claude-code', 'Claude Code'], ['codex', 'codex', 'Codex'], ['antigravity', 'antigravity', 'Antigravity']]);
  const agent = AGENTS.find((a) => a.engine === 'antigravity');
  assert.equal(agent.home({}, '/home/u'), path.join('/home/u', '.gemini'));
  assert.equal(agent.extension, undefined, 'there is no official extension to look for');
  assert.equal(planDirFor(agent, { env: {}, home: '/home/u' }), path.join('/home/u', '.gemini', 'plugins', 'data', 'agent-work-plan-agent-tower'));
});

test("its rows open, start and fork conversations, and offer no rename, delete or temporary conversation", () => {
  const agent = AGENTS.find((a) => a.engine === 'antigravity');
  const s = createEngineSource(agent, deps({ fork: async () => true }));
  try {
    assert.equal(s.source.id, 'antigravity');
    assert.equal(s.source.label, 'Antigravity');
    const a = s.source.sessionActions;
    assert.deepEqual([a.open, a.create, a.rename, a.delete, a.temporary, a.own.map((x) => x.id)], [['tab', 'sidebar'], ['tab', 'sidebar'], false, false, [], ['fork']]);
  } finally { s.dispose(); }
  for (const engine of ['claude', 'codex']) {
    const other = createEngineSource(AGENTS.find((x) => x.engine === engine), deps());
    try {
      const a = other.source.sessionActions;
      assert.deepEqual([a.rename, a.delete], [true, true], `${engine}'s rows keep Rename and Delete`);
      assert.ok(a.temporary.length > 0, `${engine}'s rows keep the temporary conversations`);
    } finally { other.dispose(); }
  }
});

test('with planOn saying no, it lists no plan for its conversations and offers no supervising', () => {
  const agent = AGENTS.find((a) => a.engine === 'antigravity');
  const s = createEngineSource(agent, deps({ planOn: (engine) => engine !== 'antigravity', supervise: { madeRequest: () => null }, supervises: () => true }));
  try {
    assert.equal(s.source.planPath('00000000-0000-4000-8000-000000000001'), null);
    assert.equal(s.source.features.includes('supervise'), false);
  } finally { s.dispose(); }
});
