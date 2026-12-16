// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code and Codex sources (chat/src/host/engine-source.js) and the chat sidebar brought forward after the chat
 * tab in front (deps.sidebarAhead): the sidebar's conversation is the one in front while the tab is still the active
 * one, as the Claude Code panel's Next Session steps from the chat page focused last, unless a tab not ours is in front;
 * reveal() brings a page forward through deps.bringForward; and a conversation open here with no message yet is marked
 * `blank` in the session list, for Next and Previous Conversation to pass over.
 */
const path = require('path');

const CC1 = '11111111-1111-4111-8111-111111111111';
const CC2 = '22222222-2222-4222-8222-222222222222';
const NEW = '33333333-3333-4333-8333-333333333333';
const SENT = '44444444-4444-4444-8444-444444444444';
const CX = '019a0000-0000-7000-8000-0000000000c1';

module.exports = async ({ eq, tmp, root }) => {
  const { registerAll } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  const vscode = {
    Uri: { file: (fsPath) => ({ fsPath }) },
    extensions: { getExtension: () => undefined },
    workspace: { isTrusted: true },
    window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } },
  };
  const chatTab = (id) => ({ kind: 'chat', input: { uri: { id } } });
  const registered = [];
  const core = { registerSource: (s) => { registered.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; } };
  const engines = { [CC1]: 'claude', [CC2]: 'claude', [NEW]: 'claude', [SENT]: 'claude', [CX]: 'codex' };
  const rows = [
    { id: CC1, engine: 'claude', title: 'In the tab', cwd: '/w', createdAt: 100, lastActiveAt: 500, status: 'idle', lastUserAt: 400 },
    { id: CC2, engine: 'claude', title: 'In the sidebar', cwd: '/w', createdAt: 100, lastActiveAt: 400, status: 'idle', lastUserAt: 300 },
  ];
  const backend = { listSessions: async () => rows, onDidChangeSessions: () => ({ dispose() {} }), engineOf: (id) => engines[id] || '' };
  const snap = (id, o = {}) => ({ sessionId: id, title: 'New conversation', named: false, cwd: '/w', activity: 'idle', state: 'idle', running: true, lastActiveAt: 600, ...o });
  const snaps = new Map([[CC1, snap(CC1, { lastUserAt: 400 })], [CC2, snap(CC2, { lastUserAt: 300 })], [NEW, snap(NEW)], [SENT, snap(SENT, { lastUserAt: 650 })]]);
  const panels = new Map([[CC1, { viewColumn: 1, reveal: () => revealed.push(CC1) }]]);
  const revealed = [], forwarded = [];
  let ahead = null;
  const sideFired = [];
  const deps = {
    vscode, core, backend,
    manager: { has: (id) => snaps.has(id), snapshot: (id) => (snaps.has(id) ? { ...snaps.get(id) } : null), list: () => [...snaps.values()].map((s) => ({ ...s })),
      panelOf: (id) => panels.get(id) || null, send: () => {}, onDidChange: () => ({ dispose() {} }) },
    open: async () => true, create: async () => '', shownIn: (id) => (id === CC2 ? 'sidebar' : 'tab'),
    isChatTab: (tab) => !!tab && tab.kind === 'chat', sessionOfUri: (uri) => (uri && uri.id) || '',
    folders: () => ['/w'], log: () => {}, env: {}, home: tmp('engine-source-ahead-home'),
    sidebarFront: () => CC2, sidebarAhead: () => ahead, onDidChangeSidebar: (fn) => { sideFired.push(fn); return { dispose() {} }; },
    bringForward: (p) => forwarded.push(p),
  };
  const all = registerAll(deps);
  const claude = registered.find((s) => s.id === 'claude-code');
  const codex = registered.find((s) => s.id === 'codex');
  const seen = [];
  claude.onDidFocus((e) => seen.push(e.sessionId));

  vscode.window.tabGroups.activeTabGroup.activeTab = chatTab(CC1);
  eq([claude.isFocused(CC1), claude.isFocused(CC2)], [true, false], 'with the sidebar behind, the chat tab in front is the conversation in front');
  ahead = CC2;
  for (const fn of sideFired) fn();
  eq([claude.isFocused(CC1), claude.isFocused(CC2), codex.isFocused(CC2), seen], [false, true, false, [CC2]],
    'the sidebar brought forward after the tab: its conversation is in front though the tab is still the active one, and that is reported');
  ahead = '';
  eq([claude.isFocused(CC1), claude.isFocused(CC2)], [false, false], 'the sidebar in front with no conversation: none of them');
  ahead = CC2;
  vscode.window.tabGroups.activeTabGroup.activeTab = { kind: 'text' };
  eq(claude.isFocused(CC2), false, 'a tab not ours in front puts the sidebar behind whatever it was');

  eq([await claude.reveal(CC1), forwarded.length, revealed.length], [true, 1, 0], 'reveal brings a conversation\'s page forward through bringForward');

  const listed = (await claude.listSessions({ folders: ['/w'] })).sessions;
  const blank = (id) => (listed.find((s) => s.sessionId === id) || {}).blank === true;
  eq([NEW, SENT, CC1, CC2].map(blank), [true, false, false, false],
    'a conversation open here with no message yet is blank; one the user wrote to, or that its engine lists with messages, is not');
  all.dispose();
};
