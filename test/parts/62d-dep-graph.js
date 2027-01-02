// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The dependency graph across conversations (src/dep-graph.js), what the host reads it from (src/dep-graph-host.js),
 * and the graph tab's layout (src/page/dep-graph-page.js layout).
 */
const fs = require('fs');
const path = require('path');

const A = 'aaaaaaaa-1111-4222-8333-444444444444';
const B = 'bbbbbbbb-1111-4222-8333-444444444444';
const C = 'cccccccc-1111-4222-8333-444444444444';
const D = 'codex:01a2b3c4-0000-7000-8000-000000000001';

module.exports = async ({ eq, tmp, root, wait }) => {
  const graphs = require(path.join(root, 'src', 'dep-graph.js'));
  const until = async (fn, ms) => { const end = Date.now() + ms; while (!fn() && Date.now() < end) await wait(50); };
  const { readPlanAt } = require(path.join(root, 'src', 'workplan.js'));
  const dir = tmp('dep-graph');
  const plan = (id, nodes) => { const f = path.join(dir, `${id}.json`); fs.writeFileSync(f, JSON.stringify({ nodes })); return readPlanAt(f, id); };
  const wait2 = (key, title) => ({ title: `wait on ${title}`, state: 'waiting', waitingOn: 'session', awaits: { session: key, title } });
  const convs = new Map([
    [A, { title: 'A', where: { kind: 'here', label: 'this window' }, dot: 'working', plan: plan(A, [wait2(B, 'B'), wait2(B, 'B'), { title: 'ask', state: 'waiting', waitingOn: 'user', question: 'Go?' },
      { title: 'later', state: 'discussing', waitingOn: 'user', question: 'Maybe?' }, { title: 'which', state: 'waiting', waitingOn: 'session' }, { title: 'doing it', state: 'doing' }]),
    reply: { text: '## Done\n\nAll **good** now.', at: 1 } }],
    [B, { title: 'B', where: { kind: 'window', label: 'proj' }, plan: plan(B, [wait2(A, 'A')]) }],
    [D, { title: 'D', where: { kind: 'background', label: '' }, plan: plan('01a2b3c4-0000-7000-8000-000000000001', [{ title: 'x', state: 'doing' }]) }],
  ]);
  const g = graphs.build({ convs, stewards: { [C]: { manages: [A, D], names: { [A]: 'A' }, title: 'Supervisor' } }, leads: { [A]: { lead: C, term: 1 } } });
  const a = g.nodes.get(A);
  eq([a.waitsUser, a.waitsUnknown, a.waitsOthers, a.doing, a.waitedBy], [1, 1, 2, 1, 1],
    'a conversation counts its waiting rows on the user, on no named conversation, on others, its rows under way, and the rows waiting on it; a discussing row does not count');
  const ab = g.edges.find((e) => e.kind === 'wait' && e.from === A && e.to === B);
  eq([ab.count, ab.mutual, g.edges.find((e) => e.from === B && e.to === A).mutual], [2, true, true], 'two conversations that wait on each other are mutual both ways, with the rows counted');
  eq([g.nodes.get(C).supervisor, g.nodes.get(C).title, g.edges.find((e) => e.kind === 'manage' && e.to === A).lead, g.edges.find((e) => e.kind === 'manage' && e.to === D).lead],
    [true, 'Supervisor', true, false], 'a supervisor gets an edge to each conversation it manages, marked lead where it leads');
  eq(a.last, 'Done', 'the latest line is the first line of the reply with words, without its markdown marks');
  eq(graphs.countsOf(g, A), { user: 1, others: 3, waitedBy: 1 }, 'a row of the session list gets the three counts');
  eq(graphs.countsOf(g, C), null, 'one with nothing to count gets none');

  const v = graphs.viewOf(g, new Set([A]));
  eq([v.center.map((n) => n.key), v.ring.map((n) => n.key).sort()], [[A], [B, C].sort()], 'the window\'s conversation is in the middle, those connected to it around it');
  eq(v.others.count, 1, 'the rest that has rows under way is folded into one box');
  eq([v.others.titles, graphs.viewOf(g, new Set([A]), { all: true }).others.titles], [['D'], []], 'the folded box lists the titles folded into it, for its hover; with Show all, none');
  eq(v.edges.some((e) => e.to === 'others' || e.from === 'others'), true, 'and an edge into the folded ones goes to that box');
  const all = graphs.viewOf(g, new Set([A]), { all: true });
  eq([all.others.count, all.outer.map((n) => n.key)], [0, [D]], 'Show all draws the folded ones too');
  eq(graphs.viewOf(g, new Set([A]), { manage: false }).ring.map((n) => n.key), [B], 'without supervisors\' edges a supervisor is not a neighbour');

  const links = graphs.linksOf(g, A, { relays: [{ from: C, to: A, at: 5 }, { from: C, to: A, at: 9 }], talks: [{ a: B, b: A, count: 3 }] });
  eq([links.supervisors.map((s) => [s.key, s.lead]), links.rows.length, links.rows[0].awaits.mutual, links.waitedBy.map((w) => w.key), links.relays.map((r) => [r.key, r.direction, r.count, r.at]),
    links.talks.map((t) => [t.key, t.count])], [[[C, true]], 5, true, [B], [[C, 'in', 2, 9]], [[B, 3]]],
  'the agent map view gets the supervisors, the rows under way with what they wait on, those waiting on it, relays and messages');
  const waiter = graphs.linksOf(g, B).waitedBy.find((w) => w.key === A);
  eq(waiter && [waiter.dot, waiter.last, waiter.lastAt, waiter.doing, waiter.subagents], ['working', 'Done', 1, 1, null],
    'each other conversation of the links carries its state, its latest line and when, its rows doing and its subagents (null where not known), for its hover on the map');
  eq(['dot', 'last', 'lastAt', 'doing', 'subagents'].every((k) => k in links.supervisors[0]), true, 'a supervisor the graph has no plan of carries them too');
  const noted = graphs.planPart(plan('ffffffff-1111-4222-8333-444444444444', [{ title: 'review', state: 'waiting', waitingOn: 'someone', note: ' the maintainer\n  of the repo ' },
    { title: 'ci', state: 'waiting', waitingOn: 'build' }]), '');
  eq(noted.rows.map((r) => [r.number, r.note]), [['1', 'the maintainer of the repo'], ['2', '']],
    'a row under way carries its note on one line, which the agent map shows on hover for a wait on no conversation');

  /* The host, on a folder of plans. */
  const { createDepGraph } = require(path.join(root, 'src', 'dep-graph-host.js'));
  const plans = tmp('dep-graph-plans');
  const home = tmp('dep-graph-home');
  fs.writeFileSync(path.join(plans, `${A}.json`), JSON.stringify({ nodes: [wait2(B, 'B')] }));
  fs.writeFileSync(path.join(plans, `${A}.title.json`), JSON.stringify({ title: 'From the title file' }));
  fs.writeFileSync(path.join(plans, `${A}.reply.json`), JSON.stringify({ reply: 'Latest words', at: 3 }));
  fs.writeFileSync(path.join(plans, `${A}.tasks`), JSON.stringify({ tasks: [{ type: 'subagent', status: 'running' }, { type: 'shell', status: 'running' }] }));
  const registry = { list: () => [{ id: 'claude-code', source: { planDir: () => plans } }] };
  const host = createDepGraph({ registry, say() {}, sessionList: { rows: () => [] }, hostAlive: () => false }, { home, scanMs: 60000, placesMs: 60000 });
  let changes = 0;
  host.onDidChange(() => { changes++; });
  await until(() => host.graph().nodes.has(A), 3000);
  const n = host.graph().nodes.get(A);
  eq([n.title, n.last, n.subagents, n.waitsOthers], ['From the title file', 'Latest words', 1, 1], 'the host reads a plan with its title, latest reply and running sub-agents beside it');
  eq(host.of('claude', A).rows.length, 1, 'of() takes an engine id as well as a source id');
  fs.writeFileSync(path.join(plans, `${A}.json`), JSON.stringify({ nodes: [{ title: 'ask', state: 'waiting', waitingOn: 'user', question: 'Go?' }] }));
  await until(() => host.graph().nodes.get(A) && host.graph().nodes.get(A).waitsUser === 1, 5000);
  eq([host.graph().nodes.get(A).waitsUser, changes >= 2], [1, true], 'a plan written again is read again and the listeners hear of it');
  host.wantMap('claude', A);
  eq([host.takeMapWanted('claude-code', B), host.takeMapWanted('claude-code', A), host.takeMapWanted('claude-code', A)], [false, true, false],
    'Show agent map is taken once, by the conversation it names');
  host.dispose();

  /* The graph tab's layout. */
  const page = require(path.join(root, 'src', 'page', 'dep-graph-page.js'));

  /* Its hovers, the page's own tip, in the tab's words. */
  const { wordsFor } = require(path.join(root, 'src', 'dep-graph-view.js'));
  const wEn = wordsFor('en');
  /* A card's field for its subagents is named as the agent map's section is, and as Claude Code's and Codex's panels
     name theirs. */
  eq(wEn.subagents, 'Subagents', 'the card names its subagents Subagents, the word of its own hover and of the agent map');
  const t = (h, m) => new Date(2026, 11, 23, h, m, 0).getTime();
  const card = { key: A, sessionId: A, title: 'Add CSV export', where: { kind: 'window', label: 'proj' }, dot: 'working', doing: 1, waitsUser: 2, waitsUnknown: 1, waitedBy: 3,
    subagents: 2, supervisor: true, last: 'Wrote the exporter', lastAt: t(14, 5), rows: [{ number: '1', title: 'Write the exporter', state: 'doing' }, { number: '2', title: 'Column order', state: 'waiting' }] };
  eq(page.cardTip(card, wEn, t(14, 30)).split('\n'), ['Add CSV export', 'window proj', 'working', 'Rows: 1 doing, 1 waiting', '1. Write the exporter', '2 rows wait on your answer',
    '1 row waits on a conversation the plan does not name', '3 rows of other conversations wait on it', '2 subagents running', 'Supervises other conversations', 'Latest, 14:05: Wrote the exporter'],
  'a card\'s hover says all the model has of it: where, its state, its rows, what each badge counts, who waits on it, its subagents and its latest line with its time');
  eq(page.othersTip({ count: 3, waitsUser: 1, titles: ['Budget alerts', 'Docs site refresh'] }, wEn).split('\n'), ['3 more · 1 waits on you', 'A click draws them all', 'Folded into this box:', 'Budget alerts', 'Docs site refresh', '\u2026'],
    'the more box\'s hover: its words whole, what a click does, and the titles folded into it');
  eq(page.cardTip({ ...card, rows: [], doing: 0, waitsUser: 1, waitsUnknown: 2, waitedBy: 1, subagents: 1, supervisor: false, last: '' }, wEn, t(14, 30)).split('\n').slice(2),
    ['working', '1 row waits on your answer', '2 rows wait on a conversation the plan does not name', '1 row of other conversations waits on it', '1 subagent running'],
    'a count of one reads in the singular: 1 row waits, 1 subagent');
  eq([page.othersText({ count: 2, waitsUser: 2 }, wEn), page.othersText({ count: 2, waitsUser: 0 }, wEn),
    page.edgeTips({ kind: 'wait', from: A, to: B, count: 1, rows: [] }, (k) => k, wEn).countTip], ['2 more · 2 wait on you', '2 more', '1 row waits'],
    'the more box and a line\'s count in the plural for more than one, in the singular for one');
  const named = (k) => ({ [A]: 'Add CSV export', [B]: 'Review' }[k] || k);
  eq([page.edgeTips({ kind: 'wait', from: A, to: B, count: 2, mutual: true, rows: [{ number: '2', title: 'Rounding' }] }, named, wEn),
    page.edgeTips({ kind: 'manage', from: B, to: A, lead: false, rows: [] }, named, wEn).tip],
  [{ tip: 'Add CSV export and Review wait on each other\n2. Rounding', countTip: '2 rows wait\n2. Rounding' }, 'Review observes Add CSV export'],
  'a line\'s hover says who waits on or leads whom by name with the rows it stands for, its count how many rows wait');
  const zh = wordsFor('zh-cn');
  eq(page.cardTip({ ...card, supervisor: false, lastAt: 0, last: '' }, zh, t(14, 30)).split('\n').slice(0, 4), ['Add CSV export', '窗口 proj', '在做', '行：在做 1，在等 1'], 'in Chinese too');
  const tabHtml = fs.readFileSync(path.join(root, 'src', 'dep-graph-view.js'), 'utf8');
  eq([/media\('claude-page-tip\.js'\)/.test(tabHtml), /media\('claude-page-tip\.css'\)/.test(tabHtml), tabHtml.indexOf("media('claude-page-tip.js')") < tabHtml.indexOf("media('graph-cards.js')")],
    [true, true, true], 'the tab loads the page\'s tip and its look, before the cards that give it their titles');
  const lay = page.layout(Object.assign({}, v, { edges: v.edges }));
  const boxes = [...lay.at.values()];
  const apart = boxes.every((p, i) => boxes.every((q, j) => i === j || Math.abs(p.x - q.x) >= page.W || Math.abs(p.y - q.y) >= page.H));
  eq([lay.at.get(A), apart, lay.at.has('others')], [{ x: 0, y: 0 }, true, true], 'the tab puts the window\'s conversation at the centre, no two boxes overlap, and the folded box is drawn');
  const many = { center: [{ key: A }], ring: Array.from({ length: 30 }, (_, i) => ({ key: `k${i}`, title: `t${i}` })), outer: [], others: { count: 0 }, edges: [] };
  const lay2 = page.layout(many);
  const pts = [...lay2.at.values()];
  eq(pts.every((p, i) => pts.every((q, j) => i === j || Math.abs(p.x - q.x) >= page.W || Math.abs(p.y - q.y) >= page.H)), true, 'thirty neighbours do not overlap either');
  eq(page.sideOf(B, new Set([A]), [{ kind: 'wait', from: A, to: B, count: 1 }]), 1, 'what the centre waits on goes to its right');
  eq(page.sideOf(C, new Set([A]), [{ kind: 'manage', from: C, to: A, count: 1 }]), 0, 'its supervisor to its left');

  /* A line that would pass under another card goes round it. */
  const GC = require(path.join(root, 'chat', 'media', 'graph-cards.js'));
  const from = { x: -300, y: -150, w: 216, h: 44 }, to = { x: 0, y: 70, w: 216, h: 44 }, between = { x: 0, y: -30, w: 216, h: 44 };
  const straight = GC.cubic(from, to, 0, 0, 'y', 'y');
  eq(GC.hits(straight, [between]) > 0, true, 'a line from above left into the top of the lower card passes under the card between them');
  const routed = GC.path(from, to, 0, 0, 0.5, [from, to, between]);
  const parts = routed.d.match(/-?\d+(?:\.\d+)?/g).map(Number);
  const c = { p0: { x: parts[0], y: parts[1] }, c1: { x: parts[2], y: parts[3] }, c2: { x: parts[4], y: parts[5] }, p3: { x: parts[6], y: parts[7] } };
  eq(GC.hits(c, [between]), 0, 'told to keep off it, the line picks sides and a bend that pass no card');
  /* Two conversations that wait on each other: two lines that never cross. */
  const ptsOf = (geo) => Array.from({ length: 41 }, (_, i) => { const t = i / 40, u = 1 - t, c = geo.c;
    return { x: u * u * u * c.p0.x + 3 * u * u * t * c.c1.x + 3 * u * t * t * c.c2.x + t * t * t * c.p3.x, y: u * u * u * c.p0.y + 3 * u * u * t * c.c1.y + 3 * u * t * t * c.c2.y + t * t * t * c.p3.y }; });
  const cross = (p, q) => { const o = (a, b, c) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
    for (let i = 1; i < p.length; i++) for (let j = 1; j < q.length; j++) if (o(p[i - 1], p[i], q[j - 1]) * o(p[i - 1], p[i], q[j]) < 0 && o(q[j - 1], q[j], p[i - 1]) * o(q[j - 1], q[j], p[i]) < 0) return true;
    return false; };
  const [there, back] = GC.pair({ x: 0, y: -60, w: 216, h: 44 }, { x: 420, y: 230, w: 216, h: 44 }, 8);
  eq(cross(ptsOf(there), ptsOf(back)), false, 'a pair that waits on each other is drawn as two lines that do not cross');
  /* Columns, as the agent map view lays out its picture: a supervisor of the middle on its left, what it manages and
     what it waits on on its right. */
  const sides = page.layout({ center: [{ key: A, title: 'a' }], ring: [{ key: B, title: 'b' }, { key: C, title: 'c' }, { key: D, title: 'd' }], outer: [], others: { count: 0 },
    edges: [{ kind: 'manage', from: C, to: A, count: 1 }, { kind: 'manage', from: A, to: D, count: 1 }, { kind: 'wait', from: A, to: B, count: 1 }] }).at;
  eq([sides.get(C).x < 0, sides.get(D).x > 0, sides.get(B).x === sides.get(D).x, sides.get(D).y < sides.get(B).y], [true, true, true, true],
    'its supervisor in the column on the left; what it manages, then what it waits on, in one column on the right');
  /* A supervisor in the middle with forty conversations it manages, as a supervisor of many has: fitted to a large
     editor its cards keep their size; the side goes in two columns half a row apart, and a line into a card of the
     outer one runs level between two cards of the inner one. */
  const kids = Array.from({ length: 40 }, (_, i) => ({ key: `m${i}`, title: `managed ${String(i).padStart(2, '0')}` }));
  const big = { center: [{ key: A, title: 'a' }], ring: kids, outer: [], others: { count: 0 }, edges: kids.map((n) => ({ kind: 'manage', from: A, to: n.key, count: 1 })) };
  const lay40 = page.layout(big, { aspect: 1270 / 1990, width: 1990 });
  const at40 = [...lay40.at.entries()];
  const xs40 = [...new Set(kids.map((n) => lay40.at.get(n.key).x))].sort((a, b) => a - b);
  const k40 = Math.min(page.MAX_ZOOM, 1990 / lay40.bounds.w, 1270 / lay40.bounds.h);
  eq([at40.every(([, p], i) => at40.every(([, q], j) => i === j || Math.abs(p.x - q.x) >= page.W || Math.abs(p.y - q.y) >= page.H)), xs40.length, xs40[0] > 0, k40 >= 0.95],
    [true, 2, true, true], `forty managed: no two cards overlap, they take two columns on the right, and fitted to 1990 by 1270 they keep their size (${k40.toFixed(2)})`);
  const inner = kids.filter((n) => lay40.at.get(n.key).x === xs40[0]), outerCol = kids.filter((n) => lay40.at.get(n.key).x === xs40[1]);
  const gapAt = (y) => inner.every((n) => Math.abs(lay40.at.get(n.key).y - y) >= page.H / 2 + 6);
  eq([inner.length, outerCol.length, outerCol.every((n) => gapAt(lay40.at.get(n.key).y))], [20, 20, true], 'twenty in each, each card of the outer one level with a gap between two of the inner one');
  const box40 = (k) => ({ x: lay40.at.get(k).x, y: lay40.at.get(k).y, w: page.W, h: page.H });
  const avoid40 = [...lay40.at.keys()].map(box40);
  const off40 = (from, to) => avoid40.filter((r) => r !== from && r !== to && !(r.x === from.x && r.y === from.y) && !(r.x === to.x && r.y === to.y));
  /* Spread along the supervisor's side in the order of the cards they go to, as the page spreads them. */
  const order40 = kids.slice().sort((x, y) => lay40.at.get(x.key).y - lay40.at.get(y.key).y).map((n) => n.key);
  const spread40 = (k) => (order40.indexOf(k) - (order40.length - 1) / 2) * Math.min(9, (page.H - 16) / (order40.length - 1));
  const lines40 = kids.map((n) => page.sideBySide(GC, box40(A), box40(n.key), { from: spread40(n.key), to: 0 }, avoid40));
  const straightOf = (g) => { const m = /L(-?[\d.]+),(-?[\d.]+)$/.exec(g.d); return m ? { y: +m[2] } : null; };
  eq([lines40.every(Boolean), lines40.filter((g) => /L/.test(g.d)).length, lines40.every((g, i) => !GC.hits(g.c, off40(box40(A), box40(kids[i].key)))),
    outerCol.every((n) => { const g = lines40[kids.indexOf(n)]; const st = straightOf(g); return !!st && gapAt(st.y); })],
  [true, 20, true, true], 'and each of its lines leaves the supervisor\'s side and keeps off every other card: to the outer column a curve across the lane, then level between two cards into its own');
  eq([lines40.every((g) => Math.abs(g.c.p0.x - (box40(A).x + page.W / 2 + 1)) < 0.6), lines40.reduce((n, g, i) => n + GC.crossings(g.c, lines40.filter((_, j) => j !== i).map((x) => x.c)), 0)], [true, 0],
    'all forty leave its right side, and no two of them cross: the curves of one fan bend in step');
  /* A supervisor in the left column that leads the upper of the window's two conversations, below one in that column
     that waits on the lower: its line can only cross that wait in the lane, and it does, rather than go round. */
  const X = ['x1', 'x2', 'x3', 'x4'];
  const cross4 = page.layout({ center: [{ key: X[0], title: 'expenses' }, { key: X[1], title: 'two things' }], ring: [{ key: X[2], title: 'add import' }, { key: X[3], title: 'release' }], outer: [], others: { count: 0 },
    edges: [{ kind: 'wait', from: X[2], to: X[1], count: 1 }, { kind: 'wait', from: X[3], to: X[1], count: 1 }, { kind: 'manage', from: X[3], to: X[0], count: 1 }] }, { aspect: 0.8, width: 1000 }).at;
  const b4 = (k) => ({ x: cross4.get(k).x, y: cross4.get(k).y, w: page.W, h: page.H });
  const avoid4 = X.map(b4);
  const wait4 = page.sideBySide(GC, b4(X[2]), b4(X[1]), { from: 0, to: 0 }, avoid4);
  const round4 = GC.path(b4(X[3]), b4(X[0]), 0, 0, 0.75, avoid4, null, [wait4.c]);
  const across4 = page.sideBySide(GC, b4(X[3]), b4(X[0]), { from: 0, to: 0 }, avoid4);
  eq([cross4.get(X[2]).x < 0 && cross4.get(X[3]).x < 0, cross4.get(X[2]).y < cross4.get(X[3]).y, page.sideBySide(GC, b4(X[3]), b4(X[0]), { from: 0, to: 0 }, avoid4, 0.5, [wait4.c]),
    GC.crossings(across4.c, [wait4.c]), page.lengthOf(round4.c) > page.DETOUR * page.lengthOf(across4.c)], [true, true, null, 1, true],
  'a supervisor\'s line that could keep off a wait only by a long way round goes straight across the lane, crossing it once');
  eq(page.levelRoute(GC, { x: 0, y: 0, w: 216, h: 44 }, { x: 400, y: 0, w: 216, h: 44 }, { from: 0, to: 0 }, [{ x: 0, y: 0, w: 216, h: 44 }, { x: 400, y: 0, w: 216, h: 44 }]), null,
    'with no column between the two ends there is no level way to take');
  /* Show all with many folded conversations: they go in a grid beyond the right column, of as many columns as keep the
     cards their own size fitted to a wide view, and none covers a card or a line of another card. */
  const folded = Array.from({ length: 16 }, (_, i) => ({ key: `f${i}`, title: `folded ${String(i).padStart(2, '0')}` }));
  const shown = { center: [{ key: A, title: 'a' }, { key: B, title: 'b' }], ring: [{ key: C, title: 'c' }, { key: D, title: 'd' }], outer: folded, others: { count: 0 },
    edges: [{ kind: 'manage', from: A, to: B, count: 1 }, { kind: 'wait', from: B, to: C, count: 1 }, { kind: 'wait', from: C, to: B, count: 2 }, { kind: 'manage', from: A, to: D, count: 1 },
      { kind: 'wait', from: 'f3', to: 'f9', count: 1 }] };
  const all16 = page.layout(shown, { aspect: 640 / 1490, width: 1490 });
  const cards16 = [...all16.at.entries()];
  const clear16 = cards16.every(([, p], i) => cards16.every(([, q], j) => i === j || Math.abs(p.x - q.x) >= page.W || Math.abs(p.y - q.y) >= page.H));
  const offLines = folded.every((f) => shown.edges.filter((e) => e.from !== f.key && e.to !== f.key && !/^f/.test(e.from))
    .every((e) => !page.crossesBox(all16.at.get(e.from), all16.at.get(e.to), all16.at.get(f.key), 0)));
  const scale16 = Math.min(1490 / all16.bounds.w, 640 / all16.bounds.h);
  eq([clear16, offLines, scale16 >= 1], [true, true, true], `sixteen folded ones shown: no two cards overlap, none lies on a line between others, and fitted to 1490 by 640 the drawing keeps its size (${scale16.toFixed(2)})`);
  const pair = [all16.at.get('f3'), all16.at.get('f9')];
  eq(Math.hypot(pair[0].x - pair[1].x, pair[0].y - pair[1].y) < 3 * (page.W + 22), true, 'two folded ones joined by a line are placed near each other');

  /* A line's count stays off every card: one at its own place on a card moves along the line to a free place. */
  const near = { x: 0, y: 0, w: 216, h: 44 }, far = { x: 0, y: 300, w: 216, h: 44 }, onIt = { x: 0, y: 225, w: 216, h: 44 };
  const down = GC.path(near, far, 0, 0, 0.75);
  const countAt = GC.countSpot(down, 20, [near, far, onIt]);
  const offAll = [near, far, onIt].every((r) => Math.abs(countAt.x - r.x) >= r.w / 2 + 10 || Math.abs(countAt.y - r.y) >= r.h / 2 + 7);
  eq([GC.hits({ p0: down.mid, c1: down.mid, c2: down.mid, p3: down.mid }, [onIt], 0) > 0, offAll], [true, true],
    'a count whose place on its line lies on a card is moved along the line to where it lies on none');
  const left = { x: 0, y: 0, w: 216, h: 44 }, right = { x: 232, y: 0, w: 216, h: 44 };
  const short = GC.path(left, right, 0, 0, 0.5);
  const besideAt = GC.countSpot(short, 20, [left, right]);
  eq([left, right].every((r) => Math.abs(besideAt.x - r.x) >= r.w / 2 + 10 || Math.abs(besideAt.y - r.y) >= r.h / 2 + 7), true,
    'between two cards too close for a count on the line, it goes to a free place near the line\'s middle');

  /* A supervisor's line takes a way that crosses no wait line when there is one. */
  const boss = { x: 0, y: -100, w: 216, h: 44 }, led = { x: 0, y: 220, w: 216, h: 44 };
  const waitLine = GC.path({ x: -40, y: 40, w: 20, h: 20 }, { x: 420, y: 40, w: 216, h: 44 }, 0, 0, 0.5).c;
  const plain = GC.path(boss, led, 0, 0, 0.5, [boss, led], null);
  const round = GC.path(boss, led, 0, 0, 0.5, [boss, led], null, [waitLine]);
  eq([GC.crossings(plain.c, [waitLine]), GC.crossings(round.c, [waitLine])], [1, 0],
    'a supervisor\'s line that would cross a wait line on one side goes the other way and crosses none');

  /* Dragging cards: kept places, free spots, alignment, the grid. */
  const sep = (m) => { const l = [...m]; return l.every(([ka, p], i) => l.every(([kb, q], j) => i === j || !page.clashes(ka, p, new Map([[kb, q]])))); };
  const autoAt = new Map([['a', { x: 0, y: 0 }], ['b', { x: 300, y: 0 }], ['c', { x: 0, y: 120 }]]);
  const pinnedAt = new Map([['c', { x: 296, y: 8 }]]);
  const kept = new Map([['a', { x: 40, y: -16 }]]);
  const settled = page.settle(['a', 'b', 'c', 'd'], new Map([...autoAt, ['d', { x: 296, y: 8 }]]), kept, pinnedAt);
  eq([settled.get('c'), settled.get('a')], [{ x: 296, y: 8 }, { x: 40, y: -16 }], 'a dragged card stays where it was dropped, a card already drawn stays where it is');
  eq([sep(settled), settled.get('b').x % page.GRID === 0 && settled.get('b').y % page.GRID === 0], [true, true],
    'a card new to the graph goes to a free spot on the grid, off the dragged card that sits on its automatic place');
  const drawn40 = page.settle([...lay40.at.keys()], lay40.at, new Map(), new Map());
  eq([...lay40.at].every(([k, q]) => drawn40.get(k).x === q.x && drawn40.get(k).y === q.y), true,
    'drawn for the first time, the forty keep their places in the columns, closer to one another than a card dropped by hand keeps');
  const crowd = new Map(Array.from({ length: 24 }, (_, i) => [`k${i}`, { x: (i % 6) * 232, y: Math.floor(i / 6) * 64 }]));
  const spot = page.freeSpot('z', { x: 232, y: 64 }, crowd);
  eq([page.clashes('z', spot, crowd), Math.hypot(spot.x - 232, spot.y - 64) < 400], [false, true], 'dropped onto a card in a crowd, a card moves to the nearest free spot');
  const lined = page.align('m', { x: 4, y: 203 }, new Map([['m', { x: 0, y: 0 }], ['o', { x: 0, y: 0 }]]), 6);
  eq([lined.x, lined.y, lined.guides.length], [0, 203 - (203 % page.GRID) + (203 % page.GRID >= page.GRID / 2 ? page.GRID : 0), 1],
    'a card dragged within a few pixels of another\'s centre line snaps onto it and shows one guide; the other way it snaps to the grid');
  const edge = page.align('m', { x: 222, y: 2 }, new Map([['o', { x: 0, y: 0 }]]), 6);
  eq([edge.x, edge.y, edge.guides.length], [216, 0, 2], 'its left edge onto another\'s right edge and its top onto the other\'s top: two guides');
  eq([page.snap(11), page.snap(12), page.snap(-5)], [8, 16, -8], 'the grid is eight pixels');
  const bnd = page.boundsOf(new Map([['a', { x: 0, y: 0 }], ['b', { x: 1000, y: 600 }]]));
  eq([bnd.x <= -page.W / 2, bnd.x + bnd.w >= 1000 + page.W / 2, bnd.y + bnd.h >= 600 + page.H / 2], [true, true, true], 'Fit takes in every card, a dragged one far out too');

  /* The tab keeps the dropped places for the workspace, forgets them on Reset, and drops those of conversations gone. */
  const { createDepGraphView, readPositions, POSITIONS } = require(path.join(root, 'src', 'dep-graph-view.js'));
  eq(readPositions({ get: () => ({ good: { x: 8, y: -16 }, bad: { x: 'a', y: 1 }, far: { x: 1e9, y: 0 }, '': { x: 1, y: 1 }, nul: null }) }),
    { good: { x: 8, y: -16, at: 0 } }, 'kept places read back are only finite numbers in range');
  const store = new Map();
  const memento = { get: (k) => store.get(k), update: (k, val) => { if (val === undefined) store.delete(k); else store.set(k, JSON.parse(JSON.stringify(val))); return Promise.resolve(); } };
  const KA = '5a5a5a5a-0001-4000-8000-0000000000a1', KB = '5a5a5a5a-0001-4000-8000-0000000000b2';
  const fakeGraph = (nodes) => {
    const ls = new Set();
    const g = { nodes: new Map(nodes.map((k) => [k, { key: k }])), edges: [], at: 1 };
    return { graph: () => g, view: () => ({ center: [], ring: [], outer: [], others: { count: 0 }, edges: [] }), onDidChange: (f) => { ls.add(f); return { dispose: () => ls.delete(f) }; },
      fire: () => { for (const f of ls) f(); }, set: (list) => { g.nodes = new Map(list.map((k) => [k, { key: k }])); }, wantMap() {} };
  };
  const mkPanel = () => {
    const sentMsgs = [];
    let onMsg = null, onDispose = null;
    const panel = { visible: true, viewColumn: 1, reveal() {}, dispose() { if (onDispose) onDispose(); },
      onDidChangeViewState() {}, onDidDispose(f) { onDispose = f; },
      webview: { cspSource: 'x', asWebviewUri: (u) => u, postMessage: (m) => { sentMsgs.push(m); return Promise.resolve(true); }, onDidReceiveMessage(f) { onMsg = f; } } };
    return { panel, sentMsgs, send: (m) => onMsg(m) };
  };
  let made = null;
  const fakeVscode = { env: { language: 'en' }, ViewColumn: { Active: 1 }, ThemeIcon: function ThemeIcon() {},
    Uri: { joinPath: (...p) => ({ toString: () => p.map(String).join('/'), path: p.map(String).join('/') }) },
    window: { createWebviewPanel: () => { made = mkPanel(); return made.panel; } } };
  let rowsNow = [{ sourceId: 'claude-code', sessionId: KB }];
  const fg = fakeGraph([KA]);
  const tab = createDepGraphView({ vscode: fakeVscode, extensionUri: 'ext', graph: fg, say() {}, open() {}, memento, rows: () => rowsNow });
  tab.show();
  made.send({ type: 'ready' });
  made.send({ type: 'pin', key: KA, x: 120.4, y: -40 });
  made.send({ type: 'pin', key: KB, x: 'no', y: 0 });
  made.send({ type: 'pin', key: KB, x: 300, y: 64 });
  eq(Object.keys(store.get(POSITIONS) || {}).sort(), [KA, KB].sort(), 'a dropped card\'s place is kept for the workspace; a place that is not two numbers is not');
  made.panel.dispose();
  tab.show();
  made.send({ type: 'ready' });
  const last = made.sentMsgs.filter((m) => m.type === 'graph').pop();
  eq(last && last.pinned, { [KA]: { x: 120, y: -40 }, [KB]: { x: 300, y: 64 } }, 'closed and opened again, the tab hands the page the kept places');
  rowsNow = [];
  fg.fire();
  eq(Object.keys(store.get(POSITIONS) || {}), [KA], 'the place of a conversation gone from the graph and the session list is dropped');
  const tab2 = createDepGraphView({ vscode: fakeVscode, extensionUri: 'ext', graph: fakeGraph([KA]), say() {}, open() {}, memento, rows: () => [] });
  tab2.show();
  made.send({ type: 'ready' });
  eq((made.sentMsgs.filter((m) => m.type === 'graph').pop() || {}).pinned, { [KA]: { x: 120, y: -40 } }, 'a tab made anew, as after a window reload, reads the same places back');
  made.send({ type: 'resetPositions' });
  eq([store.has(POSITIONS), (made.sentMsgs.filter((m) => m.type === 'graph').pop() || {}).pinned], [false, {}], 'Reset layout forgets every kept place and tells the page');

  /* Asked for a conversation (the agent map view's Dependencies), the tab tells its page once which card to select, by
     the graph's key, from an engine id or a source id, once the page is there to hear it; one folded into "N more" is
     drawn with Show all; what is not a conversation, such as the file an editor title bar's button hands its command,
     or one the graph does not draw, opens the tab on nothing in particular. */
  const KC = 'codex:5a5a5a5a-0001-4000-8000-0000000000c3';
  const fg3 = Object.assign(fakeGraph([KA, KC]), {
    view: (o) => ({ center: [{ key: KA }], ring: [], outer: o && o.all ? [{ key: KC }] : [], others: { count: o && o.all ? 0 : 1, waitsUser: 0 }, more: 0, edges: [] }) });
  const tab3 = createDepGraphView({ vscode: fakeVscode, extensionUri: 'ext', graph: fg3, say() {}, open() {}, memento, rows: () => [] });
  const lastGraph = () => made.sentMsgs.filter((m) => m.type === 'graph').pop() || {};
  tab3.show({ sourceId: 'claude', sessionId: KA.toUpperCase() });
  fg3.fire();
  eq(made.sentMsgs.filter((m) => m.type === 'graph').some((m) => 'focus' in m), false, 'a model sent before the page is ready carries no card to select');
  made.send({ type: 'ready' });
  eq(lastGraph().focus, KA, 'once the page is ready, it is told to select the conversation\'s card, keyed as the graph keys it');
  made.send({ type: 'options', all: false, manage: true });
  eq('focus' in lastGraph(), false, 'and told once only');
  tab3.show({ sourceId: 'codex', sessionId: KC.slice('codex:'.length) });
  eq([lastGraph().focus, lastGraph().opts.all, (lastGraph().model.outer || []).map((n) => n.key)], [KC, true, [KC]],
    'a conversation folded into "N more" is drawn with Show all, its card selected; the tab open already');
  tab3.show({ scheme: 'file', path: '/w/notes.md', fsPath: '/w/notes.md' });
  eq('focus' in lastGraph(), false, 'the file an editor title bar\'s button hands the command is no conversation');
  tab3.show({ sourceId: 'codex', sessionId: 'not-in-the-graph' });
  eq('focus' in lastGraph(), false, 'nor is one the graph does not draw');
  tab3.show();
  eq('focus' in lastGraph(), false, 'and without a conversation the tab opens as before');
  eq(page.centred({ k: 0.8, x: 5, y: 7 }, { x: 100, y: -50 }, 600, 400), { k: 0.8, x: 220, y: 240 },
    'the card asked for goes to the middle of the view, at the zoom the view has');
  tab3.dispose();
  tab.dispose(); tab2.dispose();
};
