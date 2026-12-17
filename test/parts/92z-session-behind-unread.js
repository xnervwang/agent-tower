// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply that lands in a conversation behind another tab gives its session list row the envelope by the end of the
 * refresh that reads it (src/session-list.js), however that refresh interleaves with the change: when the reply lands
 * and another tab comes to the front while a read of the source is under way, and when the read returns the row as it
 * was before the reply and the source tells of the change while the read is still under way. A source's own `unseen`
 * gives the envelope though its reply is no newer than the last one seen. The envelope stays while the conversation
 * stays behind, and goes once it has stayed in front SEEN_AFTER_MS.
 */
const path = require('path');

const DAY = 24 * 3600e3;

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const now0 = 400 * DAY;
  let clock = now0;
  const now = () => clock;

  const { vscode, control } = fake.create({ trusted: true });
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws-behind-unread')) }];
  const shared = tmp('shared-behind-unread');
  const entries = [];
  const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
  const host = { vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(),
    shared: (name) => path.join(shared, name), asksOf: () => false, open: async () => 'sent', settings: () => ({}) };
  const ev = new fake.EventEmitter();
  /* A Claude Code-like source with one conversation, a. While `gate` holds a promise its listSessions waits for it;
     with `early` set, it answers with the rows as they were when it was asked. */
  const s = {
    protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['sessions', 'sessionSeen'], gate: null, early: false, seen: [],
    sessions: [{ sessionId: 'a', title: 'a', cwd: '/w', running: true, activity: 'stopped', createdAt: now0 - DAY, lastActiveAt: now0 - 60e3, lastReplyAt: now0 - 60e3 }],
    listSessions: async () => {
      const asked = s.sessions.map((x) => ({ ...x }));
      if (s.gate) await s.gate;
      return { sessions: s.early ? asked : s.sessions.map((x) => ({ ...x })), cursor: null };
    },
    onDidChangeSessions: ev.event,
    sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] },
    runSessionAction: async (action, xs) => ({ results: xs.map((x) => ({ sessionId: x, outcome: 'done' })) }),
    noteSeen: (xs, seen) => s.seen.push([xs, seen]),
    sessionForTab: (tab) => (tab && tab.input && tab.input.source === 'claude-code' ? tab.input.sid : null),
  };
  entries.push({ id: 'claude-code', source: s });
  const a = () => s.sessions[0];
  /* The conversation's tab, and an untitled editor's. */
  const tabs = [{ label: 'a', input: { source: 'claude-code', sid: 'a' } }, { label: 'Untitled-1', input: {} }];
  const unread = () => list.unreadFor('claude-code', ['a']);
  /* The row the list's page would draw for a. */
  const drawn = () => list.model().sections.flatMap((x) => x.rows).find((r) => r.id === 'a');
  /* A reply landing in a now, with the conversation's own record of it unseen, as Agent Tower's chat records one that
     lands while nobody looks (chat/src/host/session-manager.js). */
  const reply = (at) => Object.assign(a(), { activity: 'stopped', lastReplyAt: at, lastActiveAt: at, unseen: true });
  /* What a looks like while its turn runs. */
  const working = (at) => Object.assign(a(), { activity: 'working', lastActiveAt: at, unseen: false });
  const list = L.createSessionList(host, { now, since: now0 - 300 * DAY });
  try {
    control.setTabs(tabs, 0);
    await list.refresh();
    clock = now0 + 2000;
    await list.refresh();
    eq(unread(), [], 'a conversation in front has its reply seen to begin with');

    /* 1. A read starts while a is in front; meanwhile the untitled editor comes to the front and the reply lands. */
    working(now0 + 3000);
    clock = now0 + 3000;
    await list.refresh({ relist: true });
    let release = null;
    s.gate = new Promise((r) => { release = r; });
    const going = list.refresh({ relist: true });
    control.setTabs(tabs, 1);
    clock = now0 + 3500;
    reply(now0 + 3500);
    s.gate = null;
    release();
    await going;
    const one = drawn();
    eq([unread(), !!one && one.unread, !!one && one.dot], [['a'], true, ''],
      'a reply that lands behind another tab while a read is under way gives the row the envelope by the end of that refresh, the dot of the turn gone');

    /* It stays while a stays behind. */
    clock = now0 + 9000;
    await list.refresh({ relist: true });
    eq(unread(), ['a'], 'and keeps it while the conversation stays behind');

    /* Back in front: read once it has stayed there a moment. */
    control.setTabs(tabs, 0);
    clock = now0 + 9100;
    await list.refresh();
    clock = now0 + 11000;
    Object.assign(a(), { unseen: false });
    await list.refresh({ relist: true });
    eq(unread(), [], 'brought to the front and kept there, it is read');

    /* 2. The read under way answers with a as it was when asked, before the reply; the reply lands and the source tells
       of it before the read ends. The refresh reads the source again before it ends. */
    working(now0 + 12000);
    clock = now0 + 12000;
    control.setTabs(tabs, 1);
    await list.refresh({ relist: true });
    eq([unread(), (drawn() || {}).dot], [[], 'green'], 'with the untitled editor in front and a turn running, the row has the green dot and no envelope');
    s.early = true;
    s.gate = new Promise((r) => { release = r; });
    const second = list.refresh({ relist: true });
    clock = now0 + 12500;
    reply(now0 + 12500);
    ev.fire({});
    const again = list.refresh();
    s.gate = null;
    release();
    await second;
    await again;
    s.early = false;
    const two = drawn();
    eq([unread(), !!two && two.unread, !!two && two.dot], [['a'], true, ''],
      'a reply the source tells of while a read that answers with the row before it is under way gives the row the envelope by the end of the refresh');

    /* 3. The source's own record alone: a reply no newer than the last one seen, still unseen by the conversation. */
    control.setTabs(tabs, 0);
    clock = now0 + 13000;
    await list.refresh();
    clock = now0 + 15000;
    Object.assign(a(), { unseen: false });
    await list.refresh({ relist: true });
    eq(unread(), [], 'read again in front');
    control.setTabs(tabs, 1);
    clock = now0 + 16000;
    Object.assign(a(), { unseen: true });
    await list.refresh({ relist: true });
    eq(unread(), ['a'], "the source's own unseen gives the envelope though the reply is no newer than the last one seen");
  } finally {
    list.dispose();
  }
};
