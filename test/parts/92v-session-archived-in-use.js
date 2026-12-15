// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An archived conversation that is used again (src/session-list.js, src/session-rules.js): while it is open it shows no
 * countdown to its deletion, and once the user writes in it, it leaves Archived as Unarchive would take it out, for each
 * of the three agents. A conversation unarchived by hand is not archived again by the next hourly pass.
 */
const path = require('path');

const DAY = 24 * 3600e3;

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const R = require(path.join(root, 'src', 'session-rules.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const now0 = 400 * DAY;
  let clock = now0;
  const now = () => clock;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = (ms) => { const d = new Date(ms); return `${MONTHS[d.getMonth()]} ${d.getDate()}${d.getFullYear() === new Date(now0).getFullYear() ? '' : `, ${d.getFullYear()}`}`; };
  const RULE = '90 days after it was archived or last active, whichever is later';

  /* ── The countdown of an archived conversation that is open or running ── */
  {
    const due = (left, o = {}) => Object.assign({ archived: true, archivedAt: now0 + left - 90 * DAY, lastActiveAt: now0 + left - 100 * DAY }, o);
    const of = (row) => R.deletionOf(row, { days: 90, now: now0 });
    eq(of(due(2 * DAY, { here: true })), { left: '', soon: false, hover: `Not deleted while it is open in this window\nDue on ${day(now0 + 2 * DAY)} (in 2 days): ${RULE}` },
      'not yet due but open here: no countdown, and the hover says it is kept while open, then when it is due');
    eq(of(due(30 * DAY, { elsewhere: [{ kind: 'terminal', label: 'terminal pts/1' }] })).left, '', 'open in another program: no countdown either');
    eq([of(due(30 * DAY, { activity: 'working' })).left, of(due(30 * DAY, { activity: 'working' })).hover.split('\n')[0]], ['', 'Not deleted while it is running'],
      'running with no tab open: no countdown, and the hover says it is running');
    eq(of(due(30 * DAY)).left, '30d', 'closed and idle, it counts down as before');
  }

  /* ── Archived, opened and written in again, for each agent ── */
  function setup({ trusted = true } = {}) {
    clock = now0;
    const { vscode, control } = fake.create({ trusted });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws-in-use')) }];
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
    const shared = tmp('shared-in-use');
    const host = { vscode, registry, trusted: () => control.state.trusted, memento: fake.memento(), globalMemento: fake.memento(), shared: (n) => path.join(shared, n),
      asksOf: () => false, open: async () => 'sent', settings: () => ({}) };
    return { vscode, control, host, entries };
  }
  function source(id, sessions) {
    const ev = new fake.EventEmitter();
    return { protocol: 1, id, label: id, features: ['sessions'], sessions, planDir: () => '',
      listSessions: async function listSessions() { return { sessions: this.sessions, cursor: null }; }, onDidChangeSessions: ev.event,
      sessionActions: { open: ['tab'], create: ['tab'], rename: true, delete: true, own: [] },
      runSessionAction: async (a, ids) => ({ results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }),
      sessionForTab: (tab) => (tab && tab.input && tab.input.source === id ? tab.input.sid : null) };
  }
  /* Last active 40 days ago, its reply seen then, so that nothing but the archive keeps it out of Ungrouped. */
  const conv = (id, o = {}) => Object.assign({ sessionId: id, title: id, cwd: '/w', running: false, activity: 'stopped', createdAt: now0 - 60 * DAY,
    lastActiveAt: now0 - 40 * DAY, lastReplyAt: now0 - 40 * DAY, lastUserAt: now0 - 40 * DAY, viewedAt: now0 - 40 * DAY }, o);
  const sectionOf = (list, sourceId, id) => (list.model().sections.find((s) => s.key !== 'closed' && s.rows.some((r) => r.s === sourceId && r.id === id)) || {}).key || '';
  const rowOf = (list, sourceId, id) => list.model().sections.filter((s) => s.key !== 'closed').flatMap((s) => s.rows).find((r) => r.s === sourceId && r.id === id) || null;

  for (const sourceId of ['claude-code', 'codex', 'opencode']) {
    const t = setup();
    const src = source(sourceId, [conv('used'), conv('peeked'), conv('elsewhere')]);
    t.entries.push({ id: sourceId, source: src });
    const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
    const st = list.store();
    st.archive([[sourceId, 'used'], [sourceId, 'peeked'], [sourceId, 'elsewhere']], true);
    st.swept();
    st.flush();
    clock = now0 + 60e3;
    t.control.setTabs([{ label: 'used', input: { source: sourceId, sid: 'used' } }, { label: 'peeked', input: { source: sourceId, sid: 'peeked' } }], 0);
    await list.refresh({ relist: true });
    const opened = rowOf(list, sourceId, 'used');
    eq([sectionOf(list, sourceId, 'used'), !!opened && opened.time, !!opened && opened.due], ['archived', '1mo', false],
      `${sourceId}: an archived conversation opened from Archived stays there, and its row shows its last activity, not a countdown`);
    /* The user writes in two of them: in the tab of one, and in another program for the third. */
    clock = now0 + 120e3;
    Object.assign(src.sessions[0], { lastUserAt: now0 + 110e3, lastActiveAt: now0 + 115e3, lastReplyAt: now0 + 115e3, viewedAt: now0 + 115e3 });
    Object.assign(src.sessions[2], { lastUserAt: now0 + 100e3, lastActiveAt: now0 + 105e3, lastReplyAt: now0 + 105e3, viewedAt: now0 + 105e3,
      elsewhere: [{ kind: 'terminal', label: 'terminal pts/1' }] });
    await list.refresh({ relist: true });
    st.flush();
    eq([sectionOf(list, sourceId, 'used'), st.record(sourceId, 'used').archived, sectionOf(list, sourceId, 'elsewhere'), st.record(sourceId, 'elsewhere').archived],
      ['ungrouped', false, 'ungrouped', false],
      `${sourceId}: once the user writes in it, in its tab here or in another program, it leaves Archived, and the record says it is not archived`);
    eq([sectionOf(list, sourceId, 'peeked'), st.record(sourceId, 'peeked').archived], ['archived', true],
      `${sourceId}: one only opened, with no message since it was archived, stays archived`);
    list.dispose();
  }

  /* A message from before the archive does not bring it back, nor is anything written in Restricted Mode. */
  {
    const t = setup();
    const src = source('codex', [conv('late', { lastUserAt: now0 - 10e3, lastActiveAt: now0 - 5e3, lastReplyAt: now0 - 5e3, viewedAt: now0 - 5e3 })]);
    t.entries.push({ id: 'codex', source: src });
    const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
    list.store().archive([['codex', 'late']], true);
    list.store().swept();
    list.store().flush();
    clock = now0 + 60e3;
    await list.refresh({ relist: true });
    eq(sectionOf(list, 'codex', 'late'), 'archived', 'archived after the user\'s last message: it stays archived');
    t.control.state.trusted = false;
    Object.assign(src.sessions[0], { lastUserAt: now0 + 50e3 });
    await list.refresh({ relist: true });
    eq([sectionOf(list, 'codex', 'late'), list.store().record('codex', 'late').archived], ['archived', true], 'in Restricted Mode a message does not unarchive it');
    t.control.state.trusted = true;
    await list.refresh({ relist: true });
    eq(sectionOf(list, 'codex', 'late'), 'ungrouped', 'and once the workspace is trusted it does');
    list.dispose();
  }

  /* ── Unarchived by hand: the hourly pass counts its inactivity from then ── */
  {
    const t = setup();
    const src = source('codex', [conv('old')]);
    t.entries.push({ id: 'codex', source: src });
    const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
    const st = list.store();
    st.archive([['codex', 'old']], true, { keepPin: true });
    st.swept();
    st.flush();
    await list.refresh({ relist: true });
    await list.act('unarchive', [JSON.stringify(['codex', 'old'])]);
    st.swept();
    st.flush();
    await list.refresh({ relist: true });
    clock = now0 + 2 * 3600e3;
    const first = await list.sweep();
    st.flush();
    eq([first.ran, st.record('codex', 'old').archived], [true, false], 'the next hourly pass leaves a conversation just unarchived by hand, however long ago it was active');
    clock = now0 + 15 * DAY;
    const later = await list.sweep();
    st.flush();
    eq([later.ran, st.record('codex', 'old').archived], [true, true], 'and archives it once it has been inactive for the days set since it was unarchived');
    list.dispose();
  }
};
