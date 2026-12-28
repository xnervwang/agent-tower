// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Who waits on whom across conversations, from their work plans and the supervisors' table: the model behind the
 * dependency graph tab (src/dep-graph-view.js), the agent map view of a chat page (core.depGraph.of) and the small
 * counts on the session list's rows. Plain values in, plain values out; src/dep-graph-host.js reads the files.
 *
 * Only rows that are under way count: `doing` and `waiting`. A row being discussed, parked or still to do says
 * nothing about who is held up now, and rows archived beside the plan were closed long ago.
 *
 *   - a waiting row on `user` is a wait on the person, counted on the conversation's node (`waitsUser`) rather than
 *     drawn as an edge to a node of its own;
 *   - a waiting row on `session` naming another conversation (`awaits`) is an edge from this conversation to that
 *     one, labelled with how many rows wait; two conversations that each wait on the other are `mutual`;
 *   - a waiting row on `session` naming none is counted as `waitsUnknown`, drawn "?: n";
 *   - a supervisor and each conversation it manages are an edge of kind 'manage', `lead` when the supervisor is its
 *     lead.
 *
 * A conversation is named by its supervisors' key (src/supervisors/keys.js): a Claude Code session id, or
 * `<source id>:<session id>`.
 */
const keys = require('./supervisors/keys');

const WAIT = 'wait';
const MANAGE = 'manage';
const MAX_TITLE = 120;
const MAX_LINE = 200;
/* How many rows an edge keeps for its hover. */
const MAX_EDGE_ROWS = 8;
/* How many neighbours the graph tab draws around the centre before it folds the rest into "N more". */
const MAX_RING = 40;
/* How many of the titles folded into "N more" its hover lists. */
const MAX_FOLDED_TITLES = 20;

const clean = (s, max = MAX_TITLE) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, max);

/* Every row of `nodes` that is neither archived nor under an archived row, with its number, in file order. */
function walk(nodes, prefix = '', out = []) {
  (nodes || []).forEach((n, i) => {
    const number = (prefix ? prefix + '.' : '') + (i + 1);
    if (!n || n.archived) return;
    out.push({ n, number });
    walk(n.children, number, out);
  });
  return out;
}

/* The key of what a session `awaits` names, or ''. */
const awaitedKey = (a) => (a && a.kind === 'session' ? keys.keyOf(a.sourceId, a.sessionId) : '');

/*
 * The rows of one plan that count, and what they add up to: { rows, doing, waitsUser, waitsUnknown, waitsOn }, where
 * `rows` are { number, title, state, waitingOn, question, note, since, awaits } and `waitsOn` maps another conversation's key
 * to { title, rows: [{ number, title }] }.
 */
function planPart(plan, selfKey) {
  const out = { rows: [], doing: 0, waitsUser: 0, waitsUnknown: 0, waitsOn: new Map() };
  if (!plan || plan.error) return out;
  for (const { n, number } of walk(plan.nodes)) {
    if (n.state !== 'doing' && n.state !== 'waiting') continue;
    out.rows.push({ number, title: clean(n.title), state: n.state, waitingOn: n.waitingOn || '', question: n.question ? clean(n.question, 200) : '',
      note: n.note ? clean(n.note, 200) : '', since: n.since || 0, awaits: n.awaits || null });
    if (n.state === 'doing') { out.doing++; continue; }
    if (n.waitingOn === 'user') { out.waitsUser++; continue; }
    if (n.waitingOn !== 'session') continue;
    const k = awaitedKey(n.awaits);
    if (!k || k === selfKey) { out.waitsUnknown++; continue; }
    if (!out.waitsOn.has(k)) out.waitsOn.set(k, { title: clean(n.awaits.title), rows: [] });
    out.waitsOn.get(k).rows.push({ number, title: clean(n.title) });
  }
  return out;
}

/* The first line of a reply worth showing: its first line with words in it, without markdown's heading and list marks. */
function firstLine(text) {
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:#{1,6}\s+|[-*+]\s+|>\s*|\d+[.)]\s+)/, '').replace(/[`*_]{1,3}/g, '').trim();
    if (line) return clean(line, MAX_LINE);
  }
  return '';
}

/*
 * The graph. `convs` is a Map of key -> { sourceId, sessionId, title, where, plan, reply, subagents }:
 *   - `title` the best title known for it ('' when none),
 *   - `where` { kind: 'here' | 'window' | 'background' | 'none', label },
 *   - `dot` its status as the session list draws it: 'needs', 'working', 'background', 'idle', or '' when not known,
 *   - `plan` as src/workplan.js readPlanAt gives it, or null; or instead `part`, what planPart() gave of it, and
 *     `planTitle`, its title,
 *   - `reply` { text, at } of its latest reply, or null,
 *   - `subagents` how many sub-agents run in it, or null when not known,
 *   - `brief` { doing, statusAt }, the status its plan's brief says it is doing and when that was written, or null.
 * `stewards` is the supervisors' table (src/supervisors/table.js read), `leads` its "leads" (key -> { lead, ... }).
 * `titles` is a Map of key -> a title for a conversation `convs` has none for (one an `awaits` or the supervisors'
 * table gave). `overlaps` is { key: [mark] } of the conversations whose changes overlap now
 * (src/supervisors/overlap-marks.js read()); a mark's other conversation is named by its node's title where it has one.
 * Returns { nodes: Map key -> node, edges: [edge] }; a node is
 *   { key, sourceId, sessionId, title, where, doing, waitsUser, waitsUnknown, waitsOthers, waitedBy, rows, last,
 *     subagents, supervisor, managed, overlaps, brief },
 * an edge { from, to, kind, count, mutual, lead, rows }.
 */
function build({ convs = new Map(), stewards = {}, leads = {}, titles = new Map(), overlaps = {} } = {}) {
  const nodes = new Map();
  const nodeOf = (key) => {
    if (nodes.has(key)) return nodes.get(key);
    const c = convs.get(key) || {};
    const ids = keys.parse(key) || { sourceId: c.sourceId || '', sessionId: c.sessionId || key };
    const n = { key, sourceId: ids.sourceId, sessionId: ids.sessionId, title: clean(c.title) || clean(titles.get(key)) || '',
      where: c.where || { kind: 'none', label: '' }, dot: c.dot || '', doing: 0, waitsUser: 0, waitsUnknown: 0, waitsOthers: 0, waitedBy: 0,
      rows: [], last: c.reply ? firstLine(c.reply.text) : '', lastAt: c.reply ? +c.reply.at || 0 : 0,
      subagents: Number.isInteger(c.subagents) ? c.subagents : null, supervisor: false, managed: false, active: false, overlaps: [],
      brief: c.brief && typeof c.brief === 'object' ? { doing: clean(c.brief.doing, MAX_LINE), statusAt: +c.brief.statusAt || 0 } : null };
    nodes.set(key, n);
    return n;
  };
  const edges = new Map();
  const edgeOf = (from, to, kind) => {
    const id = `${kind}\u0000${from}\u0000${to}`;
    if (!edges.has(id)) edges.set(id, { from, to, kind, count: 0, mutual: false, lead: false, rows: [] });
    return edges.get(id);
  };
  for (const [key, c] of convs) {
    const n = nodeOf(key);
    /* A host that keeps only what planPart() gives of each plan passes it as `part`, with the plan's title as `planTitle`. */
    const p = c.part || planPart(c.plan, key);
    n.rows = p.rows;
    n.doing = p.doing;
    n.waitsUser = p.waitsUser;
    n.waitsUnknown = p.waitsUnknown;
    n.active = p.rows.length > 0;
    const planTitle = c.plan ? c.plan.title : c.planTitle;
    if (!n.title && planTitle) n.title = clean(planTitle);
    for (const [to, w] of p.waitsOn) {
      const t = nodeOf(to);
      if (!t.title && w.title) t.title = w.title;
      const e = edgeOf(key, to, WAIT);
      e.count += w.rows.length;
      e.rows = e.rows.concat(w.rows).slice(0, MAX_EDGE_ROWS);
    }
  }
  for (const [sup, entry] of Object.entries(stewards || {})) {
    const s = nodeOf(sup);
    s.supervisor = true;
    if (!s.title && entry && entry.title) s.title = clean(entry.title);
    for (const m of (entry && entry.manages) || []) {
      const t = nodeOf(m);
      t.managed = true;
      if (!t.title && entry.names && entry.names[m]) t.title = clean(entry.names[m]);
      const e = edgeOf(sup, m, MANAGE);
      e.count = 1;
      /* The table's "leads" entry of a conversation is { lead, term, ... } (src/supervisors/leads.js). */
      const l = leads[m];
      e.lead = (l && typeof l === 'object' ? l.lead : l) === sup;
    }
  }
  const list = [...edges.values()];
  const waits = new Set(list.filter((e) => e.kind === WAIT).map((e) => `${e.from}\u0000${e.to}`));
  for (const e of list) {
    if (e.kind !== WAIT) continue;
    e.mutual = waits.has(`${e.to}\u0000${e.from}`);
    nodes.get(e.from).waitsOthers += e.count;
    nodes.get(e.to).waitedBy += e.count;
  }
  for (const n of nodes.values()) {
    const marks = overlaps && Array.isArray(overlaps[n.key]) ? overlaps[n.key] : [];
    n.overlaps = marks.map((m) => ({ key: m.key, title: (nodes.get(m.key) && nodes.get(m.key).title) || clean(m.title), kind: m.kind, files: m.files.slice(),
      n: m.n, both: m.both, root: m.root, branch: m.branch }));
  }
  return { nodes, edges: list };
}

/* A node as the pages draw it. */
const shown = (n) => ({ key: n.key, sourceId: n.sourceId, sessionId: n.sessionId, title: n.title, where: n.where, dot: n.dot || '', doing: n.doing,
  waitsUser: n.waitsUser, waitsUnknown: n.waitsUnknown, waitsOthers: n.waitsOthers, waitedBy: n.waitedBy, last: n.last, lastAt: n.lastAt,
  subagents: n.subagents, supervisor: n.supervisor, overlaps: (n.overlaps || []).map((m) => Object.assign({}, m, { files: m.files.slice() })), rows: n.rows.map((r) => ({ number: r.number, title: r.title, state: r.state, waitingOn: r.waitingOn,
    question: r.question, awaits: r.awaits && r.awaits.kind === 'session' ? { kind: 'session', key: awaitedKey(r.awaits), title: r.awaits.title }
      : r.awaits && r.awaits.kind === 'row' ? { kind: 'row', row: r.awaits.row } : null })) });

/* Whether a node is worth drawing among the rest: it has rows under way, or anything waits on it or it on anything. */
const lively = (n) => n.active || n.waitsUser > 0 || n.waitedBy > 0 || n.waitsOthers > 0;

/*
 * What the graph tab draws for a window that shows the conversations `here` (a Set of keys): those in the centre, the
 * conversations directly connected to them in a ring around it, the rest folded into one box unless `all`. Returns
 * { center, ring, others: { count, waitsUser, titles }, outer, edges, more } where `edges` join drawn nodes (an edge from
 * or to a folded node goes to the key 'others' with the counts added up), `titles` are the folded conversations' titles
 * in order, at most MAX_FOLDED_TITLES, for the box's hover, `outer` is the folded nodes when `all` is on, and `more` how
 * many neighbours past MAX_RING were folded too.
 */
function viewOf(graph, here, { all = false, manage = true } = {}) {
  const nodes = graph.nodes;
  const center = [...here].filter((k) => nodes.has(k)).map((k) => nodes.get(k));
  const inCenter = new Set(center.map((n) => n.key));
  const edges = graph.edges.filter((e) => manage || e.kind !== MANAGE);
  const near = new Map();
  for (const e of edges) {
    const a = inCenter.has(e.from), b = inCenter.has(e.to);
    if (a === b) continue;
    const other = a ? e.to : e.from;
    near.set(other, (near.get(other) || 0) + (e.kind === WAIT ? 10 * e.count : 1));
  }
  /* Neighbours that wait or are waited on come first, then supervisors and the conversations they manage. */
  const ring = [...near.entries()].sort((x, y) => y[1] - x[1] || String(nodes.get(x[0]).title).localeCompare(String(nodes.get(y[0]).title)))
    .map(([k]) => nodes.get(k));
  const kept = ring.slice(0, MAX_RING);
  const drawn = new Set([...inCenter, ...kept.map((n) => n.key)]);
  const folded = [...nodes.values()].filter((n) => !drawn.has(n.key) && (lively(n) || ring.includes(n)));
  const outer = all ? folded : [];
  for (const n of outer) drawn.add(n.key);
  const out = new Map();
  for (const e of edges) {
    const from = drawn.has(e.from) ? e.from : 'others';
    const to = drawn.has(e.to) ? e.to : 'others';
    if (from === 'others' && to === 'others') continue;
    if (e.kind === MANAGE && from !== e.from && to !== e.to) continue;
    const id = `${e.kind}\u0000${from}\u0000${to}`;
    if (!out.has(id)) out.set(id, { from, to, kind: e.kind, count: 0, mutual: false, lead: false, rows: [] });
    const o = out.get(id);
    o.count += e.count;
    o.mutual = o.mutual || (e.mutual && from === e.from && to === e.to);
    o.lead = o.lead || e.lead;
    o.rows = o.rows.concat(e.rows).slice(0, MAX_EDGE_ROWS);
  }
  return {
    center: center.map(shown), ring: kept.map(shown), outer: outer.map(shown),
    others: { count: all ? 0 : folded.length, waitsUser: all ? 0 : folded.reduce((s, n) => s + n.waitsUser, 0),
      titles: all ? [] : folded.map((n) => n.title || n.sessionId).filter(Boolean).sort((a, b) => a.localeCompare(b)).slice(0, MAX_FOLDED_TITLES) },
    more: Math.max(0, ring.length - kept.length), edges: [...out.values()],
  };
}

/* The small counts on a session list row: rows that wait on the user, on other conversations, and rows of other
   conversations that wait on this one. null when there is nothing to show. */
function countsOf(graph, key) {
  const n = graph && graph.nodes.get(key);
  if (!n) return null;
  const others = n.waitsOthers + n.waitsUnknown;
  if (!n.waitsUser && !others && !n.waitedBy) return null;
  return { user: n.waitsUser, others, waitedBy: n.waitedBy };
}

/*
 * The links of one conversation for its chat page's agent map view (core.depGraph.of): its supervisors, the
 * conversations it manages, its own rows under way with what each waits on, the conversations whose rows wait on it,
 * and the relays and messages between it and others. `relays` is [{ from, to, at }] and `talks` [{ a, b, count }],
 * both keyed as the graph is. null for a conversation the graph does not know. Each other conversation in them is
 * { key, sourceId, sessionId, title, where, dot, last, lastAt, doing, subagents, overlaps }: its state, its latest line
 * and when, its rows doing and its subagents (null where not known), for its hover on the map, and the conversations
 * whose changes overlap its own now, as `overlaps` is for this conversation.
 */
function linksOf(graph, key, { relays = [], talks = [], at = Date.now() } = {}) {
  const n = graph && graph.nodes.get(key);
  if (!n) return null;
  const nodes = graph.nodes;
  /* Another conversation as the agent map view's card and its hover say it: who and where it is, its state, its latest
     line and when, how many rows it has doing and how many subagents run in it. */
  const who = (k) => {
    const o = nodes.get(k);
    const ids = keys.parse(k) || { sourceId: '', sessionId: k };
    return { key: k, sourceId: o ? o.sourceId : ids.sourceId, sessionId: o ? o.sessionId : ids.sessionId, title: (o && o.title) || '', where: (o && o.where) || { kind: 'none', label: '' },
      dot: (o && o.dot) || '', last: (o && o.last) || '', lastAt: (o && o.lastAt) || 0, doing: o ? o.doing : 0, subagents: o && Number.isInteger(o.subagents) ? o.subagents : null,
      overlaps: o && o.overlaps ? o.overlaps.map((m) => Object.assign({}, m, { files: m.files.slice() })) : [] };
  };
  const waitsBack = new Set(graph.edges.filter((e) => e.kind === WAIT && e.to === key).map((e) => e.from));
  const rows = n.rows.map((r) => {
    let awaits = null;
    if (r.awaits && r.awaits.kind === 'session') {
      const k = awaitedKey(r.awaits);
      awaits = k ? Object.assign(who(k), { kind: 'session', mutual: waitsBack.has(k) }) : null;
      if (awaits && !awaits.title) awaits.title = clean(r.awaits.title);
    } else if (r.awaits && r.awaits.kind === 'row') {
      const target = n.rows.find((x) => x.number === r.awaits.row);
      awaits = { kind: 'row', row: r.awaits.row, title: target ? target.title : '', state: target ? target.state : '' };
    }
    return { number: r.number, title: r.title, state: r.state, waitingOn: r.waitingOn, question: r.question, since: r.since, awaits };
  });
  const supervisors = graph.edges.filter((e) => e.kind === MANAGE && e.to === key).map((e) => Object.assign(who(e.from), { lead: e.lead }))
    .sort((a, b) => Number(b.lead) - Number(a.lead));
  const manages = graph.edges.filter((e) => e.kind === MANAGE && e.from === key).map((e) => {
    const o = nodes.get(e.to);
    return Object.assign(who(e.to), { lead: e.lead, waitsUser: o ? o.waitsUser : 0, doing: o ? o.doing : 0 });
  });
  const waitedBy = graph.edges.filter((e) => e.kind === WAIT && e.to === key).map((e) => Object.assign(who(e.from), { rows: e.rows.slice() }));
  const relayMap = new Map();
  for (const r of relays || []) {
    if (r.from !== key && r.to !== key) continue;
    const other = r.from === key ? r.to : r.from;
    const id = `${other}\u0000${r.from === key ? 'out' : 'in'}`;
    if (!relayMap.has(id)) relayMap.set(id, Object.assign(who(other), { direction: r.from === key ? 'out' : 'in', count: 0, at: 0 }));
    const o = relayMap.get(id);
    o.count++;
    o.at = Math.max(o.at, +r.at || 0);
  }
  const talkList = [];
  for (const t of talks || []) {
    if (t.a !== key && t.b !== key) continue;
    talkList.push(Object.assign(who(t.a === key ? t.b : t.a), { count: +t.count || 0 }));
  }
  return { key, title: n.title, at, where: n.where, supervisors, manages, rows, waitedBy, relays: [...relayMap.values()], talks: talkList,
    overlaps: (n.overlaps || []).map((m) => Object.assign({}, m, { files: m.files.slice() })) };
}

module.exports = { build, viewOf, countsOf, linksOf, planPart, firstLine, walk, WAIT, MANAGE, MAX_RING };
