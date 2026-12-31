// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation whose agent still runs it with no tab of it open (a Session's `live`): its row in the session list
 * (src/session-rules.js, src/session-list.js, src/page/session-row.js). Its tab closing does not put it in Recently
 * closed; it keeps its place among the open rows and its dot, with no stripe drawn and its icon filled, and clicking it
 * opens its tab here again.
 */
const path = require('path');

const DAY = 24 * 3600e3;

module.exports = async ({ eq, tmp, root }) => {
  const R = require(path.join(root, 'src', 'session-rules.js'));
  const Row = require(path.join(root, 'src', 'page', 'session-row.js'));
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));

  /* ── The rules ── */
  {
    const row = (o) => Object.assign({ key: o.title, sourceId: 'codex', sessionId: o.title, title: o.title, lastActiveAt: 1000 * DAY - DAY, activity: 'stopped' }, o);
    eq([R.stripeOf(row({ title: 'a', here: true, live: true })), R.stripeOf(row({ title: 'b', elsewhere: [{ label: 'x' }], live: true })),
      R.stripeOf(row({ title: 'c', live: true })), R.stripeOf(row({ title: 'd', closedAt: 5 })), R.stripeOf(row({ title: 'e' }))],
    ['here', 'elsewhere', 'live', 'closed', ''],
    'a conversation its agent still runs with no tab open has a place of its own, after open here and open elsewhere and before closed here lately');
    eq([R.isOpen(row({ title: 'a', live: true })), R.isOpen(row({ title: 'b', closedAt: 5 }))], [true, false], 'and counts as open in the order of its section');
    eq([Row.barOf({ stripe: 'live' }), Row.stripeWords({ stripe: 'live' }), Row.stripeWords({ stripe: 'live', runs: true }), Row.stripeWords({ stripe: 'here' })],
      ['', '', '', 'Open in this window'],
      'it has no stripe drawn, so no stripe\'s hover; the row\'s hover says it runs in the background with no tab open');
  }

  /* ── The list ── */
  const now0 = 400 * DAY;
  let clock = now0;
  const now = () => clock;
  const { vscode, control } = fake.create({ trusted: true });
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws')) }];
  const shared = tmp('shared');
  const entries = [];
  const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
  const host = { vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(), shared: (name) => path.join(shared, name),
    asksOf: () => 0, open: async () => 'sent', settings: () => ({}) };
  const conv = (id, o = {}) => Object.assign({ sessionId: id, title: id, cwd: '/w', running: false, activity: 'stopped', createdAt: now0 - 30 * DAY,
    lastActiveAt: now0 - DAY, lastReplyAt: now0 - DAY }, o);
  const calls = [];
  const codex = {
    protocol: 1, id: 'codex', label: 'codex', features: ['sessions', 'sessionImport', 'sessionSeen'],
    sessions: [conv('a', { title: 'Alpha', live: true, activity: 'working', running: true, lastActiveAt: now0 - 2 * DAY }), conv('b', { title: 'Beta' }),
      conv('c', { title: 'Gamma', live: 'yes' })],
    planDir: () => '',
    listSessions: async () => ({ sessions: codex.sessions, cursor: null }),
    onDidChangeSessions: new fake.EventEmitter().event,
    sessionActions: { open: ['tab'], create: ['tab'], rename: true, delete: true },
    runSessionAction: async (action, ids, args) => { calls.push([action, ids, args]); return { results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }; },
    importSessions: async () => ({ archived: [], groups: [], pinned: [], colors: {} }),
    noteSeen: () => {},
    sessionForTab: (tab) => (tab && tab.input && tab.input.source === 'codex' ? tab.input.sid : null),
  };
  entries.push({ id: 'codex', source: codex });
  const list = L.createSessionList(host, { now, since: now0 - 300 * DAY });
  const tabs = [{ label: 'Alpha', input: { source: 'codex', sid: 'a' } }, { label: 'Beta', input: { source: 'codex', sid: 'b' } }, { label: 'Gamma', input: { source: 'codex', sid: 'c' } }];
  control.setTabs(tabs, 0);
  await list.refresh();
  clock = now0 + 120e3;
  control.setTabs([{ label: 'x', input: {} }], 0);
  control.fireTabs();
  await list.refresh();
  const m = list.model();
  const sec = (k) => (m.sections.find((s) => s.key === k) || { rows: [] }).rows;
  const by = (t) => sec('ungrouped').find((r) => r.title === t) || {};
  const live = list.rows().filter((r) => r.live === true).map((r) => r.sessionId);
  eq([live, sec('closed').map((r) => r.title).sort()], [['a'], ['Beta', 'Gamma']],
    'a Session\'s live counts only when it is true, and one live is not in Recently closed once its tab closes, where the others are');
  eq([by('Alpha').stripe, by('Alpha').dot, by('Beta').stripe, by('Gamma').stripe], ['live', 'green', 'closed', 'closed'],
    'its own row is placed as one running in the background, with the dot of the turn it runs; the others as closed here lately');
  eq([by('Alpha').alive, by('Beta').alive, by('Gamma').alive], [true, false, false],
    'its icon is the filled one of a conversation whose program runs; the others, which nothing runs, have the framed one');
  eq(by('Alpha').hover.split('\n').includes('Running in the background, no tab open'), true, 'and its hover says so');
  eq(sec('ungrouped').map((r) => r.title), ['Alpha', 'Beta', 'Gamma'], 'it stays among the open rows, before the closed ones though its last message is older than theirs');
  await list.open(by('Alpha').key);
  eq(calls.pop(), ['open', ['a'], { where: 'tab' }], 'clicking it opens its tab in this window again');
  codex.sessions[0] = conv('a', { title: 'Alpha', lastActiveAt: now0 - 2 * DAY });
  await list.refresh({ relist: true });
  const after = list.model();
  eq([after.sections.find((s) => s.key === 'closed').rows.map((r) => r.title).sort(), (after.sections.find((s) => s.key === 'ungrouped').rows.find((r) => r.title === 'Alpha') || {}).stripe],
    [['Alpha', 'Beta', 'Gamma'], 'closed'], 'once its agent no longer runs it, it is in Recently closed with the closed stripe, from when its tab closed');
  /* Kept by its agent with its tab closed: waiting in it, it is not closed; idle, it is closed from when its tab closed,
     as the Claude Code panel's conversation is once its process leaves with the tab. */
  const state = async (o) => {
    codex.sessions[0] = conv('a', { title: 'Alpha', live: true, lastActiveAt: now0 - 2 * DAY, ...o });
    await list.refresh({ relist: true });
    const mm = list.model();
    const row = (mm.sections.find((s) => s.key === 'ungrouped').rows.find((r) => r.title === 'Alpha') || {});
    return [mm.sections.find((s) => s.key === 'closed').rows.some((r) => r.title === 'Alpha'), row.stripe, row.alive];
  };
  eq([await state({ activity: 'waiting' }), await state({ activity: 'stopped' })], [[false, 'live', true], [true, 'closed', true]],
    'one its agent keeps waiting is not in Recently closed; one it keeps idle is, placed as closed, and both have the filled icon, as their agent runs them');
  /* The same with the place OpenCode's source gives a conversation the host keeps with no page of it here, the agent's
     own background process (chat/src/host/session-source.js rowOf): that is the host this window runs it in, not
     another place it is open in. */
  const heldPlace = { elsewhere: [{ kind: 'other', label: 'the Agent Tower background process', detail: [], running: false, background: true }] };
  const inHost = async (o) => {
    const [closed, stripe, alive] = await state({ ...heldPlace, ...o });
    const row = list.model().sections.find((s) => s.key === 'ungrouped').rows.find((r) => r.title === 'Alpha') || {};
    return [closed, stripe, alive, row.elsewhere, row.away];
  };
  eq([await inHost({ activity: 'waiting' }), await inHost({ activity: 'stopped' })], [[false, 'live', true, false, ''], [true, 'closed', true, false, 'background']],
    'held by the host this window runs it in, it is placed as one its agent runs, or as closed once kept idle, not dimmed as open elsewhere; waiting it has no icon of a place at its end, kept idle the background process\'s (test/parts/92hd-session-held-mark.js)');
  eq([R.stripeOf({ title: 'x', live: true, closedAt: 5 }), R.isOpen({ title: 'x', live: true, closedAt: 5 }), R.isOpen({ title: 'x', live: true }),
    R.programRuns({ title: 'x', live: true, closedAt: 5 })], ['closed', false, true, true],
    'a row the list counts closed is ordered and filtered as closed though its agent keeps it, and its icon still says its program runs');
  /* Open in a tab here: its icon says what its source says of its program, filled while it runs and framed once it has
     stopped, the tab still open and the row still placed and striped as open here. */
  const tabbed = async (o) => {
    codex.sessions[1] = conv('b', { title: 'Beta', ...o });
    control.setTabs([{ label: 'Beta', input: { source: 'codex', sid: 'b' } }], 0);
    control.fireTabs();
    await list.refresh({ relist: true });
    const r = list.model().sections.find((x) => x.key === 'ungrouped').rows.find((x) => x.title === 'Beta') || {};
    return [r.stripe, r.alive];
  };
  eq([await tabbed({ alive: true }), await tabbed({ alive: false }), await tabbed({})], [['here', true], ['here', false], ['here', true]],
    'a tab of it open here: filled while its program runs, framed once its source says the program stopped, filled when the source does not say');
  list.dispose();
};
