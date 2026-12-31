// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A temporary conversation whose delete its source fails, as against refuses (src/session-list.js, src/temp-retry.js):
 * the agent's program could not delete it, so the list tells the user once, with the source's words as Delete... does,
 * tries nothing more by itself, and its line above the list says it was not deleted instead of counting down. Delete Now
 * tries again at once; once deleted, its record goes. The list's clock is the check's; ids and titles are made up.
 */
const path = require('path');

const MIN = 60e3;
const DAY = 24 * 3600e3;
const WHY = 'Antigravity CLI could not delete it: it exited with code 1: Error: the conversation database could not be opened';

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const now0 = 400 * DAY;
  let clock = now0;
  const now = () => clock;

  const { vscode, control } = fake.create({ trusted: true });
  const folder = tmp('ws');
  const shared = tmp('shared');
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(folder) }];
  const entries = [];
  const said = [];
  const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
  const host = { vscode, registry, trusted: () => control.state.trusted, memento: fake.memento(), globalMemento: fake.memento(),
    shared: (name) => path.join(shared, name), asksOf: () => false, open: async () => 'sent', settings: () => ({ tempMinutes: 10 }), say: (l) => said.push(l) };
  const ev = new fake.EventEmitter();
  const conv = { sessionId: 'tmpF', title: 'Failing one', cwd: '/w', activity: 'stopped', createdAt: now0, lastActiveAt: now0, lastUserAt: now0 };
  const agy = {
    protocol: 1, id: 'antigravity', label: 'Antigravity', features: ['sessions', 'temporary'], sessions: [conv], calls: [], fail: WHY,
    listSessions: async () => ({ sessions: agy.sessions.slice(), cursor: null }),
    onDidChangeSessions: ev.event,
    sessionActions: { open: ['tab', 'sidebar'], create: ['tab', 'sidebar'], rename: false, delete: true, own: [] },
    runSessionAction: async (action, ids) => {
      agy.calls.push([action, ids]);
      if (action === 'delete' && agy.fail) return { results: ids.map((x) => ({ sessionId: x, outcome: 'failed', reason: agy.fail })) };
      if (action === 'delete') agy.sessions = agy.sessions.filter((x) => !ids.includes(x.sessionId));
      return { results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) };
    },
    sessionForTab: (tab) => (tab && tab.input && tab.input.source === 'antigravity' ? tab.input.sid : null),
    reveal: async () => true,
  };
  entries.push({ id: 'antigravity', source: agy });
  const tries = () => agy.calls.filter((c) => c[0] === 'delete').length;
  const errors = () => control.state.said.filter((s) => s.kind === 'error' && String(s.message).includes('Failing one'));
  const line = () => (list.model().temps.find((x) => x.key === '["antigravity","tmpF"]') || {}).text || '';
  const list = L.createSessionList(host, { now });
  const look = async () => { await list.refresh(); await list.deleteDueTemps(); };
  try {
    await list.refresh();
    list.addTemporary('antigravity', 'tmpF');
    control.setTabs([{ label: 'tmpF', input: { source: 'antigravity', sid: 'tmpF' } }], 0);
    await list.refresh({ relist: true });
    control.answer('Temporary conversation "Failing one" was closed', undefined);
    control.setTabs([], 0);
    clock = now0 + MIN;
    await list.refresh();
    eq(line(), '"Failing one" will be deleted in 10 minutes.', 'closed, it counts down above the list');

    list.deleteTempNow('["antigravity","tmpF"]');
    await list.deleteDueTemps();
    eq(tries(), 1, 'Delete Now asks its source to delete it, which fails');
    eq(errors().map((s) => s.message), [`Couldn’t delete “Failing one”: ${WHY}`], 'the user is told once, with the words the source gave, as Delete... tells');
    eq(line(), '"Failing one" couldn’t be deleted.', 'its line above the list says it was not deleted, and no longer counts down');
    eq([said.some((l) => l.includes('“Failing one”') && l.includes(WHY)), said.some((l) => l.includes('"Failing one" tried again only by Delete Now')), said.some((l) => /tried again in/.test(l))],
      [true, true, false], 'the log says why, and that it is not tried again by itself');
    for (const ms of [5000, 60e3, 10 * MIN, DAY]) {
      clock += ms;
      await look();
    }
    eq([tries(), errors().length, list.isTemporary('antigravity', 'tmpF')], [1, 1, true], 'later refreshes neither try again nor tell again; it stays temporary');

    list.deleteTempNow('["antigravity","tmpF"]');
    await list.deleteDueTemps();
    eq([tries(), errors().length], [2, 2], 'Delete Now tries again at once, and a failure is told again');
    agy.fail = '';
    list.deleteTempNow('["antigravity","tmpF"]');
    await list.deleteDueTemps();
    await list.refresh({ relist: true });
    eq([tries(), list.isTemporary('antigravity', 'tmpF'), agy.sessions.length, line()], [3, false, 0, ''], 'once its source deletes it, its record and its line go');
  } finally { list.dispose(); }
};
