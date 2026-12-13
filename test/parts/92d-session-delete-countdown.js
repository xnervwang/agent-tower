// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How long an archived conversation has before the list deletes it on its own (deletionOf in src/session-rules.js),
 * and how the Archived section shows it (src/session-list.js): the countdown in days, else hours, the warning colour
 * within a week, the hover line with the date and the rule, and the three cases that keep the time since the last
 * activity: deletion off, pinned, and past due while open or running.
 */
const path = require('path');

const DAY = 24 * 3600e3, HOUR = 3600e3;

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const R = require(path.join(root, 'src', 'session-rules.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const now0 = 400 * DAY;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = (ms) => { const d = new Date(ms); return `${MONTHS[d.getMonth()]} ${d.getDate()}${d.getFullYear() === new Date(now0).getFullYear() ? '' : `, ${d.getFullYear()}`}`; };
  const RULE = '90 days after it was archived or last active, whichever is later';
  /* An archived row whose deletion is `left` from now0, counted from when it was archived. */
  const due = (left, o = {}) => Object.assign({ archived: true, archivedAt: now0 + left - 90 * DAY, lastActiveAt: now0 + left - 100 * DAY }, o);
  const of = (row, o = {}) => R.deletionOf(row, Object.assign({ days: 90, now: now0 }, o));

  /* ── The rule ── */
  eq(of(due(23 * DAY + 5 * HOUR)), { left: '23d', soon: false, hover: `Deleted on ${day(now0 + 23 * DAY + 5 * HOUR)} (in 23 days): ${RULE}` },
    'many days left: days, and the hover gives the date and the rule');
  eq(of(due(5 * HOUR + 10 * 60e3)), { left: '5h', soon: true, hover: `Deleted on ${day(now0 + 5 * HOUR + 10 * 60e3)} (in 5 hours): ${RULE}` },
    'less than a day left: hours, in the warning colour');
  eq([of(due(40 * 60e3)).left, of(due(40 * 60e3)).hover.includes('(in 40 minutes)'), of(due(20e3)).left, of(due(20e3)).hover.includes('(in less than a minute)')],
    ['40m', true, '0m', true], 'less than an hour left: minutes');
  eq([of(due(7 * DAY)).soon, of(due(6 * DAY)).soon, of(due(7.4 * DAY)).soon, of(due(7.6 * DAY)).soon, of(due(8 * DAY)).soon], [true, true, true, false, false],
    'the warning colour while what the row shows is seven days or less');
  eq([of(due(65 * DAY - 60e3)).left, of(due(4.99 * DAY)).left, of(due(23.6 * HOUR)).left, of(due(59.7 * 60e3)).left], ['65d', '5d', '23h', '59m'],
    'to the nearest day, hour or minute, so that one archived a moment ago shows the whole setting');
  eq([of(due(-HOUR)).left, of(due(-HOUR)).soon, of(due(-HOUR)).hover], ['0m', true, `Deleted on ${day(now0 - HOUR)} (now): ${RULE}`],
    'past due with nothing in the way: the next sweep deletes it, and the row says so');
  eq(of(due(3 * DAY), { days: 1 }).hover.endsWith(': 1 day after it was archived or last active, whichever is later'), true,
    'the rule names the days the setting gives');
  const later = due(10 * DAY, { lastActiveAt: now0 - 70 * DAY, archivedAt: now0 - 85 * DAY });
  eq(of(later).left, '20d', 'the count starts at the later of when it was archived and its last activity');

  eq(of(due(23 * DAY), { on: false }), { left: '', soon: false, hover: 'Not deleted automatically: automatic deletion of archived conversations is off' },
    'with deletion off, no countdown, and the hover says it is not deleted automatically');
  eq(of(due(23 * DAY, { pinned: true })), { left: '', soon: false, hover: 'Not deleted automatically: it is pinned' },
    'a pinned conversation is not deleted, and the hover says why');
  eq(of(due(-2 * DAY, { here: true })), { left: '', soon: false,
    hover: `Deleted once it is closed or stops: it was due on ${day(now0 - 2 * DAY)}, ${RULE}, but it is open in this window` },
  'past due but open: no countdown, and the hover says it goes once closed');
  eq(of(due(-2 * DAY, { activity: 'working' })).hover.endsWith('but it is running'), true, 'past due but running: the same, naming why');
  eq(of(due(2 * DAY, { here: true })).left, '2d', 'not yet due, an open conversation still counts down');
  eq([of({ archived: false, lastActiveAt: now0 }), of({ archived: true })], [null, null], 'nothing for a row that is not archived or has no time to count from');

  /* ── The Archived section ── */
  async function archivedRows(settings) {
    const { vscode } = fake.create({ trusted: true });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws-countdown')) }];
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
    const shared = tmp('shared-countdown');
    const host = { vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(), shared: (n) => path.join(shared, n),
      asksOf: () => false, open: async () => 'sent', settings: () => settings };
    const conv = (id, lastActiveAt) => ({ sessionId: id, title: id, cwd: '/w', running: false, activity: 'stopped', createdAt: now0 - 300 * DAY, lastActiveAt, lastReplyAt: lastActiveAt });
    const list0 = [conv('far', now0 - 200 * DAY), conv('near', now0 - 200 * DAY), conv('hours', now0 - 200 * DAY)];
    const src = { protocol: 1, id: 'codex', label: 'Codex', features: ['sessions', 'sessionImport'], planDir: () => '',
      listSessions: async () => ({ sessions: list0, cursor: null }), onDidChangeSessions: new fake.EventEmitter().event,
      sessionActions: { open: ['tab'], create: [], rename: true, delete: true, own: [] }, runSessionAction: async (a, ids) => ({ results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }),
      importSessions: async () => ({ archived: [{ sessionId: 'far', at: now0 - 67 * DAY }, { sessionId: 'near', at: now0 - 85 * DAY }, { sessionId: 'hours', at: now0 - 90 * DAY + 5 * HOUR }],
        groups: [], pinned: [], colors: {} }) };
    entries.push({ id: 'codex', source: src });
    const list = L.createSessionList(host, { now: () => now0, since: now0 - 300 * DAY });
    await list.refresh();
    const rows = list.model().sections.find((s) => s.key === 'archived').rows;
    list.dispose();
    return Object.fromEntries(rows.map((r) => [r.id, r]));
  }
  {
    const r = await archivedRows({});
    eq(['far', 'near', 'hours'].map((id) => [r[id].time, r[id].due, r[id].dueSoon]), [['23d left', true, false], ['5d left', true, true], ['5h left', true, true]],
      'an archived row ends with how long is left, "23d left", or "5h left" under a day, in the warning colour within a week');
    eq(r.far.hover.split('\n').includes(`Deleted on ${day(now0 + 23 * DAY)} (in 23 days): ${RULE}`), true, 'and its hover has a line with the date and the rule');
  }
  {
    const r = await archivedRows({ deleteArchived: false });
    eq([r.far.time, r.far.due, r.far.dueSoon, r.far.hover.split('\n').includes('Not deleted automatically: automatic deletion of archived conversations is off')],
      ['6mo', false, false, true], 'with deletion off, an archived row keeps the time since its last activity, and the hover says why');
  }
};
