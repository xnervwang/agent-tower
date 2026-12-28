// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window's tables that name each agent, for an Antigravity conversation: its instructions file (agy reads a folder's
 * GEMINI.md), its name in the words a refused model change and a conversation held elsewhere give, the find bar of its
 * chat tab, and the title requests, which it never takes since agy cannot rename a conversation.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

fake.install(fake.create().vscode);
const { instructionsFile } = require('../../src/host/page-entries');
const { notOffered } = require('../../src/host/set-model');
const { heldText } = require('../../src/host/chat-editor');
const { findBarTab } = require('../../src/host/find-bar-tab');
const { createRetitles, DIR } = require('../../src/host/retitle');

test("an Antigravity conversation's instructions file is the folder's GEMINI.md", () => {
  assert.equal(instructionsFile('antigravity', '/w/app'), path.join('/w/app', 'GEMINI.md'));
  assert.equal(instructionsFile('opencode', '/w/app'), path.join('/w/app', 'AGENTS.md'), "OpenCode's stays AGENTS.md");
});

test('the words of a refused model change and of a conversation open elsewhere name Antigravity', () => {
  assert.match(notOffered('antigravity', 'gemini-ultra', [{ id: 'antigravity/gemini-pro', name: 'Gemini Pro' }]),
    /^Antigravity does not offer gemini-ultra; it can switch to: Gemini Pro \(gemini-pro\)$/);
  assert.equal(heldText('', 'antigravity'), 'Open in another Antigravity process.');
});

test("an Antigravity chat tab in front has the conversation's own find bar", () => {
  assert.equal(findBarTab('a1', [{ conversation: { id: 'a1', engine: 'antigravity' }, panel: {} }]), true);
});

test('title requests in its plans folder are not taken for an Antigravity conversation, which cannot be renamed', async (t) => {
  const plans = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-agy-retitle-'));
  t.after(() => fs.rmSync(plans, { recursive: true, force: true }));
  const id = '00000000-0000-4000-8000-000000000001';
  fs.mkdirSync(path.join(plans, DIR), { recursive: true });
  const name = 'aaaaaaaaaaaaaaaa.json';
  fs.writeFileSync(path.join(plans, DIR, name), JSON.stringify({ format: 1, key: 'aaaaaaaaaaaaaaaa', agent: 'Antigravity', sessionId: id, title: 'New name', at: Date.now(), via: 'tool' }));
  const renamed = [];
  const r = createRetitles({ engine: 'antigravity', dir: () => plans, ids: () => [id], records: { get: () => null, set() {} }, confirmMs: 0,
    rename: async (sid, title) => { renamed.push([sid, title]); } });
  t.after(() => r.dispose());
  r.opened();
  assert.equal(r.watching(), false, 'its plans folder is not watched');
  await r.take(name);
  r.scan();
  assert.deepEqual(renamed, []);
  assert.deepEqual(fs.readdirSync(path.join(plans, DIR)), [name], 'and the request is left as it was');
});

test('a message waits for an Antigravity conversation in the words of an OpenCode one: its approval or question is on its page here', () => {
  const { busyReason } = require('../../src/host/engine-source');
  const waiting = (waitingFor) => ({ activity: 'waiting', waitingFor });
  assert.deepEqual([busyReason(waiting({ kind: 'permission', tool: 'bash' }), 'antigravity'), busyReason(waiting({ kind: 'question' }), 'antigravity')],
    [busyReason(waiting({ kind: 'permission', tool: 'bash' }), 'opencode'), busyReason(waiting({ kind: 'question' }), 'opencode')]);
});

test("an agent whose program cannot rename, delete or start a temporary conversation has rows that offer none of these", () => {
  const { createEngineSource } = require('../../src/host/engine-source');
  const vscode = { Uri: { file: (p) => ({ fsPath: p }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
    window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } };
  const agent = { engine: 'antigravity', id: 'antigravity', label: 'Antigravity', planDir: 'agent-work-plan-agent-tower', home: () => os.tmpdir(), rename: false, remove: false, temporary: false };
  const s = createEngineSource(agent, { vscode, log: () => {}, isChatTab: () => false, sessionOfUri: () => '', folders: () => [],
    backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => '' },
    manager: { has: () => false, snapshot: () => null, list: () => [], onDidChange: () => ({ dispose() {} }) } });
  try {
    const a = s.source.sessionActions;
    assert.deepEqual([a.rename, a.delete, a.temporary, a.create], [false, false, [], ['tab', 'sidebar']]);
  } finally { s.dispose(); }
});
