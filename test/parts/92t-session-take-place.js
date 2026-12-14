// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation that goes on in a copy in its place, as after a rewind that makes one (src/session-list.js takePlace,
 * src/session-store.js takePlace): the copy takes its group and its pin, which it leaves, as Claude Code's panel puts
 * the copy in the original's group, and its title colour, in the record of every project whose list in an open window
 * shows it. Archiving the original afterwards leaves the copy where it is.
 */
const path = require('path');

const DAY = 24 * 3600e3;

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const S = require(path.join(root, 'src', 'session-store.js'));
  const now0 = 400 * DAY;
  const now = () => now0;
  const setup = ({ folder, shared, trusted = true }) => {
    const { vscode, control } = fake.create({ trusted });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(folder) }];
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
    const host = { vscode, registry, trusted: () => control.state.trusted, memento: fake.memento(), globalMemento: fake.memento(),
      shared: (name) => path.join(shared, name), asksOf: () => false, open: async () => 'sent', settings: () => ({}) };
    return { control, host, entries };
  };
  const conv = (id) => ({ sessionId: id, title: id, cwd: '/w', running: false, activity: 'stopped', createdAt: now0 - 3 * DAY, lastActiveAt: now0 - DAY, lastReplyAt: now0 - DAY });
  const source = (list) => ({
    protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['sessions'], sessions: list,
    listSessions: async () => ({ sessions: list, cursor: null }),
    sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] },
    runSessionAction: async (a, ids) => ({ results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }),
  });

  const shared = tmp('take-place-shared');
  const ta = setup({ folder: tmp('take-place-a'), shared }), tb = setup({ folder: tmp('take-place-b'), shared });
  ta.entries.push({ id: 'claude-code', source: source([conv('orig'), conv('copy'), conv('other')]) });
  tb.entries.push({ id: 'claude-code', source: source([conv('orig')]) });
  const la = L.createSessionList(ta.host, { now, since: now0 - 300 * DAY });
  /* Another window: the test runner's parent stands in for its process, which has to be alive. */
  const lb = L.createSessionList(tb.host, { now, since: now0 - 300 * DAY, pid: process.ppid });
  await la.refresh();
  await lb.refresh();
  const sa = la.store(), sb = lb.store();
  const group = sa.newGroup('Parser work');
  sa.setGroup([['claude-code', 'orig'], ['claude-code', 'other']], group);
  sa.pin([['claude-code', 'orig']], true);
  sa.color([['claude-code', 'orig']], 'purple');
  sa.flush();
  const groupB = sb.newGroup('Elsewhere');
  sb.setGroup([['claude-code', 'orig']], groupB);
  sb.flush();
  const rec = (l, id) => S.createStore({ dir: path.join(shared, 'session-list'), key: l.project().key }).record('claude-code', id);
  const place = (r) => [r.group, r.pinned, r.color];

  L.takePlace('claude-code', 'orig', 'copy');
  eq([place(rec(la, 'copy')), place(rec(la, 'orig')), place(rec(la, 'other'))], [[group, true, 'purple'], [null, false, 'purple'], [group, false, null]],
    'the copy takes the original\'s group, pin and title colour; the original leaves its group and pin and keeps its colour; the rest of the group stays');
  eq([place(rec(lb, 'copy')), place(rec(lb, 'orig'))], [[groupB, false, null], [null, false, null]], 'so does the record of another window\'s project whose list shows the original');
  sa.archive([['claude-code', 'orig']], true);
  sa.flush();
  eq([place(rec(la, 'copy')), rec(la, 'orig').archived], [[group, true, 'purple'], true], 'archiving the original afterwards leaves the copy in its place');

  L.takePlace('claude-code', 'copy', 'copy');
  L.takePlace('claude-code', 'nowhere', 'other');
  eq([place(rec(la, 'copy')), place(rec(la, 'other'))], [[group, true, 'purple'], [group, false, null]], 'a conversation with no record of its own, or itself, changes nothing');

  ta.control.state.trusted = false;
  sa.pin([['claude-code', 'other']], true);
  eq(la.takePlaceFor('claude-code', 'other', 'copy'), false, 'in Restricted Mode nothing is written');
  ta.control.state.trusted = true;
  lb.dispose();
  la.dispose();
  const later = S.createStore({ dir: path.join(shared, 'session-list'), key: la.project().key });
  later.color([['claude-code', 'other']], 'red');
  later.flush();
  L.takePlace('claude-code', 'other', 'copy');
  eq(S.createStore({ dir: path.join(shared, 'session-list'), key: la.project().key }).record('claude-code', 'copy').color, 'purple', 'a session list that has closed takes nothing');
};
