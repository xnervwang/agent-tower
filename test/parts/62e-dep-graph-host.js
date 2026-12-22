// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The dependency graph's edge cases (src/dep-graph.js) and what keeps it current in a window (src/dep-graph-host.js):
 * plans that wait on nothing, on themselves or round a ring; graphs of dozens and hundreds of conversations; long and CJK
 * titles; keys written in another form; a plan half-written; a plan folder that appears later or cannot be watched; a
 * supervisors' table of a later version; the agent map record taken once across two windows; and the counts a session
 * list row draws.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const A = id(1), B = id(2), C = id(3), S = id(9);

module.exports = async ({ eq, tmp, root, wait }) => {
  const graphs = require(path.join(root, 'src', 'dep-graph.js'));
  const { readPlanAt } = require(path.join(root, 'src', 'workplan.js'));
  const { createDepGraph, WRITING_MS } = require(path.join(root, 'src', 'dep-graph-host.js'));
  const until = async (fn, ms = 5000) => { const end = Date.now() + ms; while (!fn() && Date.now() < end) await wait(20); return !!fn(); };
  const scratch = tmp('dep-graph-model');
  const planOf = (key, nodes, extra = {}) => { const f = path.join(scratch, `${key.replace(/:/g, '_')}.json`); fs.writeFileSync(f, JSON.stringify(Object.assign({ nodes }, extra))); return readPlanAt(f, key); };
  const waitOn = (key, title = '') => ({ title: `wait on ${title || key}`, state: 'waiting', waitingOn: 'session', awaits: { session: key, title } });
  const doing = (title) => ({ title, state: 'doing' });
  let made = 0;
  const conv = (title, nodes, extra = {}) => Object.assign({ title, where: { kind: 'none', label: '' }, plan: planOf(`plan-${++made}`, nodes) }, extra);

  /* ── The model ── */
  {
    const g = graphs.build({ convs: new Map([[A, conv('a', [doing('x'), { title: 'later', state: 'todo' }])], [B, conv('b', [doing('y')])]]) });
    eq([g.edges.length, graphs.countsOf(g, A), graphs.countsOf(g, B), g.nodes.get(A).doing], [0, null, null, 1],
      'plans that wait on nothing give no edges and no counts on their rows');
    const one = graphs.build({ convs: new Map([[A, conv('a', [doing('x')], { where: { kind: 'here', label: 'this window' } })]]) });
    const v = graphs.viewOf(one, new Set([A]));
    eq([one.nodes.size, one.edges.length, v.center.length, v.ring.length, v.others.count, v.edges.length], [1, 0, 1, 0, 0, 0],
      'a single conversation is drawn alone in the centre');
    eq(graphs.viewOf(graphs.build(), new Set([A])).center.length, 0, 'an empty graph draws nothing, even for a conversation in the window');
  }
  {
    const g = graphs.build({ convs: new Map([[A, conv('a', [waitOn(B)])], [B, conv('b', [waitOn(C)])], [C, conv('c', [waitOn(A)])]]) });
    const waits = g.edges.filter((e) => e.kind === 'wait');
    eq([waits.length, waits.some((e) => e.mutual), [A, B, C].map((k) => graphs.countsOf(g, k))],
      [3, false, [A, B, C].map(() => ({ user: 0, others: 1, waitedBy: 1 }))],
      'three conversations waiting round a ring: three edges, none mutual (mutual is a pair only), each waits on one and is waited on by one');
    const l = graphs.linksOf(g, A);
    eq([l.rows[0].awaits.key, l.rows[0].awaits.mutual, l.waitedBy.map((w) => w.key)], [B, false, [C]], 'its agent map view names what it waits on and who waits on it');
  }
  {
    const g = graphs.build({ convs: new Map([[A, conv('a', [waitOn(A, 'me')])]]) });
    eq([g.edges.length, g.nodes.get(A).waitsUnknown, g.nodes.get(A).waitsOthers, graphs.countsOf(g, A)], [0, 1, 0, { user: 0, others: 1, waitedBy: 0 }],
      'a row waiting on its own conversation draws no edge and counts as waiting on another conversation not known');
  }
  {
    /* Keys written in other forms. A Claude Code id in capitals is the same conversation; the plans' writer drops a
       'claude-code:' prefix, so a plan that still has one was edited by hand and workplan.js leaves its awaits out, as
       the work plan view does: the row counts as waiting on a conversation not known. OpenCode's two source ids name one
       conversation. */
    const g = graphs.build({ convs: new Map([[A, conv('a', [waitOn(B.toUpperCase()), waitOn(`claude-code:${C}`), waitOn('opencode-plus:ses_x1'), waitOn('opencode:ses_x1')])]]) });
    const to = g.edges.filter((e) => e.from === A).map((e) => [e.to, e.count]);
    const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
    eq([to.length, to.some(([k]) => k === B), g.nodes.get(A).waitsUnknown, to.find(([k]) => k === keys.keyOf('opencode', 'ses_x1'))[1]], [2, true, 1, 2],
      'capitals make the same key, a hand-written claude-code: prefix counts as not known, and both OpenCode ids reach one conversation');
  }
  {
    const long = '依存関係グラフ'.repeat(200);
    const g = graphs.build({ convs: new Map([[A, conv('', [waitOn(B, long), { title: long, state: 'doing' }], { title: long, reply: { text: `\n\n## ${long}\n`, at: 1 } })]]) });
    const a = g.nodes.get(A), b = g.nodes.get(B);
    eq([[...a.title].length <= 120, a.title.startsWith('依存'), [...a.last].length <= 200, a.rows.every((r) => r.title.length <= 120), b.title, a.waitsOthers],
      [true, true, true, true, '', 1], 'very long CJK titles are cut short everywhere; an awaits title past its bound is dropped, the edge kept');
    const short = graphs.build({ convs: new Map([[A, conv('', [waitOn(B, '会话 B 🐱')])]]) });
    eq(short.nodes.get(B).title, '会话 B 🐱', 'a short CJK awaits title names the conversation waited on');
  }
  {
    /* What a host that keeps only planPart() of each plan gives build. */
    const plan = planOf('p', [waitOn(B, 'B'), { title: 'ask', state: 'waiting', waitingOn: 'user', question: 'Go?' }], { title: 'Plan title' });
    const viaPlan = graphs.build({ convs: new Map([[A, { title: '', plan }]]) });
    const viaPart = graphs.build({ convs: new Map([[A, { title: '', part: graphs.planPart(plan, A), planTitle: plan.title }]]) });
    const sum = (g) => JSON.stringify([[...g.nodes.values()].map((n) => [n.key, n.title, n.waitsUser, n.waitsOthers, n.rows]), g.edges]);
    eq(sum(viaPart), sum(viaPlan), 'build gives the same graph from a plan part and its title as from the plan');
  }
  for (const [N, bound] of [[60, 250], [500, 1500]]) {
    /* Each conversation does one row and waits on two others; three are in the window. Bounds are generous, for CI. */
    const convs = new Map();
    for (let i = 0; i < N; i++) {
      const k = id(100 + i);
      const plan = planOf(`big-${N}-${i}`, [doing(`work ${i}`), waitOn(id(100 + ((i * 7 + 1) % N)), `c${(i * 7 + 1) % N}`), waitOn(id(100 + ((i * 13 + 2) % N)))]);
      convs.set(k, { title: `conversation ${i}`, where: { kind: i < 3 ? 'here' : 'none', label: '' }, part: graphs.planPart(plan, k) });
    }
    const t = Date.now();
    const g = graphs.build({ convs });
    const v = graphs.viewOf(g, new Set([id(100), id(101), id(102)]));
    const all = graphs.viewOf(g, new Set([id(100), id(101), id(102)]), { all: true });
    const took = Date.now() - t;
    eq([g.nodes.size, v.center.length, v.ring.length <= graphs.MAX_RING, all.outer.length + all.ring.length + all.center.length === N, took < bound],
      [N, 3, true, true, true], `${N} conversations build and draw within ${bound} ms (took ${took} ms), the ring kept to its bound`);
  }

  /* ── The host ── */
  const registryOf = (list) => ({ list: () => list });
  const src = (sourceId, dir) => ({ id: sourceId, source: { planDir: () => dir } });
  const listOf = (rows = []) => { const fns = new Set(); return { rows: () => rows, onDidChange(fn) { fns.add(fn); return { dispose: () => fns.delete(fn) }; }, fire() { for (const f of [...fns]) f(); }, listeners: fns }; };
  const make = (registry, home, list = listOf(), opts = {}) => createDepGraph({ registry, say() {}, sessionList: list, hostAlive: () => false },
    Object.assign({ home, scanMs: 600000, placesMs: 600000, settleMs: 20 }, opts));
  const write = (dir, key, nodes) => fs.writeFileSync(path.join(dir, `${key}.json`), JSON.stringify({ nodes }));

  {
    /* Half-written: the last good parse stays for WRITING_MS, then the file is taken as it is. */
    const plans = tmp('dg-half');
    const home = tmp('dg-half-home');
    let skew = 0;
    write(plans, A, [{ title: 'ask', state: 'waiting', waitingOn: 'user', question: 'Go?' }]);
    const h = make(registryOf([src('claude-code', plans)]), home, listOf(), { now: () => Date.now() + skew });
    h.refresh();
    const users = () => (h.graph().nodes.get(A) || {}).waitsUser;
    const before = users();
    fs.writeFileSync(path.join(plans, `${A}.json`), '{"nodes": [{"title": "ask", "sta');
    h.refresh();
    const during = users();
    skew = WRITING_MS + 1000;
    h.refresh();
    const after = [users(), h.graph().nodes.has(A)];
    skew = 0;
    write(plans, A, [{ title: 'ask', state: 'waiting', waitingOn: 'user', question: 'Go?' }, { title: 'ask 2', state: 'waiting', waitingOn: 'user', question: 'And?' }]);
    h.refresh();
    eq([before, during, after, users()], [1, 1, [0, true], 2],
      'a plan that stops parsing keeps its last good parse while just written, shows nothing of it once that moment is past, and is read again when good');
    h.dispose();
  }
  {
    /* A plan folder that does not exist at the start, and one that is there from the start but cannot be watched. */
    const base = tmp('dg-later');
    const later = path.join(base, 'plans');
    const home = tmp('dg-later-home');
    const h = make(registryOf([src('claude-code', later)]), home, listOf(), { pollMs: 40 });
    await until(() => h.graph().at);
    fs.mkdirSync(later);
    write(later, A, [doing('started')]);
    eq(await until(() => h.graph().nodes.has(A)), true, 'a plan folder made after the start is found and read');
    write(later, B, [waitOn(A)]);
    eq(await until(() => h.graph().nodes.has(B)), true, 'and a plan written there next comes in through its watch');
    h.dispose();

    const full = tmp('dg-enospc');
    const home2 = tmp('dg-enospc-home');
    let tries = 0;
    const noWatches = () => { tries++; const e = new Error('ENOSPC: System limit for number of file watchers reached'); e.code = 'ENOSPC'; throw e; };
    const h2 = make(registryOf([src('claude-code', full)]), home2, listOf(), { pollMs: 40, watch: noWatches });
    await until(() => h2.graph().at);
    write(full, C, [doing('polled')]);
    eq([await until(() => h2.graph().nodes.has(C)), tries > 1], [true, true], 'with no watches left a plan folder is looked at on a timer, and a watch is tried again');
    h2.dispose();

    /* A watch that fails later is given up, and the folder polled until a new watch holds. */
    const errs = tmp('dg-watch-error');
    const home3 = tmp('dg-watch-error-home');
    const made = [];
    const flaky = (dir, o, fn) => { const w = fs.watch(dir, o, fn); made.push({ dir, w }); return w; };
    const h3 = make(registryOf([src('claude-code', errs)]), home3, listOf(), { pollMs: 40, watch: flaky });
    await until(() => h3.graph().at);
    const first = made.find((m) => m.dir === errs);
    first.w.emit('error', new Error('EPERM'));
    write(errs, A, [doing('after the error')]);
    eq([await until(() => h3.graph().nodes.has(A)), await until(() => made.filter((m) => m.dir === errs).length === 2)], [true, true],
      'a watch that errors is closed, the folder polled, and watched again');
    h3.dispose();
  }
  {
    /* A source registered after the start; the session list's change event rebuilds the graph. */
    const one = tmp('dg-src-1'), two = tmp('dg-src-2'), home = tmp('dg-src-home');
    write(one, A, [doing('a')]);
    write(two, 'ses_abc', [waitOn(A)]);
    const entries = [src('claude-code', one)];
    const list = listOf([]);
    const h = make(registryOf(entries), home, list);
    await until(() => h.graph().nodes.has(A));
    entries.push(src('codex', two));
    h.rescan();
    eq(await until(() => h.graph().nodes.has('codex:ses_abc')), true, 'a source registered after the start has its plan folder read on rescan()');
    entries.splice(1, 1);
    list.fire();
    eq(await until(() => !h.graph().nodes.has('codex:ses_abc')), true, 'one removed drops out on the next rebuild, without a rescan');
    const rows = [{ sourceId: 'claude-code', sessionId: A, here: true, title: 'A here' }];
    list.rows = () => rows;
    list.fire();
    eq(await until(() => h.graph().here.has(A)), true, 'when the session list changes, the graph takes the conversations the window shows from it');
    h.dispose();
    eq(list.listeners.size, 0, 'disposing stops listening to the session list');
  }
  {
    /* The supervisors' table: leads as objects, and a table of a later version read for what this build knows. */
    for (const version of [5, 6]) {
      const plans = tmp(`dg-table-${version}`), home = tmp(`dg-table-home-${version}`);
      write(plans, A, [doing('a')]);
      fs.mkdirSync(path.join(home, 'supervisors'), { recursive: true });
      fs.writeFileSync(path.join(home, 'supervisors', 'stewards.json'), JSON.stringify({ version, rev: 3,
        stewards: { [S]: { manages: [A, B], names: { [A]: 'A', [B]: 'Managed B' }, at: 1, title: 'The supervisor', laterField: { x: 1 } } },
        leads: { [A]: { lead: S, term: 2, at: 1 }, [B]: { lead: C, term: 1, at: 1 } }, laterTop: [1, 2] }));
      const h = make(registryOf([src('claude-code', plans)]), home);
      h.refresh();
      const g = h.graph();
      const lead = (to) => (g.edges.find((e) => e.kind === 'manage' && e.from === S && e.to === to) || {}).lead;
      eq([g.nodes.get(S) && g.nodes.get(S).supervisor, lead(A), lead(B), g.nodes.get(B) && g.nodes.get(B).title], [true, true, false, 'Managed B'],
        `a version ${version} table: the supervisor's edges, marked lead where its leads entry ({ lead, term }) names it`);
      h.dispose();
    }
  }
  {
    /* Show agent map: taken once across two windows on the same shared folder. */
    const plans = tmp('dg-want'), home = tmp('dg-want-home');
    const reg = registryOf([src('claude-code', plans)]);
    const h1 = make(reg, home), h2 = make(reg, home);
    h1.wantMap('claude-code', A);
    eq([h2.takeMapWanted('claude-code', B), h1.takeMapWanted('claude-code', A) + h2.takeMapWanted('claude-code', A), h2.takeMapWanted('claude-code', A)], [false, 1, false],
      'the record is taken by one window only, and only for the conversation it names');
    h1.wantMap('claude', B);
    eq([h1.takeMapWanted('claude-code', A), h2.takeMapWanted('claude-code', B)], [false, true], 'a window that sees a record for another conversation leaves it for that one');
    /* Another window writes a newer record between this window's read and its taking the file: the newer one goes back. */
    h1.wantMap('claude-code', A);
    const rename = fs.renameSync;
    fs.renameSync = function (from, to) {
      if (from === path.join(home, 'depgraph', 'want-map.json')) { fs.renameSync = rename; h2.wantMap('claude-code', C); }
      return rename.apply(this, arguments);
    };
    let took;
    try { took = h1.takeMapWanted('claude-code', A); } finally { fs.renameSync = rename; }
    eq([took, h2.takeMapWanted('claude-code', C)], [false, true], 'a newer record that came between the read and the taking is put back for its conversation');
    eq(fs.readdirSync(path.join(home, 'depgraph')), [], 'and no file of the taking is left behind');
    h1.dispose(); h2.dispose();
  }
  {
    /* of() reads the relay's record again only when it changed; listeners hear when the relays change. */
    const plans = tmp('dg-relay'), home = tmp('dg-relay-home');
    write(plans, A, [doing('a')]);
    write(plans, B, [doing('b')]);
    const sends = path.join(home, 'supervisors', 'relay', 'sends.json');
    fs.mkdirSync(path.dirname(sends), { recursive: true });
    fs.writeFileSync(sends, JSON.stringify({ [A]: [{ steward: B, at: Date.now() }] }));
    const h = make(registryOf([src('claude-code', plans)]), home);
    h.refresh();
    let changes = 0;
    h.onDidChange(() => { changes++; });
    const read = fs.readFileSync;
    let reads = 0;
    fs.readFileSync = function (f) { if (String(f) === sends) reads++; return read.apply(this, arguments); };
    let first, again;
    try { first = h.of('claude-code', A); again = h.of('claude-code', A); } finally { fs.readFileSync = read; }
    eq([first.relays.length, again.relays.length, reads], [1, 1, 0], 'of() keeps what it read of the relays until the file changes');
    fs.writeFileSync(sends, JSON.stringify({ [A]: [{ steward: B, at: Date.now() }, { steward: B, at: Date.now() + 1 }] }));
    h.refresh();
    eq([h.of('claude-code', A).relays[0].count, changes], [2, 1], 'a changed relay record is read again, and the agent map views hear of it');
    h.dispose();
  }
  {
    /* Counts: their own event, and how a session list row draws them. */
    const plans = tmp('dg-counts'), home = tmp('dg-counts-home');
    write(plans, A, [waitOn(B), { title: 'ask', state: 'waiting', waitingOn: 'user', question: 'Go?' }]);
    write(plans, B, [doing('b')]);
    const h = make(registryOf([src('claude-code', plans)]), home);
    let counted = 0, changed = 0;
    h.onDidChangeCounts(() => { counted++; });
    h.onDidChange(() => { changed++; });
    h.refresh();
    write(plans, B, [doing('b, renamed row')]);
    h.refresh();
    eq([counted, changed, h.countsOf('claude', A), h.countsOf('claude-code', B), h.countsOf('claude-code', C)],
      [1, 2, { user: 1, others: 1, waitedBy: 0 }, { user: 0, others: 0, waitedBy: 1 }, null],
      'a change the rows do not draw does not tell the session list; countsOf gives each row its counts');
    h.dispose();
    const before = [counted, changed];
    await wait(60);
    eq([counted, changed], before, 'a disposed graph tells no one');

    const mk = (tag) => {
      const n = { tagName: tag, children: [], dataset: {}, style: {}, attrs: {}, _text: '', className: '', title: '',
        classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, toggle(c, on) { if (on === undefined) on = !this.set.has(c); if (on) this.set.add(c); else this.set.delete(c); return on; }, contains(c) { return this.set.has(c); } },
        append(...k) { for (const x of k) if (x != null) this.children.push(x); }, appendChild(x) { this.children.push(x); return x; },
        replaceChildren(...k) { this.children = k.filter((x) => x != null); }, setAttribute(k, v) { this.attrs[k] = String(v); }, removeAttribute(k) { delete this.attrs[k]; },
        getAttribute(k) { return this.attrs[k]; }, addEventListener() {}, get firstChild() { return this.children[0] || null; } };
      Object.defineProperty(n, 'textContent', { get() { return n._text + n.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); }, set(v) { n._text = String(v); n.children = []; } });
      return n;
    };
    const document = { createElement: mk, createElementNS: (_, tag) => mk(tag), createTextNode: (t) => t, getElementById: () => null };
    const page = vm.createContext({ document });
    vm.runInContext(fs.readFileSync(path.join(root, 'src', 'page', 'session-row.js'), 'utf8'), page);
    const R = page.agentTowerSessionRow;
    const paint = R.createRowPainter({ ...R.kit(document), themeColor: () => '', setLogo() {}, term: () => '', restricted: () => false, sig: () => '' });
    const drawn = (deps) => {
      const r = paint.makeRow();
      paint.fillRow(r, { key: 'k', s: 'claude-code', id: 'a', title: 'A', time: '1m', dot: '', badges: [], deps }, 'ungrouped');
      return r._p.marks.children.filter((c) => /\bsl-dep\b/.test(c.className)).map((c) => [c.className, c.textContent, c.title]);
    };
    eq(drawn({ user: 1, others: 3, waitedBy: 2 }), [['sl-dep sl-dep-you', '1', '1 row of its plan waits on you'],
      ['sl-dep sl-dep-out', '\u21923', '3 rows of its plan wait on other conversations'], ['sl-dep sl-dep-in', '\u21902', '2 rows of other conversations\' plans wait on it']],
    'a session list row draws its three counts, each with what it counts');
    eq(drawn({ user: 1, others: 1, waitedBy: 1 }).map((x) => x[2]), ['1 row of its plan waits on you', '1 row of its plan waits on other conversations', '1 row of other conversations\' plans waits on it'],
      'a count of 1 has its verb in the singular');
    eq([drawn(null), drawn({ user: 0, others: 0, waitedBy: 1 }).map((x) => x[1])], [[], ['\u21901']], 'a row with none draws none, and a zero count is left out');

    /* The row's hover (src/session-list.js rowView) says what each count it draws counts: one line for each, the count
       as the row shows it and then its tooltip's words, and none for a count left out. */
    const L = require(path.join(root, 'src', 'session-list.js'));
    const fake = require(path.join(root, 'test', 'fake-vscode.js'));
    const { vscode } = fake.create({ trusted: true });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file('/w') }];
    const SID = '5a5a5a5a-0001-4000-8000-00000000ab01';
    const hoverOf = async (deps) => {
      const source = { protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['sessions'],
        listSessions: async () => ({ sessions: [{ sessionId: SID, title: 'Counted', cwd: '/w', createdAt: Date.now() - 60e3, lastActiveAt: Date.now() - 30e3 }], cursor: null }),
        onDidChangeSessions: () => ({ dispose() {} }), sessionActions: { open: ['tab'], create: ['tab'], rename: true, delete: true }, runSessionAction: async () => ({ results: [] }) };
      const entries = [{ id: 'claude-code', source }];
      const registry = { entries, get: (x) => (x === 'claude-code' ? source : null), entry: (x) => entries.find((e) => e.id === x) || null };
      const list = L.createSessionList({ vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(),
        shared: (n) => path.join(tmp('dg-counts-hover'), n), asksOf: () => false, open: async () => 'sent', settings: () => ({}),
        depCounts: (s, id) => (s === 'claude-code' && id === SID ? deps : null) });
      try {
        await list.refresh();
        const r = list.model().sections.flatMap((x) => x.rows).find((x) => x.id === SID);
        return r ? r.hover.split('\n') : null;
      } finally { list.dispose(); }
    };
    const countLines = (lines) => (lines || []).filter((l) => /^[\u2192\u2190]?\d+: \d+ rows? of .* waits? on (you|other conversations|it)\b/.test(l));
    const three = { user: 5, others: 24, waitedBy: 1 };
    const hover = await hoverOf(three);
    const lines = countLines(hover);
    eq([drawn(three).every(([, text, tip], i) => (lines[i] || '').startsWith(`${text}: ${tip}`)), lines],
      [true, ['5: 5 rows of its plan wait on you, including any asked before you last wrote in it and not yet closed', '\u219224: 24 rows of its plan wait on other conversations',
        '\u21901: 1 row of other conversations\' plans waits on it']],
      'the row\'s hover has a line for each of its counts, in the words of the count\'s tooltip; the one for the rows waiting on you also says it takes those asked before you last wrote in it, which Needs input leaves out', hover);
    const some = await hoverOf({ user: 0, others: 2, waitedBy: 0 });
    eq(countLines(some), ['\u21922: 2 rows of its plan wait on other conversations'], 'and none for a count of 0, which the row does not draw', some);
    eq(countLines(await hoverOf(null)), [], 'nor any for a row with no counts');
    eq(countLines(await hoverOf({ user: 1, others: 1, waitedBy: 1 })), ['1: 1 row of its plan waits on you, including any asked before you last wrote in it and not yet closed',
      '\u21921: 1 row of its plan waits on other conversations', '\u21901: 1 row of other conversations\' plans waits on it'], 'in the hover too a count of 1 has its verb in the singular');
  }
  {
    /* Hundreds of plans on disk: one full scan, and a rebuild after one plan changes, within generous bounds. */
    const plans = tmp('dg-many'), home = tmp('dg-many-home');
    for (let i = 0; i < 500; i++) write(plans, id(1000 + i), [doing(`work ${i}`), waitOn(id(1000 + ((i + 1) % 500)))]);
    const h = make(registryOf([src('claude-code', plans)]), home);
    let t = Date.now();
    h.refresh();
    const scanMs = Date.now() - t;
    write(plans, id(1000), [{ title: 'ask', state: 'waiting', waitingOn: 'user', question: 'Go?' }]);
    t = Date.now();
    h.refresh();
    const againMs = Date.now() - t;
    eq([h.graph().nodes.size, h.graph().nodes.get(id(1000)).waitsUser, scanMs < 5000, againMs < 3000], [500, 1, true, true],
      `500 plans: a full scan in ${scanMs} ms, a scan after one changed in ${againMs} ms (bounds 5000 and 3000 ms)`);
    h.dispose();
  }
};
