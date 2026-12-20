// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's row in the session list, which draws the supervisor's icon, for the Codex and Claude Code sources of
 * the chat pages (chat/src/host/engine-source.js): a row the engine lists and one open here before the engine lists it
 * both say steward when deps.steward names them, and a change of supervisors makes both sources list their rows again.
 */
const path = require('path');

const CODEX_LEAD = '01a20000-0000-7000-8000-0000000e0001';
const CODEX_PLAIN = '01a20000-0000-7000-8000-0000000e0002';
const CODEX_NEW = '01a20000-0000-7000-8000-0000000e0003';
const CLAUDE_LEAD = 'c1a0d000-1111-4222-8333-4444555e0001';
const CLAUDE_PLAIN = 'c1a0d000-1111-4222-8333-4444555e0002';

module.exports = async ({ eq, root, tmp }) => {
  const { registerAll } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  const { createBackend } = require(path.join(root, 'chat', 'src', 'host', 'backend.js'));

  const rows = [
    { id: CODEX_LEAD, title: 'Lead', cwd: '/w', createdAt: 1, lastActiveAt: 900, status: 'idle', kind: 'user' },
    { id: CODEX_PLAIN, title: 'Plain', cwd: '/w', createdAt: 1, lastActiveAt: 800, status: 'idle', kind: 'user' },
    { id: CLAUDE_LEAD, title: 'Claude lead', cwd: '/w', createdAt: 1, lastActiveAt: 700, status: 'idle' },
    { id: CLAUDE_PLAIN, title: 'Claude plain', cwd: '/w', createdAt: 1, lastActiveAt: 600, status: 'idle' },
  ];
  const engines = { [CODEX_LEAD]: 'codex', [CODEX_PLAIN]: 'codex', [CODEX_NEW]: 'codex', [CLAUDE_LEAD]: 'claude', [CLAUDE_PLAIN]: 'claude' };
  const backend = createBackend({ load: () => ({
    create: () => ({ listSessions: async () => rows, onDidChangeSessions: () => ({ dispose() {} }), engineOf: (id) => engines[id] || '', engine: () => null }),
  }) });
  const registered = [];
  const core = { registerSource: (s) => { registered.push(s); return { accepted: true, registration: { dispose() {} } }; } };
  const vscode = {
    Uri: { file: (fsPath) => ({ fsPath }) },
    extensions: { getExtension: () => undefined },
    workspace: { isTrusted: true },
    window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } },
  };
  /* A Codex conversation open here that the engine does not list yet. */
  const fresh = { sessionId: CODEX_NEW, title: 'New conversation', named: false, cwd: '/w', activity: 'stopped', lastActiveAt: 950, running: true };
  const manager = {
    has: (id) => id === CODEX_NEW, snapshot: (id) => (id === CODEX_NEW ? { ...fresh } : null), get: () => null, list: () => [{ ...fresh }],
    panelOf: () => null, send: () => {}, onDidChange: () => ({ dispose() {} }),
  };
  const crowned = new Set([CODEX_LEAD, CODEX_NEW, CLAUDE_LEAD]);
  const all = registerAll({ vscode, core, backend, manager, open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '',
    folders: () => ['/w'], log: () => {}, env: {}, home: tmp('crown-rows-home'), steward: (id) => crowned.has(id) });
  try {
    const codex = registered.find((s) => s.id === 'codex');
    const claude = registered.find((s) => s.id === 'claude-code');
    const stewards = async (source) => Object.fromEntries((await source.listSessions({ folders: ['/w'] })).sessions.map((s) => [s.sessionId, s.steward === true]));
    eq(await stewards(codex), { [CODEX_LEAD]: true, [CODEX_PLAIN]: false, [CODEX_NEW]: true },
      'a Codex supervisor\'s row says steward, as does one open here before the engine lists it, and a row of no supervisor does not');
    eq(await stewards(claude), { [CLAUDE_LEAD]: true, [CLAUDE_PLAIN]: false }, 'and so does a Claude Code supervisor\'s row');

    const fired = [];
    codex.onDidChangeSessions(() => fired.push('codex'));
    claude.onDidChangeSessions(() => fired.push('claude-code'));
    all.stewardsChanged();
    eq(fired.sort(), ['claude-code', 'codex'], 'a change of supervisors has both sources list their rows again, so that the supervisor\'s icon shows at once');
  } finally {
    all.dispose();
  }
};
