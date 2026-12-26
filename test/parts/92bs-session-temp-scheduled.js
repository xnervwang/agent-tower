// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The temporary conversation a scheduled task's run started, in the session list (src/session-list.js,
 * src/session-store.js): its record says `by: 'schedule'`, which the conversation host wrote (src/agent-host/
 * schedule-temps.js). While no window has shown it, the list leaves it out as any temporary conversation and leaves
 * its countdown and its deletion to the host: it does not close it, count it down on a line above the list, tell the
 * user of it, or ask its source to delete it, whatever its due time. Once this window shows it, it is the user's
 * temporary conversation like any other: its countdown is cancelled, and closing its tab starts the usual one, with
 * the notice. One a supervisor opened in the conversation host (`by: 'supervisorHost'`, src/agent-host/
 * host-supervisors.js) is left to the host in the same way, and becomes the user's once this window shows it.
 */
const path = require('path');

const MIN = 60e3;
const DAY = 24 * 3600e3;

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const S = require(path.join(root, 'src', 'session-store.js'));
  const now0 = 400 * DAY;
  let clock = now0;
  const now = () => clock;

  const shared = tmp('shared-sched-temp');
  const folder = require('fs').realpathSync(tmp('ws-sched-temp'));
  const { vscode, control } = fake.create({ trusted: true });
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(folder) }];
  const entries = [];
  const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
  const host = { vscode, registry, trusted: () => control.state.trusted, memento: fake.memento(), globalMemento: fake.memento(),
    shared: (name) => path.join(shared, name), asksOf: () => false, open: async () => 'sent', settings: () => ({ tempMinutes: 10 }) };
  const ev = new fake.EventEmitter();
  const conv = (id, o = {}) => Object.assign({ sessionId: id, title: id, cwd: folder, activity: 'stopped', createdAt: now0, lastActiveAt: now0, lastUserAt: now0, lastReplyAt: now0 }, o);
  const src = {
    protocol: 1, id: 'codex', label: 'codex', features: ['sessions', 'temporary'], sessions: [conv('st1', { title: 'Throwaway 2026-12-19' }), conv('keep', { title: 'Ordinary' }), conv('sv1', { title: 'Count the rows' })], calls: [],
    listSessions: async () => ({ sessions: src.sessions.slice(), cursor: null }), onDidChangeSessions: ev.event,
    sessionActions: { open: ['tab', 'sidebar'], create: ['tab', 'sidebar'], rename: true, delete: true, own: [] },
    runSessionAction: async (action, ids, args) => { src.calls.push([action, ids, args]); return { results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }; },
    sessionForTab: (t) => (t && t.input && t.input.source === 'codex' ? t.input.sid : null),
    reveal: async () => true,
  };
  entries.push({ id: 'codex', source: src });
  const tab = (sid) => ({ label: sid, input: { source: 'codex', sid } });
  const deletes = () => src.calls.filter((c) => c[0] === 'delete');
  const told = () => control.state.said.filter((x) => /Temporary conversation "Throwaway/.test(x.message));

  /* The host's record, as schedule-temps.js writes it, in the project of the task's folder. */
  const hostStore = () => S.createStore({ dir: path.join(shared, S.STORE_DIR), key: S.projectOf([folder]).key, now });
  const hostWrite = (value, id = 'st1') => { const s = hostStore(); s.setTemp([['codex', id]], value); s.flush(); s.dispose(); };
  hostWrite({ by: 'schedule', addedAt: now0 });
  hostWrite({ by: 'supervisorHost', addedAt: now0 }, 'sv1');

  const list = L.createSessionList(host, { now });
  const rowIds = () => list.model().sections.flatMap((x) => x.rows.map((r) => r.id));
  await list.refresh({ relist: true });
  eq([list.isTemporary('codex', 'st1'), rowIds()], [true, ['keep']], 'a scheduled run\'s temporary conversation is temporary here and left out of the list');
  eq(list.store().record('codex', 'st1').temp.by, 'schedule', 'its record keeps who made it temporary: the schedule');

  clock = now0 + 5 * MIN;
  await list.refresh({ relist: true });
  await list.deleteDueTemps();
  const rec = list.store().record('codex', 'st1').temp;
  eq([rec.by, rec.closedAt, rec.deleteAt, told().length, list.model().temps.length, deletes().length], ['schedule', 0, 0, 0, 0, 0],
    'with no window showing it, the list does not close it, tell anyone of it, draw its countdown or delete it: that is the host\'s');
  const sv = list.store().record('codex', 'sv1').temp;
  eq([list.isTemporary('codex', 'sv1'), rowIds().includes('sv1'), sv.by, sv.closedAt, sv.deleteAt], [true, false, 'supervisorHost', 0, 0],
    'and so with one a supervisor opened in the host: temporary, left out of the list, not closed or counted down here');

  hostWrite({ by: 'schedule', addedAt: now0, closedAt: now0 + 5 * MIN, deleteAt: now0 + 15 * MIN, title: 'Throwaway 2026-12-19' });
  clock = now0 + 20 * MIN;
  await list.refresh({ relist: true });
  await list.deleteDueTemps();
  eq([list.closedTemporary('codex', 'st1'), list.model().temps.length, deletes().length, told().length], [true, 0, 0, 0],
    'its countdown from the host is past due and still the list does not delete it, or draw a line for it; it counts as closed, taking no message');

  control.setTabs([tab('st1')], 0);
  await list.refresh({ relist: true });
  const opened = list.store().record('codex', 'st1').temp;
  eq([opened.by, opened.closedAt, opened.deleteAt, list.closedTemporary('codex', 'st1'), list.isTemporary('codex', 'st1')], ['user', 0, 0, false, true],
    'once this window shows it, it is the user\'s temporary conversation: its countdown is cancelled and it is still temporary');

  control.setTabs([], 0);
  clock = now0 + 21 * MIN;
  control.answer('Temporary conversation "Throwaway 2026-12-19" was closed', undefined);
  await list.refresh();
  const closed = list.store().record('codex', 'st1').temp;
  const said = told().find((x) => /was closed\. It will be deleted in 10 minutes\./.test(x.message));
  eq([closed.closedAt, closed.deleteAt, !!said, said && said.buttons, list.model().temps.length], [now0 + 21 * MIN, now0 + 31 * MIN, true, ['Keep', 'Delete Now', 'Open'], 1],
    'closing its tab then starts the usual countdown, with the notice and the line above the list');
  clock = now0 + 32 * MIN;
  await list.refresh();
  await list.deleteDueTemps();
  eq(deletes().map((c) => [c[1], c[2]]), [[['st1'], { temporary: true }]], 'and once it is due this window deletes it, as any temporary conversation');
  control.setTabs([tab('sv1')], 0);
  await list.refresh({ relist: true });
  const svShown = list.store().record('codex', 'sv1').temp;
  eq([svShown.by, svShown.closedAt, svShown.deleteAt, list.isTemporary('codex', 'sv1')], ['user', 0, 0, true],
    'once this window shows the one a supervisor opened in the host, it is the user\'s temporary conversation, as a scheduled run\'s is');
  list.dispose();
};
