// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A row whose conversation's latest turn ended with quiet replies only (a Session's `quietAt`, src/session-list.js):
 * with no other reply nobody saw, the list counts it seen up to then, so that the quiet reply does not show unread once
 * its source can no longer tell it from a reply, as after its tab closed or the window reloaded. One with a reply
 * nobody saw, or marked unread, stays unread; Mark as Read covers the quiet reply too; a reply after it is unread.
 */
const path = require('path');

const DAY = 24 * 3600e3;

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const now0 = 400 * DAY;
  let clock = now0;
  const now = () => clock;

  const { vscode } = fake.create({ trusted: true });
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws-quiet')) }];
  const shared = tmp('shared-quiet');
  const entries = [];
  const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
  const host = { vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(),
    shared: (name) => path.join(shared, name), asksOf: () => false, open: async () => 'sent', settings: () => ({}) };
  const ev = new fake.EventEmitter();
  const conv = (id) => ({ sessionId: id, title: id, cwd: '/w', running: false, activity: 'stopped', createdAt: now0 - 30 * DAY, lastActiveAt: now0 - 60e3, lastReplyAt: now0 - 60e3 });
  const codex = {
    protocol: 1, id: 'codex', label: 'codex', features: ['sessions', 'sessionSeen'], sessions: ['a', 'b', 'c', 'd'].map(conv),
    listSessions: async () => ({ sessions: codex.sessions.map((s) => ({ ...s })), cursor: null }),
    onDidChangeSessions: ev.event,
    sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] },
    runSessionAction: async (action, ids) => ({ results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }),
    noteSeen: () => {},
  };
  entries.push({ id: 'codex', source: codex });
  const of = (id) => codex.sessions.find((s) => s.sessionId === id);
  const key = (id) => JSON.stringify(['codex', id]);
  const list = L.createSessionList(host, { now, since: now0 - 300 * DAY });
  try {
    await list.refresh();
    await list.act('markRead', ['a', 'b', 'c', 'd'].map(key));
    await list.refresh();
    eq(list.unreadFor('codex', ['a', 'b', 'c', 'd']), [], 'every reply seen to begin with');

    clock = now0 + 10e3;
    /* a: a quiet turn. b and d: a reply nobody saw, then a quiet turn. c: marked unread, then a quiet turn. */
    of('a').quietAt = now0 + 5e3;
    Object.assign(of('b'), { lastReplyAt: now0 + 2e3, quietAt: now0 + 5e3 });
    Object.assign(of('d'), { lastReplyAt: now0 + 2e3, quietAt: now0 + 5e3 });
    await list.act('markUnread', [key('c')]);
    of('c').quietAt = now0 + 5e3;
    await list.refresh({ relist: true });
    eq(list.unreadFor('codex', ['a', 'b', 'c', 'd']), ['b', 'c', 'd'], 'with the quiet reply left out of its last reply, only a reply nobody saw or the mark makes a row unread');
    await list.act('markRead', [key('d')]);

    /* The source lists the quiet reply as the last reply and says nothing of the quiet turn, as a closed tab leaves it. */
    for (const s of codex.sessions) { s.lastReplyAt = now0 + 4e3; delete s.quietAt; }
    await list.refresh({ relist: true });
    eq(list.unreadFor('codex', ['a', 'b', 'c', 'd']), ['b', 'c'],
      'the quiet reply stays read once its source can no longer tell it apart, also after Mark as Read; the reply nobody saw and the mark stay unread');

    of('a').lastReplyAt = now0 + 20e3;
    clock = now0 + 30e3;
    await list.refresh({ relist: true });
    eq(list.unreadFor('codex', ['a']), ['a'], 'a reply after the quiet turn is unread');
  } finally { list.dispose(); }
};
