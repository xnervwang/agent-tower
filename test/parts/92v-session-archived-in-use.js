// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An archived conversation that is used again (src/session-list.js, src/session-rules.js): while it is open it shows no
 * countdown to its deletion, and it stays in Archived however it is used, for each of the four agents: opened, written
 * in from its tab or from another program, or woken into a turn by a message the user did not type (a supervisor's, a
 * scheduled prompt, a background job's notice), which the list sees only as the conversation's newer activity. Only
 * Unarchive takes it out. A conversation unarchived by hand is not archived again by the next hourly pass.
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
  /* The date as the hover writes Started and Last active, without the time. */
  const day = (ms) => { const d = new Date(ms), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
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

  for (const sourceId of ['claude-code', 'codex', 'opencode', 'antigravity']) {
    const t = setup();
    const src = source(sourceId, [conv('used'), conv('peeked'), conv('elsewhere'), conv('woken')]);
    t.entries.push({ id: sourceId, source: src });
    const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
    const st = list.store();
    st.archive([[sourceId, 'used'], [sourceId, 'peeked'], [sourceId, 'elsewhere'], [sourceId, 'woken']], true);
    st.swept();
    st.flush();
    clock = now0 + 60e3;
    t.control.setTabs([{ label: 'used', input: { source: sourceId, sid: 'used' } }, { label: 'peeked', input: { source: sourceId, sid: 'peeked' } }], 0);
    await list.refresh({ relist: true });
    const opened = rowOf(list, sourceId, 'used');
    eq([sectionOf(list, sourceId, 'used'), !!opened && opened.time, !!opened && opened.due], ['archived', '1mo', false],
      `${sourceId}: an archived conversation opened from Archived stays there, and its row shows its last activity, not a countdown`);
    /* The user writes in one in its tab, and in another in another program; a third runs a turn it was woken into. */
    clock = now0 + 120e3;
    Object.assign(src.sessions[0], { lastUserAt: now0 + 110e3, lastActiveAt: now0 + 115e3, lastReplyAt: now0 + 115e3, viewedAt: now0 + 115e3 });
    Object.assign(src.sessions[2], { lastUserAt: now0 + 100e3, lastActiveAt: now0 + 105e3, lastReplyAt: now0 + 105e3, viewedAt: now0 + 105e3,
      elsewhere: [{ kind: 'terminal', label: 'terminal pts/1' }] });
    Object.assign(src.sessions[3], { lastUserAt: now0 + 90e3, lastActiveAt: now0 + 118e3, running: true, activity: 'working' });
    await list.refresh({ relist: true });
    st.flush();
    const where = (id) => [sectionOf(list, sourceId, id), st.record(sourceId, id).archived];
    eq([where('used'), where('elsewhere'), where('woken'), where('peeked')],
      [['archived', true], ['archived', true], ['archived', true], ['archived', true]],
      `${sourceId}: written in from its tab or from another program, or running a turn it was woken into, an archived conversation stays in Archived, as one only opened does`);
    clock = now0 + 3 * 3600e3;
    await list.sweep();
    await list.refresh({ relist: true });
    st.flush();
    eq(where('used'), ['archived', true], `${sourceId}: and stays there through the hourly pass`);
    await list.act('unarchive', [JSON.stringify([sourceId, 'used'])]);
    st.flush();
    await list.refresh({ relist: true });
    eq(where('used'), ['ungrouped', false], `${sourceId}: Unarchive takes it out to Ungrouped`);
    list.dispose();
  }

  /* ── Opened again by a supervisor, for each agent ──
     A supervisor's resume runs it in the conversation host with no tab, the host's process the one place it is open
     (`live`, a place marked `background`), or opens its tab behind the one in front; a link opens it as the row does
     (openFor). Each keeps it in Archived, in this window's list and in the chat pages' history list, and so does a
     window reloaded on the same record. */
  const history = require(path.join(root, 'src', 'session-history.js'));
  const HOST_PLACE = { kind: 'other', label: 'Agent Tower background', detail: [], running: true, background: true };
  for (const sourceId of ['claude-code', 'codex', 'opencode', 'antigravity']) {
    const t = setup();
    const src = source(sourceId, [conv('hosted'), conv('behind'), conv('linked'), conv('front')]);
    t.entries.push({ id: sourceId, source: src });
    let list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
    const st = list.store();
    st.archive([[sourceId, 'hosted'], [sourceId, 'behind'], [sourceId, 'linked']], true);
    st.swept();
    st.flush();
    clock = now0 + 60e3;
    t.control.setTabs([{ label: 'front', input: { source: sourceId, sid: 'front' } }], 0);
    await list.refresh({ relist: true });
    /* The supervisor's message starts a turn in each. */
    clock = now0 + 120e3;
    const turn = { lastUserAt: now0 + 90e3, lastActiveAt: now0 + 118e3, running: true, activity: 'working', lastTurnBySupervisor: true };
    Object.assign(src.sessions[0], turn, { live: true, elsewhere: [HOST_PLACE] });
    Object.assign(src.sessions[1], turn);
    Object.assign(src.sessions[2], turn);
    t.control.setTabs([{ label: 'front', input: { source: sourceId, sid: 'front' } }, { label: 'behind', input: { source: sourceId, sid: 'behind' } }], 0);
    const opened = await list.openFor(sourceId, 'linked', { unshown: true });
    await list.refresh({ relist: true });
    const where = (l, id) => [sectionOf(l, sourceId, id), l.store().record(sourceId, id).archived];
    const inHistory = (l) => { const h = history.historyOf(l); return ['hosted', 'behind', 'linked'].map((id) => [h.archived.some((r) => r.id === id), h.rows.some((r) => r.id === id)]); };
    const hosted = rowOf(list, sourceId, 'hosted');
    eq([where(list, 'hosted'), where(list, 'behind'), where(list, 'linked'), !!hosted && hosted.due, opened && opened.outcome, inHistory(list)],
      [['archived', true], ['archived', true], ['archived', true], false, 'done', [[true, false], [true, false], [true, false]]],
      `${sourceId}: run by the conversation host with no tab, opened in a tab behind, or opened as a link does, a supervisor's turn running in it, an archived conversation stays in Archived here and in the history list`);
    list.dispose();
    list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
    await list.refresh({ relist: true });
    eq([where(list, 'hosted'), where(list, 'behind'), where(list, 'linked')], [['archived', true], ['archived', true], ['archived', true]],
      `${sourceId}: and a window reloaded on the same record shows them there too`);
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
