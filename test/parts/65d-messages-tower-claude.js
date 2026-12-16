// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat pages' Claude Code source declares no channel of its own (chat/src/host/engine-source.js), so a message
 * between two Claude Code conversations of Agent Tower goes on Agent Tower's channel (src/messages.js route()), and the
 * messages skill every agent loads says so. Should the source ever offer Claude Code's SendMessage as a channel, the
 * first check fails here, and the sentence of the skill checked below has to change with it.
 */
const fs = require('fs');
const path = require('path');

const A = 'a1b2c3d4-1111-4222-8333-444455556661';
const B = 'a1b2c3d4-1111-4222-8333-444455556662';
const SKILL_LINE = 'for each conversation they run, the list gives Agent Tower as the way to send, even between two Claude Code conversations';

module.exports = async ({ eq, root, tmp }) => {
  const { registerAll } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  const messages = require(path.join(root, 'src', 'messages.js'));
  const registered = [];
  const none = () => ({ dispose() {} });
  const deps = {
    vscode: {
      Uri: { file: (fsPath) => ({ fsPath }) },
      extensions: { getExtension: () => undefined },
      workspace: { isTrusted: true },
      window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: none } },
    },
    core: {
      registerSource: (s) => { registered.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
    },
    backend: { listSessions: async () => [], onDidChangeSessions: none, engineOf: () => 'claude', renameSession: async () => {}, deleteSession: async () => {} },
    manager: { has: () => true, snapshot: () => null, list: () => [], panelOf: () => null, send: () => {}, onDidChange: none },
    open: async () => true,
    create: async () => '',
    shownIn: () => 'tab',
    isChatTab: () => false,
    sessionOfUri: () => '',
    folders: () => [],
    log: () => {},
    env: {},
    home: tmp('tower-claude-home'),
    onDidChangeHost: none,
    sidebarFront: () => '',
    goesOn: () => false,
    onDidChangeSidebar: none,
    messages: { madeRequest: async () => true },
  };
  const all = registerAll(deps);
  try {
    const cc = registered.find((s) => s.id === 'claude-code');
    const end = (sessionId) => ({ sourceId: 'claude-code', sessionId, source: cc, label: 'Claude Code' });
    eq([!!cc, cc && cc.messaging.generic, cc && cc.messaging.channels.length, cc && messages.route(end(A), end(B))],
      [true, true, 0, { channel: 'agent-tower' }],
      'the chat pages\' Claude Code source offers no channel of its own, so two of its conversations message each other through Agent Tower');
  } finally {
    all.dispose();
  }

  const copies = ['shared/plugin/skills/messages/SKILL.md', 'chat/claude-plugin/agent-work-plan/skills/messages/SKILL.md',
    'chat/codex-plugin/agent-work-plan/skills/messages/SKILL.md', 'chat/opencode-plugin/skills/messages/SKILL.md'];
  eq(copies.filter((f) => !fs.readFileSync(path.join(root, f), 'utf8').includes(SKILL_LINE)), [],
    'and the messages skill of every agent says the list gives Agent Tower as the way to send between two Claude Code conversations');
};
