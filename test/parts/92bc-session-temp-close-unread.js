// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A temporary conversation whose tab closes after its source said its conversations changed and before the list has
 * read them again (src/session-list.js closeTemp): the row the list has of it can be the one from before its first
 * message, so that row does not decide that it never had one. Whether it is deleted at once with no notice, or counts
 * down with the notice, waits for a reading of the source asked after the last change it had said of when the tab
 * closed: one already on its way when that was before it was asked, else the next. One that reading no longer lists
 * had no message and is deleted then, with no notice.
 */
const path = require('path');

const MIN = 60e3;
const DAY = 24 * 3600e3;

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const now0 = 400 * DAY;
  let clock = now0;
  const now = () => clock;
  const settle = () => new Promise((r) => setTimeout(r, 20));
  const until = async (fn) => { for (let i = 0; i < 100 && !fn(); i++) await settle(); return fn(); };

  /* A list over one Claude Code source whose listing answers with the rows it had when it was asked, once `gate`, when
     set, resolves. */
  function setup(sessions) {
    clock = now0;
    const { vscode, control } = fake.create({ trusted: true });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws')) }];
    const shared = tmp('shared');
    const ev = new fake.EventEmitter();
    const s = {
      protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['sessions', 'temporary'], sessions, calls: [], gate: null,
      listSessions: async () => { const rows = s.sessions.slice(); if (s.gate) await s.gate; return { sessions: rows, cursor: null }; },
      onDidChangeSessions: ev.event, changed: () => ev.fire(),
      sessionActions: { open: ['tab', 'sidebar'], create: ['tab', 'sidebar'], rename: true, delete: true, own: [] },
      runSessionAction: async (action, ids, args) => {
        s.calls.push([action, ids, args]);
        if (action === 'delete') s.sessions = s.sessions.filter((x) => !ids.includes(x.sessionId));
        return { results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) };
      },
      sessionForTab: (t) => (t && t.input && t.input.source === 'claude-code' ? t.input.sid : null),
      reveal: async () => true,
    };
    const entries = [{ id: 'claude-code', source: s }];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
    const host = { vscode, registry, trusted: () => control.state.trusted, memento: fake.memento(), globalMemento: fake.memento(),
      shared: (name) => path.join(shared, name), asksOf: () => false, open: async () => 'sent', settings: () => ({ tempMinutes: 10 }) };
    return { control, s, list: L.createSessionList(host, { now }) };
  }
  const blank = (id) => ({ sessionId: id, title: 'New conversation', cwd: '/w', activity: 'stopped', createdAt: now0, lastActiveAt: now0, lastReplyAt: 0 });
  const answered = (id, title) => ({ sessionId: id, title, cwd: '/w', activity: 'stopped', createdAt: now0, lastActiveAt: now0 + 1500, lastUserAt: now0 + 1000, lastReplyAt: now0 + 1500 });
  const tabOf = (sid) => ({ label: sid, input: { source: 'claude-code', sid } });
  const deletes = (s) => s.calls.filter((c) => c[0] === 'delete').map((c) => c[1]);
  const notices = (t, title) => t.control.state.said.filter((x) => x.message.includes(`Temporary conversation "${title}" was closed`));
  /* Opens `id` as a temporary conversation in a tab, read by the list while it has no message. */
  async function shown(t, id) {
    await t.list.refresh();
    t.list.addTemporary('claude-code', id);
    t.control.setTabs([tabOf(id)], 0);
    await t.list.refresh({ relist: true });
  }
  const close = (t) => { t.control.setTabs([], 0); t.control.fireTabs({}); };
  const closedOf = (t, id) => { const r = t.list.store().record('claude-code', id).temp; return r ? { closedAt: r.closedAt, deleteAt: r.deleteAt } : null; };

  /* ── Its first reply has come and the source has said so; the tab closes before the list reads it again ── */
  {
    const t = setup([blank('quick')]);
    await shown(t, 'quick');
    t.s.sessions = [answered('quick', 'Quick question')];
    clock = now0 + 2000;
    t.s.changed();
    close(t);
    await until(() => deletes(t.s).length || (closedOf(t, 'quick') || {}).closedAt > 0);
    await until(() => notices(t, 'Quick question').length);
    const n = notices(t, 'Quick question');
    eq([closedOf(t, 'quick'), deletes(t.s), n.length, n[0] && n[0].buttons],
      [{ closedAt: now0 + 2000, deleteAt: now0 + 2000 + 10 * MIN }, [], 1, ['Keep', 'Delete Now', 'Open']],
      'closed before the list read its first message again, it counts down from when its tab closed, and the window tells the user');
    t.list.dispose();
  }

  /* ── A reading asked before its first message is still on its way when the tab closes ── */
  {
    const t = setup([blank('slow')]);
    await shown(t, 'slow');
    let open = null;
    t.s.gate = new Promise((r) => { open = r; });
    const reading = t.list.refresh({ relist: true });
    t.s.sessions = [answered('slow', 'Slow list')];
    clock = now0 + 2000;
    t.s.changed();
    close(t);
    t.s.gate = null;
    open();
    await reading;
    await until(() => deletes(t.s).length || (closedOf(t, 'slow') || {}).closedAt > 0);
    await until(() => notices(t, 'Slow list').length);
    eq([closedOf(t, 'slow'), deletes(t.s), notices(t, 'Slow list').length], [{ closedAt: now0 + 2000, deleteAt: now0 + 2000 + 10 * MIN }, [], 1],
      'the answer to a reading asked before the message does not decide either: the next reading does');
    t.list.dispose();
  }

  /* ── A reading asked after the source's last change is still on its way when the tab closes ── */
  {
    const t = setup([blank('after')]);
    await shown(t, 'after');
    t.s.sessions = [answered('after', 'Asked after')];
    t.s.changed();
    let first = null, later = null;
    t.s.gate = new Promise((r) => { first = r; });
    const reading = t.list.refresh({ relist: true });
    clock = now0 + 2000;
    close(t);
    /* Every reading asked from now on waits: only the one on its way can decide. */
    t.s.gate = new Promise((r) => { later = r; });
    first();
    await until(() => (closedOf(t, 'after') || {}).closedAt > 0);
    const decided = closedOf(t, 'after');
    t.s.gate = null;
    later();
    await reading;
    await until(() => notices(t, 'Asked after').length);
    eq([decided, deletes(t.s), notices(t, 'Asked after').length], [{ closedAt: now0 + 2000, deleteAt: now0 + 2000 + 10 * MIN }, [], 1],
      'the answer to a reading asked after the change it said of decides as it comes, with no reading after it');
    t.list.dispose();
  }

  /* ── Never sent a message, and a reading asked after the source's last change is on its way when the tab closes ── */
  {
    const t = setup([blank('quiet')]);
    await shown(t, 'quiet');
    t.s.changed();
    let first = null, later = null;
    t.s.gate = new Promise((r) => { first = r; });
    const reading = t.list.refresh({ relist: true });
    clock = now0 + 2000;
    close(t);
    t.s.gate = new Promise((r) => { later = r; });
    first();
    await until(() => deletes(t.s).length);
    const gone = deletes(t.s);
    t.s.gate = null;
    later();
    await reading;
    eq([gone, notices(t, 'New conversation').length], [[['quiet']], 0],
      'that reading, listing it with no message, has it deleted as it comes, with no notice and no reading after it');
    t.list.dispose();
  }

  /* ── Never sent a message, while the source said something changed: the next reading no longer lists it ── */
  {
    const t = setup([blank('empty')]);
    await shown(t, 'empty');
    clock = now0 + 2000;
    t.s.changed();
    t.s.sessions = [];
    close(t);
    await until(() => deletes(t.s).length);
    await settle();
    eq([deletes(t.s), notices(t, 'New conversation').length, t.list.isTemporary('claude-code', 'empty')], [[['empty']], 0, false],
      'once a reading asked after its tab closed no longer lists it, it is deleted with no notice');
    t.list.dispose();
  }
};
