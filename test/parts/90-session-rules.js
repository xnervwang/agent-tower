// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The session list's rules (src/session-rules.js).
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const R = require(path.join(root, 'src', 'session-rules.js'));
  const DAY = R.DAY_MS, now = 1000 * DAY;
  const row = (o) => Object.assign({ key: o.sessionId || o.title, sourceId: 'codex', sessionId: o.title, title: o.title,
    lastActiveAt: now - DAY, activity: 'stopped' }, o);

  /* ── Dots ── */
  const dots = [
    row({ title: 'dialog', activity: 'waiting', waitingFor: { kind: 'permission', tool: 'Bash' } }),
    row({ title: 'dialog with a question too', activity: 'waiting', waitingFor: { kind: 'choice' }, asks: true }),
    row({ title: 'no reason', activity: 'waiting' }),
    row({ title: 'asked, stopped', asks: true }),
    row({ title: 'asked through the plan', activity: 'waiting', waitingFor: { kind: 'planQuestion' } }),
    row({ title: 'asked, still working', activity: 'working', asks: true }),
    row({ title: 'asked, background left', activity: 'background', asks: true }),
    row({ title: 'working', activity: 'working' }),
    row({ title: 'background', activity: 'background' }),
    row({ title: 'stopped' }),
  ].map((r) => [r.title, R.dotOf(r)]);
  eq(dots, [['dialog', 'red'], ['dialog with a question too', 'red'], ['no reason', 'red'], ['asked, stopped', 'red'],
    ['asked through the plan', 'red'], ['asked, still working', 'green'], ['asked, background left', 'red'],
    ['working', 'green'], ['background', 'greenRing'], ['stopped', '']],
  'a waiting dialog is red, and so is a plan question unless a turn runs, when the dot is the turn\'s green as on the tab; a running turn is green, background work alone a green ring, and the rest have no dot');
  eq(R.DOTS, ['red', 'green', 'greenRing', ''], 'the dots are the tab marks\' three, or none');
  eq(R.DOTS.includes('blue'), false, 'no dot is blue: blue is the stripe of a conversation open in this window');
  eq([R.needsYou(row({ title: 'a', activity: 'waiting' })), R.needsYou(row({ title: 'b', asks: true, activity: 'working' })),
    R.needsYou(row({ title: 'c', activity: 'working' })), R.needsYou(row({ title: 'd', asks: true, activity: 'background' })),
    R.needsYou(row({ title: 'e', asks: true }))], [true, true, false, true, true],
  'Needs you is a dialog or a plan question, whatever the dot: a question asked while a turn runs counts though its dot is green');
  eq([R.dialogOf(row({ title: 'a', activity: 'waiting', waitingFor: { kind: 'permission' } })), R.dialogOf(row({ title: 'b', activity: 'waiting', waitingFor: { kind: 'planQuestion' } })),
    R.dialogOf(row({ title: 'c', activity: 'waiting' })), R.dialogOf(row({ title: 'd', asks: true }))], [true, false, false, false],
  'a dialog is a wait for a reason other than a question in the plan');
  eq([R.passes(row({ title: 'a', activity: 'waiting' }), 'needs'), R.passes(row({ title: 'b', activity: 'waiting', detail: false }), 'needs'),
    R.counts([row({ title: 'a', activity: 'waiting' }), row({ title: 'b', activity: 'waiting', detail: false }), row({ title: 'c', asks: true })]).needs],
  [true, false, 2], 'a row whose state is not read yet draws no dot, so neither the filter nor the count has it');

  /* ── Stripes ── */
  eq([R.stripeOf(row({ title: 'a', here: true, elsewhere: [{ label: 'x' }], closedAt: 5 })),
    R.stripeOf(row({ title: 'b', elsewhere: [{ label: 'x' }], closedAt: 5 })), R.stripeOf(row({ title: 'c', closedAt: 5 })),
    R.stripeOf(row({ title: 'd', elsewhere: [] }))],
  ['here', 'elsewhere', 'closed', ''], 'the stripe is for open here first, then open elsewhere, then closed here lately');
  const away = [{ kind: 'vscode', label: 'proj-b' }];
  eq([R.layerOf(row({ title: 'a', here: true, elsewhere: away, live: true })), R.layerOf(row({ title: 'b', here: true, closedAt: 5 })),
    R.layerOf(row({ title: 'c', elsewhere: away })), R.layerOf(row({ title: 'd', live: true })), R.layerOf(row({ title: 'e', elsewhere: away, closedAt: 5 })),
    R.layerOf(row({ title: 'f', live: true, closedAt: 5 })), R.layerOf(row({ title: 'g', closedAt: 5 })), R.layerOf(row({ title: 'h', elsewhere: [] })), R.layerOf(null)],
  [0, 0, 1, 1, 1, 2, 2, 2, 2],
  'a row open here is in the first layer; one open only somewhere else, or run in the background with no tab, in the second; the rest, one the list counts closed among them, in the third');

  /* ── Unread ── */
  eq([R.unread(row({ title: 'a', lastReplyAt: 10, seenAt: 9 })), R.unread(row({ title: 'b', lastReplyAt: 10, seenAt: 10 })),
    R.unread(row({ title: 'c', lastReplyAt: 10, seenAt: 5, viewedAt: 12 })), R.unread(row({ title: 'd', lastReplyAt: 10, seenAt: 20, unreadMark: true })),
    R.unread(row({ title: 'e' }))],
  [true, false, false, true, false], 'a reply after the last one seen is unread, the agent\'s own viewed time counts as seen, and the mark wins');

  /* ── Sections and order ── */
  const groups = [{ id: 'g1', name: 'Plugins' }, { id: 'g2', name: 'Empty but made', made: true }, { id: 'g3', name: 'Empty' }];
  const rows = [
    row({ title: 'old pinned', lastActiveAt: now - 9 * DAY, pinned: true }),
    row({ title: 'new', lastActiveAt: now - DAY }),
    row({ title: 'newest', lastActiveAt: now - 60e3 }),
    row({ title: 'in group', group: 'g1', lastActiveAt: now - 3 * DAY }),
    row({ title: 'pinned in group', group: 'g1', pinned: true, lastActiveAt: now - 8 * DAY }),
    row({ title: 'archived', archived: true, group: 'g1' }),
    row({ title: 'lost group', group: 'gone' }),
    row({ title: 'closed early', closedAt: 1 }),
    row({ title: 'closed late', closedAt: 2 }),
    row({ title: 'closed and open again', closedAt: 3, here: true }),
  ];
  const out = R.sections(rows, { groups, recent: 10 });
  eq(out.map((s) => [s.key, s.rows.map((r) => r.title)]), [
    ['closed', ['closed late', 'closed early']],
    ['group:g1', ['in group', 'pinned in group']],
    ['group:g2', []],
    ['ungrouped', ['closed and open again', 'newest', 'closed early', 'closed late', 'lost group', 'new', 'old pinned']],
    ['archived', ['archived']],
  ], 'Recently closed, the groups in order (an empty one only if made here), Ungrouped and Archived; in a group or Ungrouped the open rows first, then the rest newest first');
  eq(R.sections(rows, { groups, recent: 1 })[0].rows.map((r) => r.title), ['closed late'], 'Recently closed keeps only the newest, up to the number set');
  eq(R.sections([row({ title: 'closed first', closedAt: 10, lastActiveAt: now }), row({ title: 'closed last', closedAt: 20, lastActiveAt: now - 9 * DAY }),
    row({ title: 'archived first', archived: true, archivedAt: now - 5e6, lastActiveAt: now }),
    row({ title: 'archived last', archived: true, archivedAt: now - 1e6, lastActiveAt: now - 9 * DAY })], { groups: [], before: new Map([['closed', new Map()], ['archived', new Map()]]) })
    .filter((s) => s.key === 'closed' || s.key === 'archived').map((s) => s.rows.map((r) => r.title)),
  [['closed last', 'closed first'], ['archived last', 'archived first']],
  'Recently closed and Archived go by when a row was closed or archived, newest first, whatever its last activity');

  /* ── The order in a group or Ungrouped ── */
  const hm = (h, m, s = 0) => new Date(2030, 0, 15, h, m, s).getTime();
  eq([R.slotOf(hm(10, 0)), R.slotOf(hm(10, 14, 59) + 999), R.slotOf(hm(10, 15)), R.slotOf(hm(10, 44, 30)), R.slotOf(0)],
    [hm(10, 0), hm(10, 0), hm(10, 15), hm(10, 30), 0], 'the local clock is cut into slots of 15 minutes: 10:00 to 10:14 is one, 10:15 starts the next');
  const ung = (list, opts) => R.sections(list, Object.assign({ groups: [] }, opts)).find((s) => s.key === 'ungrouped').rows.map((r) => r.title);
  eq(ung([row({ title: 'closed, newest', lastActiveAt: hm(10, 50) }), row({ title: 'closed, runs', activity: 'working', lastActiveAt: hm(10, 40) }),
    row({ title: 'closed, pinned', pinned: true, lastActiveAt: hm(9, 0) }), row({ title: 'here', here: true, lastActiveAt: hm(10, 5) }),
    row({ title: 'in another window', elsewhere: [{ kind: 'vscode', label: 'proj-b' }], lastActiveAt: hm(10, 20) }),
    row({ title: 'in a terminal', elsewhere: [{ kind: 'terminal', label: 'terminal pts/3' }], lastActiveAt: hm(9, 30) }),
    row({ title: 'here, pinned, runs', here: true, pinned: true, activity: 'working', lastActiveAt: hm(8, 0) }),
    row({ title: 'closed here lately', closedAt: 5, lastActiveAt: hm(10, 45) })]),
  ['here', 'here, pinned, runs', 'in another window', 'in a terminal', 'closed, newest', 'closed here lately', 'closed, runs', 'closed, pinned'],
  'rows open here come first, then the rows open anywhere else, then the rest; a running row and a pinned one take their places by their last activity like any other');
  eq([row({ title: 'closed', lastActiveAt: hm(10, 50) }), row({ title: 'open', here: true, lastActiveAt: hm(9, 0) }), row({ title: 'open, newer', here: true, lastActiveAt: hm(9, 1) }),
    row({ title: 'elsewhere, newest', elsewhere: away, lastActiveAt: hm(10, 55) }), row({ title: 'in the background', live: true, lastActiveAt: hm(10, 52) })]
    .sort(R.compare).map((r) => r.title), ['open, newer', 'open', 'elsewhere, newest', 'in the background', 'closed'],
  'compare goes by layer, then by last activity, newest first');
  eq(ung([row({ title: 'd 9:59', here: true, lastActiveAt: hm(9, 59) }), row({ title: 'a 10:03', here: true, lastActiveAt: hm(10, 3) }),
    row({ title: 'c 10:16', here: true, lastActiveAt: hm(10, 16) }), row({ title: 'b 10:12', here: true, lastActiveAt: hm(10, 12) })]),
  ['c 10:16', 'b 10:12', 'a 10:03', 'd 9:59'], 'shown for the first time, the open rows go by slot, newest first, and within a slot by last activity');

  const showing = (groupsNow = []) => {
    let before;
    return (list, key = 'ungrouped') => {
      const parts = R.sections(list, { groups: groupsNow, before });
      before = R.placesOf(parts);
      return parts.find((x) => x.key === key).rows.map((r) => r.title);
    };
  };
  const show = showing();
  const cv = (title, t, o) => row(Object.assign({ title, here: true, lastActiveAt: t }, o));
  eq(show([cv('a', hm(10, 3)), cv('b', hm(10, 12)), cv('c', hm(10, 16))]), ['c', 'b', 'a'], 'the first call, with nothing kept, goes by last activity');
  eq(show([cv('a', hm(10, 14)), cv('b', hm(10, 12)), cv('c', hm(10, 28))]), ['c', 'b', 'a'],
    'a new message in the same slot leaves a row where it was');
  eq(show([cv('a', hm(10, 14)), cv('b', hm(10, 20)), cv('c', hm(10, 28))]), ['b', 'c', 'a'],
    'a row whose last activity moves into a newer slot goes to the top of that slot');
  eq(show([cv('a', hm(10, 14)), cv('b', hm(10, 20)), cv('c', hm(10, 28)), cv('d', hm(10, 14, 30))]),
    ['b', 'c', 'a', 'd'], 'a row just opened here goes to the end of the slot of its last activity, though a row there has older activity');
  eq(show([cv('a', hm(10, 14), { here: false }), cv('b', hm(10, 20)), cv('c', hm(10, 28)), cv('d', hm(10, 14, 30)), cv('e', hm(10, 40), { here: false })]),
    ['b', 'c', 'd', 'e', 'a'], 'closing a row moves it down among the closed rows by its last activity');
  eq(show([cv('a', hm(10, 14)), cv('b', hm(10, 20)), cv('c', hm(10, 28)), cv('d', hm(10, 14, 30)), cv('e', hm(10, 40), { here: false })]),
    ['b', 'c', 'd', 'a', 'e'], 'opened again, it counts as just opened and goes last in its slot');
  eq(show([cv('a', hm(10, 14)), cv('b', hm(10, 20)), cv('c', hm(10, 28)), cv('d', hm(10, 14, 30)), cv('e', hm(10, 40), { here: false }),
    cv('n', hm(10, 25), { createdAt: hm(10, 24) })]), ['n', 'b', 'c', 'd', 'a', 'e'],
  'a conversation started within the slot of its last activity goes first in that slot, like a row that moves up into it');
  const shut = showing();
  shut([cv('x', hm(9, 0), { here: false }), cv('y', hm(9, 10), { here: false })]);
  eq(shut([cv('x', hm(9, 12), { here: false }), cv('y', hm(9, 10), { here: false })]), ['x', 'y'],
    'closed rows go by last activity alone, with no slots and nothing kept from the last showing');
  const moving = showing([{ id: 'g1', name: 'Plugins' }]);
  moving([cv('p', hm(10, 5), { group: 'g1' }), cv('q', hm(10, 1))]);
  eq(moving([cv('p', hm(10, 5)), cv('q', hm(10, 1))]), ['q', 'p'],
    'each group and Ungrouped keeps its own order: a row moved out of a group into Ungrouped is new there, and goes last in its slot');
  eq([...R.placesOf(R.sections([cv('o', hm(10, 5)), cv('s', hm(10, 6), { here: false }), cv('g', hm(10, 7), { group: 'g1' }),
    cv('w', hm(10, 9), { here: false, elsewhere: away }), cv('b', hm(10, 16), { here: false, live: true })], { groups: [{ id: 'g1', name: 'Plugins' }] }))]
    .map(([k, m]) => [k, [...m].map(([key, v]) => [key, v.layer, v.slot, v.at])]),
  [['group:g1', [['g', 0, hm(10, 0), 0]]], ['ungrouped', [['o', 0, hm(10, 0), 0], ['b', 1, hm(10, 15), 1], ['w', 1, hm(10, 0), 2]]]],
  'placesOf keeps the layer, slot and place of each row in the first two layers, for the groups and Ungrouped only');

  /* Each thing that moves a row to another layer, at one showing after another: the row is new to that layer, as one
     just opened is. */
  const lay = showing();
  const st = {
    h1: { here: true, lastActiveAt: hm(10, 20) }, h2: { here: true, lastActiveAt: hm(10, 5) }, h3: { here: true, lastActiveAt: hm(9, 0) },
    e1: { elsewhere: away, lastActiveAt: hm(10, 25) }, e2: { elsewhere: away, lastActiveAt: hm(10, 8) }, e3: { elsewhere: away, lastActiveAt: hm(10, 1) },
    l1: { live: true, lastActiveAt: hm(10, 10) },
    c1: { lastActiveAt: hm(10, 24) }, c2: { lastActiveAt: hm(9, 0) }, c3: { lastActiveAt: hm(10, 50) },
  };
  const then = (change = {}) => {
    for (const [k, v] of Object.entries(change)) st[k] = Object.assign({}, st[k], v);
    return lay(Object.entries(st).map(([title, v]) => row(Object.assign({ title }, v))));
  };
  eq(then(), ['h1', 'h2', 'h3', 'e1', 'l1', 'e2', 'e3', 'c3', 'c1', 'c2'],
    'the rows open here, h3 too though its message is the oldest, then those open only elsewhere or run in the background together, each of the two by slot, newest first; then the rest by last activity, though c3 is the newest of all');
  eq(then({ e3: { lastActiveAt: hm(10, 13) }, h2: { lastActiveAt: hm(10, 14) } }), ['h1', 'h2', 'h3', 'e1', 'l1', 'e2', 'e3', 'c3', 'c1', 'c2'],
    'a new message in the same slot moves no row, in the first layer or the second');
  eq(then({ e2: { lastActiveAt: hm(10, 16) } }), ['h1', 'h2', 'h3', 'e2', 'e1', 'l1', 'e3', 'c3', 'c1', 'c2'],
    'in the second layer too, a row whose message falls in a newer slot goes first in that slot');
  eq(then({ l1: { here: true, lastActiveAt: hm(10, 14, 30) } }), ['h1', 'h2', 'l1', 'h3', 'e2', 'e1', 'e3', 'c3', 'c1', 'c2'],
    'opened in this window, a row run in the background goes to the first layer, after the rows already in its slot though its message is newer');
  eq(then({ h1: { here: false, elsewhere: away } }), ['h2', 'l1', 'h3', 'e2', 'e1', 'h1', 'e3', 'c3', 'c1', 'c2'],
    'its tab closed here while another window has it, a row goes to the second layer, after the rows already in its slot');
  eq(then({ l1: { here: false } }), ['h2', 'h3', 'e2', 'e1', 'h1', 'e3', 'l1', 'c3', 'c1', 'c2'],
    'so does one whose tab closed here while its agent still runs it, though its message is newer than e3\'s');
  eq(then({ c1: { elsewhere: away } }), ['h2', 'h3', 'e2', 'e1', 'h1', 'c1', 'e3', 'l1', 'c3', 'c2'],
    'opened in another window, a row goes to the second layer, after the rows already in its slot though its message is newer than h1\'s');
  eq(then({ c2: { live: true, lastActiveAt: hm(10, 14, 45) } }), ['h2', 'h3', 'e2', 'e1', 'h1', 'c1', 'e3', 'l1', 'c2', 'c3'],
    'so does one its agent starts running in the background with no tab');
  eq(then({ e3: { elsewhere: [], live: true }, c2: { live: false, elsewhere: away } }), ['h2', 'h3', 'e2', 'e1', 'h1', 'c1', 'e3', 'l1', 'c2', 'c3'],
    'a row that goes from open elsewhere to run in the background, or back, stays in the second layer and keeps its place');
  eq(then({ e1: { elsewhere: [] } }), ['h2', 'h3', 'e2', 'h1', 'c1', 'e3', 'l1', 'c2', 'c3', 'e1'],
    'closed everywhere, a row goes to the third layer, by its last message');
  eq(then({ l1: { closedAt: 5 } }), ['h2', 'h3', 'e2', 'h1', 'c1', 'e3', 'c2', 'c3', 'e1', 'l1'],
    'so does one whose agent no longer runs it, which the list counts closed');
  eq(then({ h2: { here: false } }), ['h3', 'e2', 'h1', 'c1', 'e3', 'c2', 'c3', 'e1', 'l1', 'h2'],
    'and one whose tab closed here, with nothing else showing it or running it, while the first layer keeps h3');
  eq(then({ n: { elsewhere: away, createdAt: hm(10, 15, 30), lastActiveAt: hm(10, 16, 30) } }), ['h3', 'n', 'e2', 'h1', 'c1', 'e3', 'c2', 'c3', 'e1', 'l1', 'h2'],
    'a conversation started within its slot in another window goes first in that slot of the second layer');

  /* ── Filters and counts ── */
  const mixed = [row({ title: 'a', here: true, pinned: true }), row({ title: 'b', activity: 'working' }), row({ title: 'c', activity: 'background', asks: true }),
    row({ title: 'd', activity: 'waiting' }), row({ title: 'e', pinned: true })];
  eq(R.counts(mixed), { all: 5, open: 1, running: 2, needs: 2, pinned: 2 },
    'the chips count All, Open (in this window), Running (a turn or background work), Needs you and Pinned');
  eq(mixed.filter((r) => R.passes(r, 'pinned')).map((r) => r.title), ['a', 'e'], 'Pinned keeps only the pinned rows, open or not');

  /* ── Archiving on its own ── */
  const old = { lastActiveAt: now - 20 * DAY };
  const due = (o) => R.archiveDue(row(Object.assign({ title: 'x' }, old, o)), { days: 14, now, groups: new Set(['g1']) });
  eq([due({}), due({ lastActiveAt: now - 13 * DAY }), due({ here: true }), due({ elsewhere: [{ label: 'terminal' }] }),
    due({ activity: 'working' }), due({ activity: 'background' }), due({ activity: 'waiting' }), due({ asks: true }),
    due({ lastReplyAt: now, seenAt: 0 }), due({ group: 'g1' }), due({ group: 'deleted group' }), due({ pinned: true }), due({ archived: true }),
    R.archiveDue(row(Object.assign({ title: 'off' }, old)), { days: 0, now })],
  [true, false, false, false, false, false, false, false, false, false, true, false, false, false],
  'a conversation inactive for the days set is archived, unless it is open, running, waiting, asking, unread, grouped, pinned or archived already; 0 days turns this off');

  /* ── Deleting ── */
  const del = (o) => R.deleteBlocker(row(Object.assign({ title: 'x', archived: true }, o)));
  eq([del({}), del({ archived: false }), del({ pinned: true }), del({ here: true }), del({ elsewhere: [{ label: 'a terminal' }] }), del({ activity: 'working' })],
    ['', '', 'it is pinned', 'it is open in this window', 'it is open in a terminal', 'it is running'],
    'a conversation, archived or not, that is not pinned, open anywhere or running can be deleted, and the list says why not');
  const at = (o) => R.deleteDueAt(row(Object.assign({ title: 'x', archived: true }, o)), { days: 90 });
  eq([at({ archivedAt: now - 100 * DAY, lastActiveAt: now - 200 * DAY }), at({ archivedAt: now - 100 * DAY, lastActiveAt: now - 10 * DAY }),
    at({ archived: false }), at({ pinned: true }), R.deleteDueAt(row({ title: 'off', archived: true, archivedAt: 1 }), { days: 90, on: false })],
  [now - 10 * DAY, now + 80 * DAY, null, null, null],
  'deleting on its own counts from the later of when it was first seen archived and its last activity; never for a conversation that is not archived, is pinned, or when deleting is off');
  eq([R.deleteDue(row({ title: 'a', archived: true, archivedAt: now - 91 * DAY, lastActiveAt: now - 91 * DAY }), { days: 90, now }),
    R.deleteDue(row({ title: 'b', archived: true, archivedAt: now - 91 * DAY, lastActiveAt: now - 91 * DAY, here: true }), { days: 90, now })],
  [true, false], 'a conversation that is due is deleted only if nothing blocks it');

  /* ── Search ── */
  const s = row({ title: 'Fix the Login', sessionId: '0199aaaa-bbbb-7ccc-8ddd-eeeeffff0000', branch: 'feature/auth' });
  const o = row({ title: 'x', sessionId: 'ses_df3c20000ffeFakeSession016' });
  eq([R.matches(s, 'login'), R.matches(s, 'AUTH'), R.matches(s, 'bbbb-7c'), R.matches(s, 'bbb'), R.matches(o, 'eSess'), R.matches(s, 'nothing'), R.matches(s, '')],
    [true, true, true, false, true, false, true], 'search matches the title or branch in any case, and four or more characters of any agent\'s id');
  eq([R.matchesIds('bbbb'), R.matchesIds(' bbb '), R.matchesIds('bb bb'), R.matchesIds(''), R.matchesIds(undefined)], [true, false, false, false, false],
    'matchesIds() is true only for text of four or more characters with no space');
};
