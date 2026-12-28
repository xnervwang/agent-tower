// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Global Conversations tab (src/global-conversations-view.js) shows: every conversation on this machine that a
 * VS Code window shows or Agent Tower's background process runs, each with its state and what it is doing now, for the
 * tab's two views, by project and by supervisor. Plain values in, plain values out; no editor API here.
 *
 * Where each comes from:
 *   - `items`, what the live windows report to each other (src/attention.js all()): the conversations whose program runs,
 *     with their activity, an unread reply, what a wait is for, the working folder, and `shownBy`, the windows that show
 *     each, by their file's name. One no window shows runs in the background.
 *   - `rows`, this window's session list: the conversations it shows whose program does not run, and their folders.
 *   - `elsewhere`, the other windows' entries (src/session-windows.js elsewhere()): the conversations they show whose
 *     program does not run.
 *   - `graph`, the dependency graph (src/dep-graph.js build): the status each plan's brief says it is doing and when
 *     that was written, its rows under way and their questions, and the supervisors' lead edges.
 *
 * A conversation's state is one of STATES, the Conversations view's (src/conversations-text.js `state`) and `stopped`
 * for one whose program does not run. What it is doing now is, in order: the call it waits to have approved; the
 * question it waits to have answered, or what else it waits for; the status its brief says, marked stale when it ran
 * again more than brief.js STALE_MS after writing it; its plan's rows doing, when it wrote no status; or nothing.
 */
const path = require('path');
const keys = require('./supervisors/keys');
const { withoutMarks } = require('./title-marks');
const { STALE_MS } = require('./brief');

const STATES = ['prompt', 'needs', 'working', 'unread', 'idle', 'stopped'];
/* What most needs the user comes first, as in the Conversations view (src/conversations.js RANK). */
const RANK = Object.fromEntries(STATES.map((s, i) => [s, i]));
const MAX_TITLE = 120;
const MAX_TEXT = 200;
/* How many of its plan's rows doing a conversation with no status written shows. */
const MAX_ROWS = 2;
const WAIT_KINDS = ['question', 'plan', 'choice', 'heldMessage', 'permission'];

const clean = (s, max = MAX_TEXT) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, max);
const titleOf = (s) => clean(withoutMarks(String(s || '')), MAX_TITLE);
/* A working folder as a group's id: its path without a trailing separator. */
const folderId = (cwd) => String(cwd || '').replace(/[\\/]+$/, '');

/* The state of a conversation whose program runs, from what the windows report of it. */
function stateOfItem(it) {
  const w = it.waitingFor;
  if (it.activity === 'waiting') return w && w.kind === 'permission' ? 'prompt' : 'needs';
  if (it.activity === 'working' || it.activity === 'background') return 'working';
  return it.unseen ? 'unread' : 'idle';
}

/* The question of `node`'s plan that waits on the user, asked last; '' when none. */
function questionOf(node) {
  let best = null;
  for (const r of (node && node.rows) || []) {
    if (r.state !== 'waiting' || r.waitingOn !== 'user' || !r.question) continue;
    if (!best || (+r.since || 0) >= (+best.since || 0)) best = r;
  }
  return best ? best.question : '';
}

/*
 * What a conversation is doing now: { kind, ... } with kind
 *   'approve' { tool, input }   the call it waits to have approved
 *   'ask'     { text }          the question it waits to have answered
 *   'wait'    { reason }        what else it waits for: one of WAIT_KINDS, or '' for the user alone
 *   'status'  { text, writtenAt, stale }
 *   'rows'    { rows: [{ number, title }] }  its plan's rows doing, when it wrote no status
 *   'none'
 */
function nowOf(state, it, node, lastAt) {
  const w = it && it.waitingFor;
  if (state === 'prompt') return w && w.tool ? { kind: 'approve', tool: clean(w.tool, 80), input: clean(w.input || '', MAX_TEXT) } : { kind: 'wait', reason: 'permission' };
  if (state === 'needs') {
    const text = (w && w.kind === 'planQuestion' && w.text) ? clean(w.text) : questionOf(node);
    if (text) return { kind: 'ask', text };
    return { kind: 'wait', reason: w && WAIT_KINDS.includes(w.kind) ? w.kind : '' };
  }
  const b = node && node.brief;
  if (b && b.doing) return { kind: 'status', text: clean(b.doing), writtenAt: +b.statusAt || 0, stale: !!b.statusAt && !!lastAt && lastAt - b.statusAt > STALE_MS };
  const doing = ((node && node.rows) || []).filter((r) => r.state === 'doing').slice(0, MAX_ROWS).map((r) => ({ number: r.number, title: clean(r.title, MAX_TITLE) }));
  if (doing.length) return { kind: 'rows', rows: doing };
  return { kind: 'none' };
}

/* The window named `name`, or one of its single folder. */
const projectOfWindow = (name) => ({ id: name ? `window:${name}` : '', name: name || '', path: '' });

/*
 * The model. `items` and `windows` (file name -> project) and `ownWindow` come from src/attention.js; `rows` is this
 * window's session list (src/session-list.js rows()); `elsewhere` the other windows' entries, key (JSON of [sourceId,
 * sessionId]) -> [{ pid, name }]; `graph` the dependency graph; `here` { name, folders } this window's name and folders;
 * `at` the time. Returns
 *   { at, windows, conversations, needs, convs: [conv], projects: [{ id, name, path, here, keys }],
 *     supervisors: [{ key, keys }], noLead: [key] }
 * where a conv is { key, sourceId, sessionId, title, state, running, supervisor, leads, ledBy, where, background,
 * project, now }: `where` [{ kind: 'here' | 'window', name }] the windows that show it, `background` true for one only
 * Agent Tower's background process runs, `project` { id, name }, `ledBy` the supervisor that leads it { key, sourceId,
 * sessionId, title } or null, `leads` how many conversations it leads as a supervisor.
 */
function build({ items = [], windows = new Map(), ownWindow = '', rows = [], elsewhere = new Map(), graph = null, here = {}, at = Date.now() } = {}) {
  const nodes = (graph && graph.nodes instanceof Map) ? graph.nodes : new Map();
  const edges = (graph && Array.isArray(graph.edges)) ? graph.edges : [];
  const hereName = clean(here.name || '', 120);
  const hereFolders = (Array.isArray(here.folders) ? here.folders : []).map(folderId).filter(Boolean);
  const rowOf = new Map();
  for (const r of rows || []) { const k = r && keys.keyOf(r.sourceId, r.sessionId); if (k) rowOf.set(k, r); }
  const convs = new Map();
  const add = (k, c) => { if (k && !convs.has(k)) convs.set(k, c); };

  for (const it of items || []) {
    const k = it && keys.keyOf(it.sourceId, it.sessionId);
    if (!k || !it.activity) continue;
    const shown = [...(it.shownBy || [])];
    const where = shown.map((n) => (n === ownWindow ? { kind: 'here', name: hereName } : { kind: 'window', name: clean(windows.get(n) || '', 120) }));
    /* A stopped one with no window showing it is not open anywhere, unless its reply waits to be read. */
    if (!where.length && it.activity === 'stopped' && !it.unseen) continue;
    const r = rowOf.get(k);
    add(k, { it, sourceId: it.sourceId, sessionId: it.sessionId, title: (r && r.title) || it.title, cwd: it.cwd || (r && r.cwd) || '', state: stateOfItem(it), running: true,
      where, lastAt: Math.max(+it.lastActiveAt || 0, +it.lastReplyAt || 0), steward: it.steward === true });
  }
  for (const [k, r] of rowOf) {
    if (convs.has(k) || !r.here) continue;
    add(k, { it: null, sourceId: r.sourceId, sessionId: r.sessionId, title: r.title, cwd: r.cwd || '', state: 'stopped', running: false,
      where: [{ kind: 'here', name: hereName }], lastAt: +r.lastActiveAt || +r.lastReplyAt || 0, steward: false });
  }
  for (const [pair, wins] of elsewhere || []) {
    let ids;
    try { ids = JSON.parse(pair); } catch (_) { continue; }
    const k = keys.keyOf(ids[0], ids[1]);
    if (!k || convs.has(k)) continue;
    const r = rowOf.get(k);
    add(k, { it: null, sourceId: ids[0], sessionId: ids[1], title: (r && r.title) || '', cwd: (r && r.cwd) || '', state: 'stopped', running: false,
      where: (wins || []).map((w) => ({ kind: 'window', name: clean(w.name || '', 120) })), lastAt: 0, steward: false });
  }

  /* The supervisor that leads each conversation: the table's lead, or the one supervisor that manages it. */
  const leadOf = new Map(), managedBy = new Map(), leads = new Map();
  for (const e of edges) {
    if (e.kind !== 'manage') continue;
    if (!managedBy.has(e.to)) managedBy.set(e.to, []);
    managedBy.get(e.to).push(e.from);
    if (e.lead) { leadOf.set(e.to, e.from); leads.set(e.from, (leads.get(e.from) || 0) + 1); }
  }
  for (const [k, list] of managedBy) if (!leadOf.has(k) && list.length === 1) leadOf.set(k, list[0]);
  const nodeTitle = (k) => { const n = nodes.get(k); return n && n.title ? titleOf(n.title) : ''; };

  const out = [];
  for (const [k, c] of convs) {
    const node = nodes.get(k) || null;
    const ids = keys.parse(k) || { sourceId: c.sourceId, sessionId: c.sessionId };
    const title = titleOf(c.title) || nodeTitle(k) || ids.sessionId;
    let project;
    if (c.cwd) { const id = folderId(c.cwd); project = { id, name: path.basename(id) || id, path: id }; }
    else {
      const w = c.where[0];
      project = w && w.kind === 'here' && hereFolders.length === 1 ? { id: hereFolders[0], name: path.basename(hereFolders[0]), path: hereFolders[0] }
        : projectOfWindow(w ? (w.kind === 'here' ? hereName : w.name) : '');
    }
    const lead = leadOf.get(k);
    const supervisor = c.steward || !!(node && node.supervisor) || leads.has(k);
    out.push({ key: k, sourceId: ids.sourceId, sessionId: ids.sessionId, title, state: c.state, running: c.running, supervisor, leads: leads.get(k) || 0,
      ledBy: lead ? Object.assign(keys.parse(lead) || { sourceId: '', sessionId: lead }, { key: lead, title: nodeTitle(lead) || (convs.get(lead) ? titleOf(convs.get(lead).title) : '') }) : null,
      where: c.where.filter((w) => w.kind === 'here' || w.name).sort((a, b) => (a.kind === 'here' ? -1 : b.kind === 'here' ? 1 : a.name.localeCompare(b.name))),
      background: c.running && !c.where.length, project, now: nowOf(c.state, c.it, node, Math.max(c.lastAt, node ? +node.lastAt || 0 : 0)) });
  }
  const order = (a, b) => RANK[a.state] - RANK[b.state] || a.title.localeCompare(b.title) || (a.key < b.key ? -1 : 1);
  out.sort(order);
  const byKey = new Map(out.map((c) => [c.key, c]));

  /* By project: this window's folders first, then by name; one with no folder known last. */
  const projects = new Map();
  for (const c of out) {
    const id = c.project.id;
    if (!projects.has(id)) projects.set(id, { id, name: c.project.name, path: c.project.path, here: hereFolders.includes(id), keys: [] });
    projects.get(id).keys.push(c.key);
  }
  const projectList = [...projects.values()].sort((a, b) => Number(b.here) - Number(a.here) || Number(!a.id) - Number(!b.id) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  /* By supervisor: a group for each supervisor listed or leading one listed, its own row first; the rest last. A
     supervisor that is not open anywhere heads its group all the same, as not running. */
  const supKeys = new Set(out.filter((c) => c.supervisor).map((c) => c.key));
  for (const c of out) if (c.ledBy) supKeys.add(c.ledBy.key);
  const supervisors = [...supKeys].map((s) => {
    if (!byKey.has(s)) {
      const ids = keys.parse(s) || { sourceId: '', sessionId: s };
      const ghost = { key: s, sourceId: ids.sourceId, sessionId: ids.sessionId, title: nodeTitle(s) || ids.sessionId, state: 'stopped', running: false, supervisor: true,
        leads: leads.get(s) || 0, ledBy: null, where: [], background: false, project: projectOfWindow(''), now: nowOf('stopped', null, nodes.get(s) || null, 0), absent: true };
      byKey.set(s, ghost);
      out.push(ghost);
    }
    return { key: s, keys: out.filter((c) => !c.absent && c.ledBy && c.ledBy.key === s && c.key !== s).sort(order).map((c) => c.key) };
  }).sort((a, b) => byKey.get(a.key).title.localeCompare(byKey.get(b.key).title) || (a.key < b.key ? -1 : 1));
  const noLead = out.filter((c) => !c.absent && !c.supervisor && !c.ledBy).map((c) => c.key);
  const listed = out.filter((c) => !c.absent);
  return { at, windows: windows.size || (hereName ? 1 : 0), conversations: listed.length, needs: listed.filter((c) => c.state === 'prompt' || c.state === 'needs').length,
    convs: out, projects: projectList, supervisors, noLead };
}

module.exports = { build, stateOfItem, nowOf, questionOf, STATES, RANK, MAX_ROWS };
