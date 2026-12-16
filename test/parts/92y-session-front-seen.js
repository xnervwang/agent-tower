// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply that lands in the conversation in front (src/session-list.js markSeen), which its chat tab counts as read as
 * it lands, is read in the session list too: at once, though the conversation came to the front less than
 * SEEN_AFTER_MS before, and still once another comes to the front right after. One that landed while its conversation
 * was behind waits until the conversation has stayed in front SEEN_AFTER_MS. The rows a refresh shows while a slow
 * source is still being read are judged as the rows it shows at its end.
 */
const path = require('path');

const DAY = 24 * 3600e3;

module.exports = async ({ eq, tmp, root, wait }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const now0 = 400 * DAY;
  let clock = now0;
  const now = () => clock;

  const { vscode, control } = fake.create({ trusted: true });
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws-front-seen')) }];
  const shared = tmp('shared-front-seen');
  const entries = [];
  const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
  const host = { vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(),
    shared: (name) => path.join(shared, name), asksOf: () => false, open: async () => 'sent', settings: () => ({}) };
  const conv = (id) => ({ sessionId: id, title: id, cwd: '/w', running: false, activity: 'stopped', createdAt: now0 - 30 * DAY, lastActiveAt: now0 - 60e3, lastReplyAt: now0 - 60e3 });
  /* A source whose listSessions waits, while `gate` holds a promise, until it settles. */
  const source = (id, ids) => {
    const ev = new fake.EventEmitter();
    const s = {
      protocol: 1, id, label: id, features: ['sessions', 'sessionSeen'], sessions: ids.map(conv), seen: [], gate: null,
      listSessions: async () => { if (s.gate) await s.gate; return { sessions: s.sessions.map((x) => ({ ...x })), cursor: null }; },
      onDidChangeSessions: ev.event,
      sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] },
      runSessionAction: async (action, xs) => ({ results: xs.map((x) => ({ sessionId: x, outcome: 'done' })) }),
      noteSeen: (xs, seen) => s.seen.push([xs, seen]),
      sessionForTab: (tab) => (tab && tab.input && tab.input.source === id ? tab.input.sid : null),
    };
    return s;
  };
  const codex = source('codex', ['a', 'b']);
  const slow = source('slow', ['z']);
  entries.push({ id: 'codex', source: codex }, { id: 'slow', source: slow });
  const of = (id) => codex.sessions.find((x) => x.sessionId === id);
  const key = (id) => JSON.stringify(['codex', id]);
  const tabs = [{ label: 'a', input: { source: 'codex', sid: 'a' } }, { label: 'b', input: { source: 'codex', sid: 'b' } }, { label: 'x', input: {} }];
  const unread = () => list.unreadFor('codex', ['a', 'b']);
  const list = L.createSessionList(host, { now, since: now0 - 300 * DAY });
  try {
    control.setTabs(tabs, 2);
    await list.refresh();
    await list.act('markRead', [key('a'), key('b')]);
    await list.refresh();
    eq(unread(), [], 'every reply seen to begin with');

    /* a comes to the front; its reply lands half a second later, and is read at once. */
    clock = now0 + 1000;
    control.setTabs(tabs, 0);
    await list.refresh();
    of('a').lastReplyAt = now0 + 1400;
    clock = now0 + 1500;
    const told = codex.seen.length;
    await list.refresh({ relist: true });
    eq([unread(), codex.seen.slice(told).some(([xs, seen]) => xs.includes('a') && seen)], [[], true],
      'a reply that lands in the conversation in front is read at once, though it came to the front less than a moment before, and its source is told');
    clock = now0 + 1600;
    control.setTabs(tabs, 1);
    await list.refresh();
    clock = now0 + 4000;
    await list.refresh();
    eq(unread(), [], 'and it stays read once another conversation comes to the front right after it');

    /* b, in front now, has a reply that landed while a was in front: b waits. */
    of('a').lastReplyAt = now0 + 4200;
    clock = now0 + 4500;
    await list.refresh({ relist: true });
    eq(unread(), ['a'], 'a reply that lands in a conversation behind the one in front is unread');
    clock = now0 + 5000;
    control.setTabs(tabs, 0);
    await list.refresh();
    clock = now0 + 5500;
    await list.refresh();
    eq(unread(), ['a'], 'brought to the front, it is not read before it has stayed there a moment');
    clock = now0 + 7000;
    await list.refresh();
    eq(unread(), [], 'and is read once it has');

    /* A refresh that waits for a slow source shows the rows read so far: a reply that landed in the conversation in front is read there too. */
    of('a').lastReplyAt = now0 + 9000;
    clock = now0 + 9100;
    let release = null;
    slow.gate = new Promise((r) => { release = r; });
    const going = list.refresh({ relist: true });
    await wait(1300);
    const partial = list.model().sections.flatMap((s) => s.rows).find((r) => r.title === 'a');
    eq([!!partial, partial && partial.unread], [true, false], 'the rows shown while a slow source is still read have no envelope on a reply that landed in the conversation in front');
    slow.gate = null;
    release();
    await going;
    eq(unread(), [], 'nor once the refresh ends');
  } finally {
    list.dispose();
  }
};
