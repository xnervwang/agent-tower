// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A temporary conversation whose delete its source refuses (src/session-list.js, src/temp-retry.js): the list tries
 * again after a wait that doubles with each refusal, not at its next refresh, which comes at once after a try; Delete
 * Now tries at once and starts the count again; a delete that is done ends it. The list's clock is the check's.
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
  const conv = { sessionId: 'tmpA', title: 'Refused one', cwd: '/w', activity: 'stopped', createdAt: now0, lastActiveAt: now0, lastUserAt: now0 };
  const codex = {
    protocol: 1, id: 'codex', label: 'codex', features: ['sessions', 'temporary'], sessions: [conv], calls: [], refuse: 'it is open in another Codex process',
    listSessions: async () => ({ sessions: codex.sessions.slice(), cursor: null }),
    onDidChangeSessions: ev.event,
    sessionActions: { open: ['tab', 'sidebar'], create: ['tab', 'sidebar'], rename: true, delete: true, own: [] },
    runSessionAction: async (action, ids) => {
      codex.calls.push([action, ids]);
      if (action === 'delete' && codex.refuse) return { results: ids.map((x) => ({ sessionId: x, outcome: 'refused', reason: codex.refuse })) };
      if (action === 'delete') codex.sessions = codex.sessions.filter((x) => !ids.includes(x.sessionId));
      return { results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) };
    },
    sessionForTab: (tab) => (tab && tab.input && tab.input.source === 'codex' ? tab.input.sid : null),
    reveal: async () => true,
  };
  entries.push({ id: 'codex', source: codex });
  const tries = () => codex.calls.filter((c) => c[0] === 'delete').length;
  const list = L.createSessionList(host, { now });
  /* A refresh, as the list makes after each try, and the deletes it starts. */
  const look = async () => { await list.refresh(); await list.deleteDueTemps(); };
  try {
    await list.refresh();
    list.addTemporary('codex', 'tmpA');
    control.setTabs([{ label: 'tmpA', input: { source: 'codex', sid: 'tmpA' } }], 0);
    await list.refresh({ relist: true });
    control.answer('Temporary conversation "Refused one" was closed', undefined);
    control.setTabs([], 0);
    clock = now0 + MIN;
    await list.refresh();
    const due = list.store().record('codex', 'tmpA').temp.deleteAt;
    eq(due, now0 + 11 * MIN, 'a temporary conversation whose tab closed is due ten minutes later');

    clock = due + 1000;
    await look();
    eq(tries(), 1, 'once due, its source is asked to delete it, and refuses');
    await look();
    await look();
    eq([tries(), list.isTemporary('codex', 'tmpA')], [1, true], 'the refreshes that follow at once do not try again: the record waits for the next try');
    eq(said.some((l) => /temporary conversation left for the next try: "Refused one" \(it is open in another Codex process; tried again in 5 s\)/.test(l)), true,
      'the log says why it is left and when it is tried again');
    const t1 = clock;
    clock = t1 + 4999;
    await look();
    eq(tries(), 1, 'not before five seconds have passed');
    clock = t1 + 5000;
    await look();
    eq(tries(), 2, 'and again five seconds after the first refusal');
    clock = t1 + 5000 + 9999;
    await look();
    eq(tries(), 2, 'after a second refusal it waits ten seconds');
    clock = t1 + 15000;
    await look();
    eq(tries(), 3, 'and then tries a third time');
    list.deleteTempNow('["codex","tmpA"]');
    await list.deleteDueTemps();
    eq(tries(), 4, 'Delete Now tries at once, whatever the wait');
    const t2 = clock;
    clock = t2 + 4999;
    await look();
    eq(tries(), 4, 'after Delete Now is refused, the count starts again at five seconds');
    codex.refuse = '';
    clock = t2 + 5000;
    await look();
    await list.refresh({ relist: true });
    eq([tries(), list.isTemporary('codex', 'tmpA'), codex.sessions.length], [5, false, 0], 'once its source deletes it, its record goes');
  } finally { list.dispose(); }
};
