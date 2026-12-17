// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The close action of the Claude Code and Codex sources (src/host/engine-source.js), which Agent Tower's
 * closeConversation() sends, and with it a supervisor's close the conversation host passes to the window: a chat tab
 * VS Code restored with its window and nobody has looked at since has no page yet, and its tab closes as a shown one's
 * does, as the OpenCode source closes it (src/host/session-source.js). A conversation with no tab here is still not
 * closed.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('the Claude Code and Codex sources close a chat tab restored here and not looked at yet, and none that is not here', async (t) => {
  const { registerAll } = require('../../src/host/engine-source');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'na-close-restored-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const engines = { 'cc-restored': 'claude', 'cc-elsewhere': 'claude', 'cx-restored': 'codex', 'cx-elsewhere': 'codex' };
  const restoredHere = new Set(['cc-restored', 'cx-restored']);
  const closed = [];
  const backend = { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: (id) => engines[id] || '', engine: () => null, engines: () => [], canFork: () => false };
  const manager = { has: () => false, snapshot: () => null, get: () => null, list: () => [], panelOf: () => null, send: () => {}, onDidChange: () => ({ dispose() {} }) };
  const plain = { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
    window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } };
  const regs = [];
  const all = registerAll({ vscode: plain, core: { registerSource: (s) => { regs.push(s); return { accepted: true, registration: { dispose() {} } }; } }, backend, manager,
    open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '', folders: () => ['/w'], log: () => {}, env: {}, home,
    restored: (id) => restoredHere.has(id), closeTabs: async (id) => { closed.push(id); restoredHere.delete(id); return true; } });
  t.after(() => all.dispose());
  const claude = regs.find((s) => s.id === 'claude-code');
  const codex = regs.find((s) => s.id === 'codex');
  for (const [source, here, elsewhere] of [[claude, 'cc-restored', 'cc-elsewhere'], [codex, 'cx-restored', 'cx-elsewhere']]) {
    assert.deepStrictEqual((await source.runSessionAction('close', [here], {})).results, [{ sessionId: here, outcome: 'done', reason: '' }],
      `${source.id}: a tab restored here with no page closes`);
    assert.deepStrictEqual((await source.runSessionAction('close', [elsewhere], {})).results,
      [{ sessionId: elsewhere, outcome: 'refused', reason: 'Not closed: it is not shown in this window.' }], `${source.id}: one with no tab here is not closed`);
  }
  assert.deepStrictEqual(closed, ['cc-restored', 'cx-restored'], 'the restored tabs were closed, and nothing else');
});
