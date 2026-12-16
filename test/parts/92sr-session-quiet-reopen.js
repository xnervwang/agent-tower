// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation whose reply the user read, that answers [[quiet]] with its tab closed while the
 * conversation host runs it, and is opened again from the session list: a reply that comes with its tab behind another
 * marks its row unread at once, and the row of the quiet turn alone stays read. The rows are made as the Claude Code
 * source makes them (chat/src/host/engine-source.js toSession), from the chat page's session manager
 * (chat/src/host/session-manager.js) while the tab is open and from the host's state with it closed; the list is
 * src/session-list.js.
 */
const path = require('path');

const DAY = 24 * 3600e3;
const A = '3f2b6c1e-0000-4000-8000-00000000000c';

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const { createSessionManager } = require(path.join(root, 'chat', 'src', 'host', 'session-manager.js'));
  const { toSession } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  const now0 = 400 * DAY;
  let clock = now0;
  const now = () => clock;

  /* The chat page's side: a conversation whose events the check gives, with the tab behind another (isLooking false). */
  const convs = [];
  let engineReply = 0;
  const manager = createSessionManager({
    info: async (id) => ({ id, cwd: '/w', status: 'idle', lastReplyAt: engineReply }),
    makeConversation: async () => {
      const listeners = new Set();
      const c = { on(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; }, fire(ev) { for (const fn of [...listeners]) fn(ev); }, dispose() {} };
      convs.push(c);
      return c;
    },
    isLooking: () => false,
    goesOn: () => true,
    now,
  });
  const turn = (c, id, at, text, end) => {
    c.fire({ type: 'turnStart', turnId: id, at });
    c.fire({ type: 'text', delta: text, at: at + 1 });
    clock = end;
    c.fire({ type: 'turnEnd', turnId: id, reason: 'endTurn', at: end });
  };
  /* The host's state of it while no page here shows it, and the engine's row. */
  let host = null;
  const row = () => ({ id: A, engine: 'claude', title: 'Lead', cwd: '/w', createdAt: now0 - DAY, lastActiveAt: clock, lastReplyAt: engineReply, status: 'idle' });

  const { vscode } = fake.create({ trusted: true });
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws-quiet-reopen')) }];
  const shared = tmp('shared-quiet-reopen');
  const entries = [];
  const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
  const listHost = { vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(),
    shared: (name) => path.join(shared, name), asksOf: () => false, open: async () => 'sent', settings: () => ({}) };
  const ev = new fake.EventEmitter();
  const source = {
    protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['sessions'],
    listSessions: async () => ({ sessions: [toSession(row(), manager.has(A) ? manager.snapshot(A) : null, { host, othersOnly: true })], cursor: null }),
    onDidChangeSessions: ev.event,
    sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] },
    runSessionAction: async (action, ids) => ({ results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }),
  };
  entries.push({ id: 'claude-code', source });
  const key = JSON.stringify(['claude-code', A]);
  const list = L.createSessionList(listHost, { now, since: now0 - 300 * DAY });
  try {
    // A reply with its tab open, which the user reads.
    await manager.open(A);
    turn(convs[0], 't1', now0 + 1000, 'Here it is.', now0 + 1010);
    engineReply = now0 + 1005;
    /* Its tab comes to the front, as the page tells the session manager, and the list counts it seen. */
    manager.seen(A);
    await list.refresh({ relist: true });
    await list.act('markRead', [key]);
    await list.refresh({ relist: true });
    eq(list.unreadFor('claude-code', [A]), [], 'the reply read in its tab');

    // Its tab closes; the host runs a turn that answers [[quiet]], and keeps the last reply that said something.
    manager.close(A, { goesOn: true });
    clock = now0 + 2020;
    host = { lastReplyAt: now0 + 1005, quietAt: now0 + 2015 };
    await list.refresh({ relist: true });
    eq(list.unreadFor('claude-code', [A]), [], 'a quiet turn with the tab closed leaves the row read');

    // Opened again from the list, then a reply with the tab behind another.
    await manager.open(A);
    host = null;
    clock = now0 + 2500;
    await list.refresh({ relist: true });
    eq(list.unreadFor('claude-code', [A]), [], 'opened again, the row is read');
    turn(convs[1], 't3', now0 + 3000, 'Done.', now0 + 3010);
    engineReply = now0 + 3005;
    await list.refresh({ relist: true });
    eq(list.unreadFor('claude-code', [A]), [A], 'a reply with the tab behind another, after the quiet turn, marks the row unread at once');
  } finally { list.dispose(); }
};
