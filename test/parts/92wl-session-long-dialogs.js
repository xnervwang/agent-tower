// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The session list's confirmations whose words can be long (src/session-list.js, src/long-dialog.js): Delete of many
 * conversations, Stop of one whose agent says a long list of what stops, and Make Temporary of one with a long title.
 * Each keeps to what fits on the screen, Show Details opens the whole text read-only and asks again, and its own
 * button, Cancel and Escape do what they did.
 */
const path = require('path');

const DAY = 24 * 3600e3;

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const { MORE } = require(path.join(root, 'src', 'long-dialog.js'));
  const { probe, lines, longAsked } = require(path.join(root, 'test', 'lib', 'long-dialog-probe.js'));
  const now0 = 400 * DAY;
  const now = () => now0;

  function setup() {
    const { vscode, control } = fake.create({ trusted: true });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws')) }];
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
    const shared = tmp('shared');
    const host = { vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(),
      shared: (name) => path.join(shared, name), asksOf: () => 0, open: async () => 'nowhere', settings: () => ({ tempMinutes: 10 }) };
    return { vscode, control, entries, host, p: probe(vscode) };
  }
  function source(id, list, { plans = {}, features = ['sessions'] } = {}) {
    const s = { protocol: 1, id, label: 'Codex', features, sessions: list, calls: [],
      listSessions: async () => ({ sessions: s.sessions, cursor: null }),
      onDidChangeSessions: new fake.EventEmitter().event,
      sessionActions: { open: ['tab'], create: ['tab'], rename: true, delete: true, stop: true, own: [] },
      runSessionAction: async (action, ids, args) => { s.calls.push([action, ids, args]); if (action === 'delete') s.sessions = s.sessions.filter((x) => !ids.includes(x.sessionId));
        return { results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }; },
      describeDeletion: async (ids) => ids.map((x) => ({ sessionId: x, what: `the file of ${x} and ${'its long record of everything it did '.repeat(3)}` })),
      describeStop: async (ids) => ids.filter((x) => plans[x]).map((x) => ({ sessionId: x, ...plans[x] })),
      sessionForTab: (t) => (t && t.input && t.input.source === id ? t.input.sid : null) };
    return s;
  }
  const conv = (id, o = {}) => Object.assign({ sessionId: id, title: `Conversation ${id} ${'with a long title '.repeat(6)}`, cwd: '/w', running: false, activity: 'stopped',
    createdAt: now0 - 30 * DAY, lastActiveAt: now0 - DAY, lastReplyAt: now0 - DAY, lastUserAt: now0 - DAY }, o);
  const key = (id) => JSON.stringify(['codex', id]);

  /* ── Delete of 60 conversations ── */
  {
    const t = setup();
    const ids = Array.from({ length: 60 }, (_, i) => `c${i}`);
    const codex = source('codex', ids.map((x) => conv(x)));
    t.entries.push({ id: 'codex', source: codex });
    const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
    await list.refresh();
    t.p.script(MORE);
    await list.act('delete', ids.map(key));
    eq([t.p.calls.length, codex.calls.filter((c) => c[0] === 'delete').length], [2, 0], 'Delete: Show Details then Cancel deletes nothing');
    t.p.calls.length = 0;
    t.p.script(MORE, 'Delete');
    await list.act('delete', ids.map(key));
    longAsked(eq, t.p, { label: 'Delete of 60 conversations', whole: ['the file of c0 and', 'the file of c59 and'] });
    eq([t.p.calls[0].message, codex.calls.filter((c) => c[0] === 'delete').flatMap((c) => c[1]).length], ['Delete 60 conversations?', 60], 'Delete: Delete on the dialog asked again deletes them all');
    list.dispose();
  }

  /* ── Delete of 40 conversations and one pinned: the dialog names the one left alone, then as many of the others as
     fit, and says how many more it deletes ── */
  {
    const t = setup();
    const ids = Array.from({ length: 41 }, (_, i) => `c${i}`);
    const codex = source('codex', ids.map((x) => conv(x)));
    t.entries.push({ id: 'codex', source: codex });
    const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
    list.store().pin([['codex', 'c40']], true);
    await list.refresh();
    t.p.script();
    await list.act('delete', ids.map(key));
    const d = t.p.calls[0].detail;
    const shown = d.split('\n').filter((l) => l.startsWith('“Conversation c')).length;
    const more = /\n… and (\d+) more conversations$/.exec(d);
    eq([t.p.calls[0].message, d.includes('\nLeft alone: “Conversation c40 '), !!more && shown + Number(more[1]), codex.calls.filter((c) => c[0] === 'delete').length],
      ['Delete 40 conversations?', true, 40, 0],
      `Delete: the one left alone is named, and the conversations not shown are counted as conversations: ${JSON.stringify(d)}`);
    list.dispose();
  }

  /* ── Stop with a long plan ── */
  {
    const t = setup();
    const stops = lines(12, 200, 'the background command'), keeps = lines(12, 200, 'the detached session');
    const codex = source('codex', [conv('a', { title: 'Night desk', stoppable: true, running: true, activity: 'working' })],
      { plans: { a: { stops: stops.split('\n'), keeps: keeps.split('\n'), held: Array.from({ length: 10 }, (_, i) => `message ${i}`), kept: 'Kept messages go in later.' } } });
    t.entries.push({ id: 'codex', source: codex });
    const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
    await list.refresh();
    t.p.script(MORE, 'Stop and Keep Messages');
    await list.act('stop', [key('a')]);
    longAsked(eq, t.p, { label: 'Stop with a long plan', whole: [stops.split('\n')[11], keeps.split('\n')[11]] });
    eq(codex.calls.filter((c) => c[0] === 'stop'), [['stop', ['a'], { discardHeld: false }]], 'Stop: its button on the dialog asked again stops it as before');
    t.p.calls.length = 0;
    t.p.script(MORE);
    await list.act('stop', [key('a')]);
    eq(codex.calls.filter((c) => c[0] === 'stop').length, 1, 'Stop: Show Details then Cancel stops nothing');
    list.dispose();
  }

  /* ── Make Temporary of one with a long title ── */
  {
    const t = setup();
    const title = `Open one ${'and its very long title '.repeat(12)}`.trim();
    const codex = source('codex', [conv('mine', { title })], { features: ['sessions', 'temporary'] });
    t.entries.push({ id: 'codex', source: codex });
    const list = L.createSessionList(t.host, { now });
    t.control.setTabs([{ label: 'mine', input: { source: 'codex', sid: 'mine' } }], 0);
    await list.refresh();
    t.p.script(MORE, 'Make Temporary');
    eq(await list.act('makeTemp', [key('mine')]), 'done', 'Make Temporary: its button on the dialog asked again makes it temporary');
    longAsked(eq, t.p, { label: 'Make Temporary of one with a long title', whole: [title] });
    list.dispose();
  }
};
