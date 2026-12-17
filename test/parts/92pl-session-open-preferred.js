// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A row picked in the session list that names no place, of a conversation last closed in this window in a tab: a
 * source whose first place follows a setting (`openAsSet`, as Agent Tower's Claude Code and OpenCode chat pages give
 * it for agentTower.chat.preferredLocation) opens it at that first place, the sidebar here, as Claude Code's session
 * list honours its preferred location; any other source opens it where it was closed. Reopen Closed still opens it
 * where it was closed.
 */
const path = require('path');

const DAY = 24 * 3600e3;
const A = '6d1e2f3a-0000-4000-8000-0000000000a1';

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const now0 = 500 * DAY;
  const now = () => now0;

  async function placeOfPick(openAsSet, how) {
    const { vscode } = fake.create({ trusted: true });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp(`ws-open-preferred-${openAsSet}-${how}`)) }];
    const shared = tmp(`shared-open-preferred-${openAsSet}-${how}`);
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
    const memento = fake.memento();
    const key = JSON.stringify(['claude-code', A]);
    await memento.update('agentTower.sessions.closed', [{ k: key, s: 'claude-code', id: A, title: 'Lead', where: 'tab', at: now0 - 1000 }]);
    const listHost = { vscode, registry, trusted: () => true, memento, globalMemento: fake.memento(),
      shared: (name) => path.join(shared, name), asksOf: () => false, open: async () => 'sent', settings: () => ({}) };
    const ev = new fake.EventEmitter();
    const opened = [];
    const source = {
      protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['sessions', 'shows'], shows: () => false,
      listSessions: async () => ({ sessions: [{ sessionId: A, title: 'Lead', cwd: '/w', running: false, activity: 'stopped', createdAt: now0 - DAY, lastActiveAt: now0 - 2000, elsewhere: [] }], cursor: null }),
      onDidChangeSessions: ev.event,
      sessionActions: { open: ['sidebar', 'tab'], ...(openAsSet ? { openAsSet: true } : {}), create: [], rename: false, delete: false, own: [] },
      runSessionAction: async (action, ids, args) => { if (action === 'open') opened.push(args && args.where); return { results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }; },
    };
    entries.push({ id: 'claude-code', source });
    const list = L.createSessionList(listHost, { now, since: now0 - 300 * DAY });
    try {
      await list.refresh({ relist: true });
      if (how === 'reopen') await list.reopenLast();
      else await list.open(key);
    } finally {
      if (typeof list.dispose === 'function') list.dispose();
    }
    return opened;
  }

  eq(await placeOfPick(true, 'pick'), ['sidebar'], 'a source that opens as its setting says: at its first place, not where it was closed');
  eq(await placeOfPick(false, 'pick'), ['tab'], 'any other source: where it was last closed in this window');
  eq(await placeOfPick(true, 'reopen'), ['tab'], 'Reopen Closed: where it was closed');
};
