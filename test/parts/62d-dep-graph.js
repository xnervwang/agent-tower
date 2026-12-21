// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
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
    [A, { title: 'A', where: { kind: 'here', label: 'this window' }, plan: plan(A, [wait2(B, 'B'), wait2(B, 'B'), { title: 'ask', state: 'waiting', waitingOn: 'user', question: 'Go?' },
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
  eq(v.edges.some((e) => e.to === 'others' || e.from === 'others'), true, 'and an edge into the folded ones goes to that box');
  const all = graphs.viewOf(g, new Set([A]), { all: true });
  eq([all.others.count, all.outer.map((n) => n.key)], [0, [D]], 'Show all draws the folded ones too');
  eq(graphs.viewOf(g, new Set([A]), { manage: false }).ring.map((n) => n.key), [B], 'without supervisors\' edges a supervisor is not a neighbour');

  const links = graphs.linksOf(g, A, { relays: [{ from: C, to: A, at: 5 }, { from: C, to: A, at: 9 }], talks: [{ a: B, b: A, count: 3 }] });
  eq([links.supervisors.map((s) => [s.key, s.lead]), links.rows.length, links.rows[0].awaits.mutual, links.waitedBy.map((w) => w.key), links.relays.map((r) => [r.key, r.direction, r.count, r.at]),
    links.talks.map((t) => [t.key, t.count])], [[[C, true]], 5, true, [B], [[C, 'in', 2, 9]], [[B, 3]]],
  'the agent map view gets the supervisors, the rows under way with what they wait on, those waiting on it, relays and messages');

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
  const lay = page.layout(Object.assign({}, v, { edges: v.edges }));
  const boxes = [...lay.at.values()];
  const apart = boxes.every((p, i) => boxes.every((q, j) => i === j || Math.abs(p.x - q.x) >= page.W || Math.abs(p.y - q.y) >= page.H));
  eq([lay.at.get(A), apart, lay.at.has('others')], [{ x: 0, y: 0 }, true, true], 'the tab puts the window\'s conversation at the centre, no two boxes overlap, and the folded box is drawn');
  const many = { center: [{ key: A }], ring: Array.from({ length: 30 }, (_, i) => ({ key: `k${i}`, title: `t${i}` })), outer: [], others: { count: 0 }, edges: [] };
  const lay2 = page.layout(many);
  const pts = [...lay2.at.values()];
  eq(pts.every((p, i) => pts.every((q, j) => i === j || Math.abs(p.x - q.x) >= page.W || Math.abs(p.y - q.y) >= page.H)), true, 'thirty neighbours do not overlap either');
  eq(page.sideOf(B, new Set([A]), [{ kind: 'wait', from: A, to: B, count: 1 }]), 1, 'what the centre waits on goes to its right');
  eq(page.sideOf(C, new Set([A]), [{ kind: 'manage', from: C, to: A, count: 1 }]), 0, 'its supervisor above it');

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
  const wide = page.layout(Object.assign({}, v), { aspect: 0.4 }), tall = page.layout(Object.assign({}, v), { aspect: 1 });
  eq(tall.bounds.h / tall.bounds.w > wide.bounds.h / wide.bounds.w, true, 'a taller view gets a taller ring');
};
