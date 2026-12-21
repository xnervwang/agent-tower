// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How long an archived conversation has before the list deletes it on its own (deletionOf in src/session-rules.js),
 * and how the Archived section shows the time left (src/session-list.js).
 */
const path = require('path');

const DAY = 24 * 3600e3, HOUR = 3600e3;

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const R = require(path.join(root, 'src', 'session-rules.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const now0 = 400 * DAY;
  /* The date as the hover writes Started and Last active, without the time. */
  const day = (ms) => { const d = new Date(ms), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  const RULE = '90 days after it was archived or last active, whichever is later';
  /* An archived row deleted `left` ms after now0, archived 90 days before its deletion unless `o` says otherwise. */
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
    'the warning colour at 7d left or less');
  eq([of(due(65 * DAY - 60e3)).left, of(due(4.99 * DAY)).left, of(due(23.6 * HOUR)).left, of(due(59.7 * 60e3)).left], ['65d', '5d', '23h', '59m'],
    'rounded: a minute short of 65 days shows 65d, and hours and minutes stop at 23h and 59m');
  eq([of(due(-HOUR)).left, of(due(-HOUR)).soon, of(due(-HOUR)).hover], ['0m', true, `Deleted on ${day(now0 - HOUR)} (now): ${RULE}`],
    'past due with nothing in the way: 0m left, and the hover says it goes now');
  eq(of(due(3 * DAY), { days: 1 }).hover.endsWith(': 1 day after it was archived or last active, whichever is later'), true,
    'with days at 1, the hover says 1 day');
  const later = due(10 * DAY, { lastActiveAt: now0 - 70 * DAY, archivedAt: now0 - 85 * DAY });
  eq(of(later).left, '20d', 'the count starts at the later of when it was archived and its last activity');

  eq(of(due(23 * DAY), { on: false }), { left: '', soon: false, hover: 'Not deleted automatically: agentTower.sessions.deleteArchived is off' },
    'with deletion off: no countdown, and the hover names the setting');
  eq(of(due(23 * DAY, { pinned: true })), { left: '', soon: false, hover: 'Not deleted automatically: it is pinned' },
    'a pinned conversation: no countdown, and the hover says it is pinned');
  eq(of(due(-2 * DAY, { here: true })), { left: '', soon: false,
    hover: `Deleted once it is closed or stops: it is open in this window\nDue on ${day(now0 - 2 * DAY)}: ${RULE}` },
  'past due but open: no countdown, and the hover says it goes once closed, then when it was due');
  eq(of(due(-2 * DAY, { activity: 'working' })).hover.split('\n')[0], 'Deleted once it is closed or stops: it is running', 'past due but running: the first line of the hover says it is running');
  eq([of(due(2 * DAY, { here: true })).left, of(due(2 * DAY, { here: true })).hover.split('\n')[0]], ['', 'Not deleted while it is open in this window'],
    'not yet due, an open conversation shows no countdown, since it is not deleted while open');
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
      'an archived row ends with how long is left, "23d left", or "5h left" under a day, in the warning colour at 7d left or less');
    eq(r.far.hover.split('\n').includes(`Deleted on ${day(now0 + 23 * DAY)} (in 23 days): ${RULE}`), true, 'the row with 23d left has a hover line with the date and the rule');
    const dates = r.far.hover.split('\n').map((l) => /^(Started|Last active|Deleted on) (\S+)/.exec(l)).filter(Boolean).map((m) => [m[1], /^\d{4}-\d\d-\d\d$/.test(m[2])]);
    eq(dates, [['Started', true], ['Last active', true], ['Deleted on', true]], 'and its dates are all written one way, as Started and Last active write them');
  }
  {
    const r = await archivedRows({ deleteArchived: false });
    eq([r.far.time, r.far.due, r.far.dueSoon, r.far.hover.split('\n').includes('Not deleted automatically: agentTower.sessions.deleteArchived is off')],
      ['6mo', false, false, true], 'with deletion off, an archived row keeps the time since its last activity, and the hover says why');
  }
};
