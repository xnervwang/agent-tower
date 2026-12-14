// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Claude Code source of the chat pages (chat/src/host/engine-source.js) hands on from the Claude Code engine:
 * what deleting a conversation removes, for the delete confirmation, and how many processes have a conversation open,
 * through the backend's normalisation (chat/src/host/backend.js normInfo) to the session list's row
 * (src/session-list.js sessionOf). Against stand-ins for VS Code, Agent Tower, the engine module and the session
 * manager.
 */
const path = require('path');

const CC = 'c1a0d000-1111-4222-8333-444455550001';
const CC2 = 'c1a0d000-1111-4222-8333-444455550002';
const CX = '01a20000-0000-7000-8000-0000000d0001';

module.exports = async ({ eq, root, tmp }) => {
  const { registerAll } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  const { createBackend, normInfo } = require(path.join(root, 'chat', 'src', 'host', 'backend.js'));
  const { sessionOf } = require(path.join(root, 'src', 'session-list.js'));

  const rows = [
    { id: CC, title: 'Parser', cwd: '/w', createdAt: 1, lastActiveAt: 900, status: 'idle', processes: 2 },
    { id: CC2, title: 'Docs', cwd: '/w', createdAt: 1, lastActiveAt: 800, status: 'idle', processes: 1 },
    { id: CX, title: 'Codex', cwd: '/w', createdAt: 1, lastActiveAt: 700, status: 'idle', kind: 'user' },
  ];
  const engines = { [CC]: 'claude', [CC2]: 'claude', [CX]: 'codex' };
  /* The Claude Code engine's describeDeletion(ids) (src/engines/claude/index.js), recording what it is asked. */
  const asked = [];
  let fails = null;
  const claude = {
    describeDeletion: async (...args) => {
      asked.push(args);
      if (fails) throw fails;
      return args[0].map((sessionId) => ({ sessionId, what: '1 transcript, 2 file checkpoints, the work plan (4.2 KB)' }));
    },
  };
  const backend = createBackend({ load: () => ({
    create: () => ({
      listSessions: async () => rows,
      onDidChangeSessions: () => ({ dispose() {} }),
      engineOf: (id) => engines[id] || '',
      engine: (id) => (id === 'claude' ? claude : null),
      renameSession: async () => {},
      deleteSession: async () => {},
    }),
  }) });
  const registered = [];
  const core = { registerSource: (s) => { registered.push(s); return { accepted: true, registration: { dispose() {} } }; } };
  const vscode = {
    Uri: { file: (fsPath) => ({ fsPath }) },
    extensions: { getExtension: () => undefined },
    workspace: { isTrusted: true },
    window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } },
  };
  const manager = { has: () => false, snapshot: () => null, get: () => null, list: () => [], panelOf: () => null, send: () => {}, onDidChange: () => ({ dispose() {} }) };
  const logged = [];
  const all = registerAll({ vscode, core, backend, manager, open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '',
    folders: () => ['/w'], installed: () => false, log: (l) => logged.push(l), env: {}, home: tmp('claude-source-home') });
  const cc = registered.find((s) => s.id === 'claude-code');

  /* ── what deleting removes ── */
  eq(typeof cc.describeDeletion, 'function', 'the Claude Code source says what deleting a conversation removes, as the Codex source does');
  eq([await cc.describeDeletion([CC]), asked], [[], []], 'before the backend has made its engines, it has nothing to say and asks nothing');
  await cc.listSessions({ folders: ['/w'] });
  eq(await cc.describeDeletion([CC, CX, CC2, '']), [{ sessionId: CC, what: '1 transcript, 2 file checkpoints, the work plan (4.2 KB)' },
    { sessionId: CC2, what: '1 transcript, 2 file checkpoints, the work plan (4.2 KB)' }],
  'once it has, the confirmation has the engine\'s line for each Claude Code conversation');
  eq(asked, [[[CC, CC2]]], 'the engine is asked for this agent\'s conversations only, and without the plan folder, since it finds the work plan files itself');
  asked.length = 0;
  eq([await cc.describeDeletion([CX]), asked], [[], []], 'with none of its own among them it asks nothing');
  fails = new Error('the transcript folder cannot be read');
  eq([await cc.describeDeletion([CC]), logged.some((l) => /what deleting removes: the transcript folder cannot be read/.test(l))], [[], true],
    'when the engine fails, the confirmation goes without its line and the failure is logged');
  fails = null;

  /* ── how many processes have it open ── */
  eq([normInfo({ id: CC, processes: 3 }).processes, ...[1, 0, -2, 2.5, '2', null].map((processes) => 'processes' in normInfo({ id: CC, processes }))],
    [3, false, false, false, false, false, false], 'the backend keeps a count of more than one process, and drops one of one or of another shape');
  const listed = (await cc.listSessions({ folders: ['/w'] })).sessions;
  const row = (id) => listed.find((s) => s.sessionId === id) || {};
  eq([row(CC).processes, 'processes' in row(CC2)], [2, false], 'a Claude Code row open in two processes says so; one open in one says nothing');
  eq(sessionOf(row(CC)).processes, 2, 'and the session list takes the count, which it draws as "2 processes" with its hover');
  const { toSession } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  eq(toSession(normInfo({ id: CC, processes: 250 }), null).processes, 99, 'a count is at most 99');
  all.dispose();
};
