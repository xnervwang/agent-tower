// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Delete Group on a group's header: a group that holds conversations goes once the user confirms, in a modal like
 * Delete...'s, which says that only the group goes and its conversations move to Ungrouped; an empty group goes at
 * once, with no dialog.
 */
const path = require('path');

const DAY = 24 * 3600e3;

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const now0 = 400 * DAY;
  const now = () => now0;

  function setup() {
    const { vscode, control } = fake.create({ trusted: true });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws')) }];
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null };
    const shared = tmp('shared');
    const host = { vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(),
      shared: (name) => path.join(shared, name), asksOf: () => 0, open: async () => 'nowhere', settings: () => ({}) };
    const asked = [];
    const warnOf = vscode.window.showWarningMessage;
    vscode.window.showWarningMessage = (msg, ...rest) => {
      const o = rest.find((x) => x && typeof x === 'object');
      if (o && o.modal) asked.push([msg, o.detail, rest.filter((x) => typeof x === 'string')]);
      return warnOf(msg, ...rest);
    };
    return { vscode, control, entries, host, asked };
  }
  function source(id, list) {
    const s = { protocol: 1, id, label: id, features: ['sessions'], sessions: list, calls: [],
      listSessions: async () => ({ sessions: s.sessions, cursor: null }),
      onDidChangeSessions: new fake.EventEmitter().event,
      sessionActions: { open: ['tab'], create: ['tab'], rename: true, delete: true, own: [] },
      runSessionAction: async (action, ids) => { s.calls.push([action, ids]); return { results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }; } };
    return s;
  }
  const conv = (id, o = {}) => Object.assign({ sessionId: id, title: id, cwd: '/w', running: false, activity: 'stopped', createdAt: now0 - 30 * DAY,
    lastActiveAt: now0 - DAY, lastReplyAt: now0 - DAY }, o);
  const groupIds = (list) => list.store().groups().map((g) => g.id);
  const sectionOf = (list, key) => (list.model().sections.find((s) => s.rows.some((r) => r.key === key)) || {}).key;

  const t = setup();
  const codex = source('codex', [conv('a', { title: 'First' }), conv('b', { title: 'Second' }), conv('c', { title: 'Third' })]);
  t.entries.push({ id: 'codex', source: codex });
  const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
  await list.refresh();
  const store = list.store();
  const work = store.newGroup('Work');
  const solo = store.newGroup('Solo');
  const empty = store.newGroup('Empty');
  store.setGroup([['codex', 'a'], ['codex', 'b']], work);
  store.setGroup([['codex', 'c']], solo);
  store.flush();
  await list.refresh();

  t.control.answer('Delete group “Work”', undefined);
  eq(await list.groupAct('deleteGroup', work), 'cancelled', 'a group with conversations is not deleted when the confirmation is dismissed');
  eq([t.asked[0], groupIds(list).includes(work), sectionOf(list, '["codex","a"]')],
    [['Delete group “Work”?', 'Only the group is deleted. Its 2 conversations move to Ungrouped.', ['Delete']], true, `group:${work}`],
    'the confirmation is a modal like Delete...\'s that names the group and says only it goes and its conversations move to Ungrouped; dismissed, the group stays');

  t.control.answer('Delete group “Solo”', 'Delete');
  eq(await list.groupAct('deleteGroup', solo), 'done', 'confirmed, the group goes');
  await list.refresh();
  eq([t.asked[1], groupIds(list).includes(solo), sectionOf(list, '["codex","c"]')],
    [['Delete group “Solo”?', 'Only the group is deleted. Its conversation moves to Ungrouped.', ['Delete']], false, 'ungrouped'],
    'for one conversation it says so, and once confirmed the conversation is in Ungrouped');

  const before = t.asked.length;
  eq([await list.groupAct('deleteGroup', empty), t.asked.length - before, groupIds(list).includes(empty)], ['done', 0, false],
    'an empty group is deleted at once, with no dialog');
  list.dispose();
};
