// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Reads what the dependency graph is made of (src/dep-graph.js) and keeps it current in a window: every registered
 * source's plan folder, the supervisors' table, the relay's record of messages sent for the user and the message
 * counts between conversations, and from the session list which conversations this window shows and where the others
 * are.
 *
 * A plan folder holds a file per conversation and many more beside them, so the folder is listed in full only every
 * SCAN_MS; between scans fs.watch() names the plan files that changed, and only those are looked at again, the changes
 * of SETTLE_MS gathered into one rebuild. A plan counts when it was written in the last ACTIVE_DAYS days, or its
 * conversation is shown in this window or named by the supervisors' table. A file whose inode, size and time did not
 * change is not read again, and what is kept of a plan is only the part the graph draws (dep-graph.js planPart).
 *
 * A folder that cannot be watched, because it does not exist yet or the system has no watches left (ENOSPC), is looked
 * at every POLL_MS until a watch on it holds; a source registered or a plan folder moved after the start is picked up by
 * the next rebuild, which compares the folders with those it watches. The session list says when what it shows
 * changed (onDidChange), and the graph is rebuilt then; PLACES_MS is the fallback for what changes with no event at all:
 * window entries going stale, a plan leaving its ACTIVE_DAYS, Agent Tower's background process. A plan that does not
 * parse and was written in the last WRITING_MS is taken to be half-written: its last good parse stays, and it is read
 * again when that moment is over, as the work plan view does (src/views.js).
 *
 * The conversations whose changes overlap now are read from the files the supervisors' notices write beside the table
 * (src/supervisors/overlap-marks.js), at each rebuild: one of them written brings a rebuild as the table does, and the
 * PLACES_MS one lets an overlap that has run out go.
 *
 * Listeners hear of a rebuild only when the graph's meaning changed, or the relays and messages that of() gives;
 * onDidChangeCounts hears only when the counts on a session list row changed.
 *
 * "Show it in the agent map" (wantMap) is a small record in the shared folder, so the window that opens the
 * conversation, this one or another, switches its page to the agent map view (takeMapWanted) even when a click here
 * brought another window forward. A window takes the record by renaming it to a name of its own, so two windows never
 * both take it, and one that took a record not meant for it puts it back unless a newer one is there.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const graphs = require('./dep-graph');
const keys = require('./supervisors/keys');
const table = require('./supervisors/table');
const { readPlanAt } = require('./workplan');
const sources = require('./sources');
const sessionWindows = require('./session-windows');
const { sharedHome, writeAtomic } = require('./files');
const { withoutMarks } = require('./title-marks');
const engineRegistry = require('./engines/registry');
const rules = require('./session-rules');
const overlapMarks = require('./supervisors/overlap-marks');

const ACTIVE_DAYS = 3;
const SCAN_MS = 3 * 60e3;
const SETTLE_MS = 1000;
const PLACES_MS = 60e3;
const POLL_MS = 30e3;
const WRITING_MS = 2000;
const OTHERS_MS = 10e3;
const WANT_FILE = 'want-map.json';
const WANT_MS = 60e3;
const PLAN_FILE = /^([A-Za-z0-9][A-Za-z0-9_-]{0,199})\.json$/;
const SIDE_FILE = /^([A-Za-z0-9][A-Za-z0-9_-]{0,199})(?:\.reply\.json|\.title\.json|\.tasks)$/;
const MAX_SIDE_BYTES = 256 * 1024;
const MAX_RELAY_BYTES = 4 * 1024 * 1024;
/* How far back of(): the relays and the messages between conversations count. */
const RELAY_MS = 3600e3;
const TALK_MS = 600e3;

const readJson = (file, max = MAX_SIDE_BYTES) => {
  try {
    const st = fs.statSync(file, { throwIfNoEntry: false });
    if (!st || !st.isFile() || st.size > max) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (_) { return null; }
};
const statOf = (file) => { try { return fs.statSync(file, { throwIfNoEntry: false }) || null; } catch (_) { return null; } };
const stampOf = (st) => (st ? `${st.ino}:${st.mtimeMs}:${st.size}` : '');

/* A source id for an engine id or a source id ('claude' or 'claude-code'). */
function sourceOf(id) {
  const s = String(id || '');
  if (engineRegistry.byId(s)) return engineRegistry.sourceIdOf(s);
  return s;
}

/*
 * `host` is { vscode, registry, say, sessionList (src/session-list.js), hostAlive(sourceId, sessionId), wantedKeys() }:
 * `hostAlive` says whether Agent Tower's background process holds a conversation no window shows; `wantedKeys()`, when
 * given, the keys of more conversations whose plans are read however long ago they were written.
 * `opts.home` replaces the shared folder, `opts.now` the clock, and `opts.scanMs`, `placesMs`, `pollMs`, `settleMs`
 * and `watch` (fs.watch) the intervals and the watching, for tests.
 */
function createDepGraph(host, opts = {}) {
  const { registry, say } = host;
  const now = opts.now || Date.now;
  const home = opts.home || host.home || sharedHome();
  const watch = opts.watch || fs.watch;
  const settleMs = Number.isFinite(opts.settleMs) ? opts.settleMs : SETTLE_MS;
  const pollMs = opts.pollMs || POLL_MS;
  const supDir = path.join(home, 'supervisors');
  const relayDir = path.join(supDir, 'relay');
  const messagesDir = path.join(home, 'messages');
  const wantDir = path.join(home, 'depgraph');
  const listeners = new Set();
  const countListeners = new Set();
  const wantListeners = new Set();
  /*
   * plan file -> { sourceId, sessionId, dir, key, st: { ino, mtimeMs, size } | null, read: { stamp, part, title } | null,
   * stale, side: { reply, titled, subagents } | null }. `read` is what the graph keeps of the plan, `stale` whether the
   * file changed since, `side` what it keeps of the files beside it.
   */
  const files = new Map();
  /* What readPlanAt() read from the archives of closed rows, by archive file (workplan.js archivedRows). */
  const archives = new Map();
  /* file -> { stamp, value } for the files beside plans. */
  const sideCache = new Map();
  /* Plan files to look at again in the next rebuild; `sidesOf` those whose files beside them changed. */
  const dirty = new Set();
  const sidesOf = new Set();
  /* folder -> { kind, sourceId, watcher, ino } of every folder this window looks at; watcher null while it cannot be
     watched. */
  const folders = new Map();
  let folderSig = '';
  let graph = { nodes: new Map(), edges: [] };
  let sig = '';
  let countSig = '';
  let closing = false;
  let settle = 0;
  let recheck = 0;
  let pollTimer = 0;
  let rescanTimer = 0;
  let madeWantDir = false;

  const dirs = () => {
    const out = [];
    for (const e of registry.list()) {
      for (const dir of [sources.planDirOf(e.source), ...sources.planReadDirsOf(e.source)].filter(Boolean)) {
        if (!out.some((d) => d.dir === dir)) out.push({ sourceId: e.id, dir });
      }
    }
    return out;
  };
  const side = (file, read) => {
    const st = statOf(file);
    if (!st) { sideCache.delete(file); return read(null); }
    const k = stampOf(st);
    const had = sideCache.get(file);
    if (had && had.stamp === k) return had.value;
    const value = read(readJson(file));
    sideCache.set(file, { stamp: k, value });
    return value;
  };
  const sidesFor = (file) => {
    const base = file.replace(/\.json$/, '');
    const reply = side(`${base}.reply.json`, (d) => (d && typeof d.reply === 'string' ? { text: d.reply.slice(0, 2000), at: +d.at || 0 } : null));
    const titled = side(`${base}.title.json`, (d) => (d && typeof d.title === 'string' ? d.title : ''));
    const subagents = side(`${base}.tasks`, (d) => (d && Array.isArray(d.tasks) ? d.tasks.filter((t) => t && t.type === 'subagent' && t.status === 'running').length : null));
    return { reply, titled, subagents: Number.isInteger(subagents) ? subagents : null };
  };
  const forget = (file) => {
    files.delete(file);
    const base = file.replace(/\.json$/, '');
    for (const s of ['.reply.json', '.title.json', '.tasks']) sideCache.delete(base + s);
    archives.delete(path.join(path.dirname(file), 'closed', path.basename(file)));
  };
  const remember = (file, sourceId, sessionId, dir) => {
    const key = keys.keyOf(sourceId, sessionId);
    if (!key) return null;
    let f = files.get(file);
    if (!f || f.sourceId !== sourceId) {
      f = { sourceId, sessionId, dir, key, st: null, read: null, stale: true, side: null };
      files.set(file, f);
      dirty.add(file);
    }
    return f;
  };

  /* The plan files of one folder; those gone from it are forgotten. Returns false when the folder cannot be listed. */
  function scanDir(dir, sourceId) {
    let names;
    try { names = fs.readdirSync(dir); } catch (_) { names = null; }
    const seen = new Set();
    for (const name of names || []) {
      const m = PLAN_FILE.exec(name);
      if (!m || !sources.usableId(m[1])) continue;
      const file = path.join(dir, name);
      seen.add(file);
      remember(file, sourceId, m[1], dir);
    }
    for (const [file, f] of files) if (f.dir === dir && !seen.has(file)) forget(file);
    return !!names;
  }

  /* Every plan file of every source's folder, each looked at again; the folders no source has any longer forgotten. */
  function scan() {
    const ds = dirs();
    const live = new Set(ds.map((d) => d.dir));
    for (const [file, f] of files) if (!live.has(f.dir)) forget(file);
    for (const { sourceId, dir } of ds) scanDir(dir, sourceId);
    for (const [file, f] of files) { dirty.add(file); sidesOf.add(file); f.side = null; }
  }

  const onPlanEvent = (dir) => (_, name) => {
    const n = String(name || '');
    /* A watch that does not say which file changed (fs.watch may not, on some systems): the folder is listed again. */
    if (!name) {
      const d = folders.get(dir);
      if (d) { scanDir(dir, d.sourceId); for (const [file, f] of files) if (f.dir === dir) { dirty.add(file); sidesOf.add(file); } }
      soon();
      return;
    }
    const m = PLAN_FILE.exec(n);
    if (m) {
      const d = folders.get(dir);
      if (d && sources.usableId(m[1])) { const file = path.join(dir, n); if (!files.has(file)) remember(file, d.sourceId, m[1], dir); dirty.add(file); soon(); }
      return;
    }
    const s = SIDE_FILE.exec(n);
    if (s) { const file = path.join(dir, `${s[1]}.json`); if (files.has(file)) { sidesOf.add(file); soon(); } }
  };
  const onWant = () => {
    const w = readJson(path.join(wantDir, WANT_FILE));
    if (!w || typeof w.key !== 'string' || now() - (+w.at || 0) > WANT_MS) return;
    const ids = keys.parse(w.key);
    if (ids) for (const fn of [...wantListeners]) { try { fn(ids.sourceId, ids.sessionId); } catch (_) { /* ignored */ } }
  };
  const handler = (kind, dir) => {
    if (kind === 'plan') return onPlanEvent(dir);
    if (kind === 'want') return onWant;
    const names = { sup: /^stewards\.json$/, relay: /^sends\.json$/, messages: /^pairs\.json$/ }[kind];
    return (_, name) => { if (!name || names.test(String(name)) || (kind === 'sup' && overlapMarks.NAME.test(String(name)))) soon(); };
  };
  const unwatch = (d) => { if (d && d.watcher) { try { d.watcher.close(); } catch (_) { /* gone */ } d.watcher = null; } };
  /* Watches `dir` unless a watch on the same folder holds; true when one does. */
  const watchOne = (dir, d) => {
    const st = statOf(dir);
    if (d.watcher && st && st.ino === d.ino) return true;
    unwatch(d);
    if (!st || !st.isDirectory()) return false;
    try {
      const w = watch(dir, { persistent: false }, handler(d.kind, dir));
      if (w && typeof w.on === 'function') w.on('error', () => { if (d.watcher === w) { unwatch(d); pollSoon(); } });
      d.watcher = w;
      d.ino = st.ino;
      return true;
    } catch (_) { return false; }
  };
  /* The folders to look at, each watched where it can be. */
  function watchAll() {
    const want = new Map();
    for (const { sourceId, dir } of dirs()) if (!want.has(dir)) want.set(dir, { kind: 'plan', sourceId });
    for (const [dir, kind] of [[supDir, 'sup'], [relayDir, 'relay'], [messagesDir, 'messages'], [wantDir, 'want']]) if (!want.has(dir)) want.set(dir, { kind, sourceId: '' });
    for (const [dir, d] of folders) if (!want.has(dir) || want.get(dir).kind !== d.kind) { unwatch(d); folders.delete(dir); }
    /* The folder of the agent map records is this window's to make, so that it hears another window's at once. */
    if (!madeWantDir) { madeWantDir = true; try { fs.mkdirSync(wantDir, { recursive: true }); } catch (_) { /* polled for instead */ } }
    for (const [dir, w] of want) {
      if (!folders.has(dir)) folders.set(dir, { kind: w.kind, sourceId: w.sourceId, watcher: null, ino: 0 });
      const d = folders.get(dir);
      d.sourceId = w.sourceId;
      watchOne(dir, d);
    }
    folderSig = [...want.keys()].join('\u0000');
    pollSoon();
  }
  /* Looks again every POLL_MS at the folders without a watch, until each has one. */
  function pollSoon() {
    if (closing || pollTimer || ![...folders.values()].some((d) => !d.watcher)) return;
    pollTimer = setTimeout(() => {
      pollTimer = 0;
      if (closing) return;
      for (const [dir, d] of folders) {
        if (d.watcher) continue;
        /* A folder that is there but cannot be watched is read as a scan would; one still missing has nothing to read. */
        const there = !!statOf(dir);
        watchOne(dir, d);
        if (!there) continue;
        if (d.kind === 'plan') { scanDir(dir, d.sourceId); for (const [file, f] of files) if (f.dir === dir) { dirty.add(file); sidesOf.add(file); } }
        if (d.kind !== 'want') soon();
      }
      pollSoon();
    }, pollMs);
  }

  /* The conversations other windows show, from their entries (src/session-windows.js), read again at most every
     OTHERS_MS: a rebuild comes with every reply written, and the session list has the rows it shows from them already. */
  let others = null, othersAt = 0;
  const othersNow = () => {
    const at = Date.now();
    if (others && at - othersAt < OTHERS_MS && at >= othersAt) return others;
    try { others = sessionWindows.elsewhere(registry.list().map((e) => ({ sourceId: e.id, planDir: sources.planDirOf(e.source) }))); } catch (_) { others = new Map(); }
    othersAt = at;
    return others;
  };

  /* Where the session list and the window entries put each conversation. */
  function places() {
    const out = new Map();
    const list = host.sessionList;
    let rows = [];
    try { rows = list && typeof list.rows === 'function' ? list.rows() : []; } catch (_) { rows = []; }
    for (const r of rows || []) {
      const k = r && keys.keyOf(r.sourceId, r.sessionId);
      if (!k) continue;
      const vs = (r.elsewhere || []).filter((x) => !x.background);
      const where = r.here ? { kind: 'here', label: 'this window' }
        : vs.some((x) => x.kind === 'vscode') ? { kind: 'window', label: (vs.find((x) => x.kind === 'vscode').label || 'another VS Code window').replace(/^the VS Code window /, '') }
          : vs.length ? { kind: 'window', label: vs[0].label || 'another program' }
            : r.live || (r.elsewhere || []).some((x) => x.background) ? { kind: 'background', label: 'Agent Tower background' }
              : { kind: 'none', label: '' };
      /* The row's dot as the list draws it (src/session-rules.js dotOf): red when it needs the user, green while a turn
         runs, a ring for background work alone. */
      let dot = 'idle';
      try { dot = { red: 'needs', green: 'working', greenRing: 'background' }[rules.dotOf(r)] || 'idle'; } catch (_) { dot = 'idle'; }
      out.set(k, { where, title: withoutMarks(r.title || ''), dot });
    }
    for (const [pair, wins] of othersNow()) {
      let ids;
      try { ids = JSON.parse(pair); } catch (_) { continue; }
      const k = keys.keyOf(ids[0], ids[1]);
      if (!k || out.has(k)) continue;
      const w = wins[0] || {};
      out.set(k, { where: { kind: 'window', label: w.name || `process ${w.pid}` }, title: '', dot: '' });
    }
    return out;
  }

  /* What the graph keeps of the plan in `file`: { stamp, part, title }, or the last good one while the file is half-written. */
  function readOne(file, f, at) {
    const plan = readPlanAt(file, f.sessionId, undefined, archives);
    const stamp = stampOf(f.st);
    if (plan && plan.error && f.read && !f.read.error && f.st && at - f.st.mtimeMs < WRITING_MS) {
      recheckAfter(WRITING_MS - (at - f.st.mtimeMs) + 50, file);
      return f.read;
    }
    const b = plan && !plan.error && plan.brief && plan.brief.status ? plan.brief : null;
    return { stamp, part: graphs.planPart(plan, f.key), title: plan && !plan.error ? plan.title || '' : '', error: !!(plan && plan.error),
      brief: b ? { doing: b.status.doing || '', statusAt: +b.statusAt || 0 } : null };
  }
  const rechecks = new Set();
  function recheckAfter(ms, file) {
    rechecks.add(file);
    if (recheck || closing) return;
    recheck = setTimeout(() => {
      recheck = 0;
      for (const f of rechecks) dirty.add(f);
      rechecks.clear();
      soon();
    }, Math.max(0, ms));
  }

  /* The relays and messages between conversations, read again only when their file changed. */
  const relayList = (d) => {
    const out = [];
    for (const [k, list] of Object.entries(d && typeof d === 'object' ? d : {})) {
      const to = keys.managedId(k);
      if (!to) continue;
      for (const e of Array.isArray(list) ? list : []) {
        const from = e && keys.managedId(String(e.steward || ''));
        if (from) out.push({ from, to, at: +e.at || 0 });
      }
    }
    return out;
  };
  const talkList = (d) => {
    const out = [];
    for (const p of d && Array.isArray(d.pairs) ? d.pairs : []) {
      const a = p && keys.managedId(String(p.a || '')), b = p && keys.managedId(String(p.b || ''));
      if (a && b) out.push({ a, b, sent: (Array.isArray(p.sent) ? p.sent : []).map((t) => +t || 0) });
    }
    return out;
  };
  const cached = new Map();
  const cachedRead = (file, max, read) => {
    const st = statOf(file);
    const k = stampOf(st);
    const had = cached.get(file);
    if (had && had.stamp === k) return had.value;
    const value = read(st ? readJson(file, max) : null);
    cached.set(file, { stamp: k, value });
    return value;
  };
  const relays = (at) => cachedRead(path.join(relayDir, 'sends.json'), MAX_RELAY_BYTES, relayList).filter((r) => at - r.at < RELAY_MS);
  const talks = (at) => cachedRead(path.join(messagesDir, 'pairs.json'), MAX_SIDE_BYTES, talkList)
    .map((t) => ({ a: t.a, b: t.b, count: t.sent.filter((x) => at - x < TALK_MS).length })).filter((t) => t.count > 0);

  function rebuild() {
    if (closing) return;
    if (dirs().map((d) => d.dir).concat([supDir, relayDir, messagesDir, wantDir]).filter((d, i, a) => a.indexOf(d) === i).join('\u0000') !== folderSig) {
      /* A source came or went, or moved its plan folder. */
      scan();
      watchAll();
    }
    const at = now();
    const cutoff = at - ACTIVE_DAYS * 86400e3;
    const where = places();
    const convs = new Map();
    const titles = new Map();
    const wanted = new Set([...where.entries()].filter(([, p]) => p.where.kind === 'here').map(([k]) => k));
    /* What the Global Conversations tab lists, open in any window or run in the background, is read however old its plan. */
    try { for (const k of (typeof host.wantedKeys === 'function' ? host.wantedKeys() : null) || []) wanted.add(k); } catch (_) { /* none more */ }
    let stewards = {}, leads = {};
    try { stewards = table.read(supDir) || {}; } catch (_) { stewards = {}; }
    try { leads = (table.state(supDir) || {}).leads || {}; } catch (_) { leads = {}; }
    for (const [sup, entry] of Object.entries(stewards)) {
      wanted.add(sup);
      if (entry && entry.title) titles.set(sup, entry.title);
      for (const m of (entry && Array.isArray(entry.manages) ? entry.manages : [])) { wanted.add(m); if (entry.names && entry.names[m]) titles.set(m, entry.names[m]); }
    }
    for (const file of dirty) {
      const f = files.get(file);
      if (!f) continue;
      const st = statOf(file);
      if (!st) { forget(file); continue; }
      f.st = { ino: st.ino, mtimeMs: st.mtimeMs, size: st.size };
      f.stale = !f.read || f.read.stamp !== stampOf(f.st);
    }
    for (const [file, f] of files) {
      if (!f.st || (f.st.mtimeMs < cutoff && !wanted.has(f.key))) continue;
      if (!f.read || f.stale) { f.read = readOne(file, f, at); f.stale = f.read.stamp !== stampOf(f.st); }
      if (!f.side || sidesOf.has(file)) f.side = sidesFor(file);
      const { part, title, brief } = f.read;
      const place = where.get(f.key);
      convs.set(f.key, { sourceId: f.sourceId, sessionId: f.sessionId, title: (place && place.title) || f.side.titled || '', where: place ? place.where : { kind: 'none', label: '' },
        dot: place ? place.dot : '', part, planTitle: title, reply: f.side.reply, subagents: f.side.subagents, brief: brief || null });
      for (const r of part.rows) if (r.awaits && r.awaits.kind === 'session' && r.awaits.title) {
        const ak = keys.keyOf(r.awaits.sourceId, r.awaits.sessionId);
        if (ak && !titles.has(ak)) titles.set(ak, r.awaits.title);
      }
    }
    dirty.clear();
    sidesOf.clear();
    /* The conversations this window shows that have no plan are in the centre all the same. */
    for (const [k, p] of where) {
      if (convs.has(k) || (p.where.kind !== 'here' && !wanted.has(k))) continue;
      const ids = keys.parse(k);
      if (ids) convs.set(k, { sourceId: ids.sourceId, sessionId: ids.sessionId, title: p.title, where: p.where, dot: p.dot, plan: null, reply: null, subagents: null });
    }
    let overlaps = {};
    try { overlaps = overlapMarks.read(supDir, at); } catch (_) { overlaps = {}; }
    const next = graphs.build({ convs, stewards, leads, titles, overlaps });
    /* A conversation known only from an edge gets its place from the window entries, or the conversation host. */
    for (const n of next.nodes.values()) {
      if (convs.has(n.key)) continue;
      const p = where.get(n.key);
      if (p) { n.where = p.where; n.dot = p.dot; if (!n.title) n.title = p.title; continue; }
      let bg = false;
      try { bg = typeof host.hostAlive === 'function' && host.hostAlive(n.sourceId, n.sessionId) === true; } catch (_) { bg = false; }
      if (bg) n.where = { kind: 'background', label: 'Agent Tower background' };
    }
    graph = next;
    graph.here = new Set([...where.entries()].filter(([, p]) => p.where.kind === 'here').map(([k]) => k));
    graph.at = at;
    /* Sorted by key, each key once: comparing arrays as the default sort does would turn each into a string per comparison. */
    const nodes = [...graph.nodes.values()].sort((x, y) => (x.key < y.key ? -1 : x.key > y.key ? 1 : 0));
    const line = (...parts) => JSON.stringify(parts);
    const counts = JSON.stringify(nodes.map((n) => [n.key, n.waitsUser, n.waitsOthers + n.waitsUnknown, n.waitedBy]));
    const meaning = JSON.stringify([[...graph.here].sort(), nodes.map((n) => [n.key, n.title, n.where.kind, n.where.label, n.doing, n.waitsUser,
      n.waitsUnknown, n.waitsOthers, n.waitedBy, n.last, n.subagents, n.dot || '', n.rows.map((r) => [r.number, r.title, r.state, r.waitingOn, r.question]),
      n.brief ? [n.brief.doing, n.brief.statusAt] : null, n.lastAt,
      (n.overlaps || []).map((m) => [m.key, m.title, m.kind, m.n, m.both, m.root, m.branch, m.files.slice(0, 8)])]),
    graph.edges.map((e) => line(e.kind, e.from, e.to, e.count, e.lead)).sort(),
    relays(at).map((r) => line(r.from, r.to, r.at)).sort(), talks(at).map((t) => line(t.a, t.b, t.count)).sort()]);
    const countsChanged = counts !== countSig;
    countSig = counts;
    if (countsChanged) for (const fn of [...countListeners]) { try { fn(); } catch (e) { say(`dependency graph: ${(e && e.message) || e}`); } }
    if (meaning === sig) return;
    sig = meaning;
    for (const fn of [...listeners]) { try { fn(); } catch (e) { say(`dependency graph: ${(e && e.message) || e}`); } }
  }

  function soon() {
    if (settle || closing) return;
    settle = setTimeout(() => {
      settle = 0;
      try { rebuild(); } catch (e) { say(`dependency graph: ${(e && e.message) || e}`); }
    }, settleMs);
  }
  const full = () => { if (closing) return; try { scan(); watchAll(); rebuild(); } catch (e) { say(`dependency graph: ${(e && e.message) || e}`); } };
  const scanTimer = setInterval(full, opts.scanMs || SCAN_MS);
  const placesTimer = setInterval(soon, opts.placesMs || PLACES_MS);
  const first = setTimeout(full, 0);
  let listSub = null;
  try {
    const list = host.sessionList;
    if (list && typeof list.onDidChange === 'function') listSub = list.onDidChange(() => soon());
  } catch (_) { listSub = null; }

  const keyOf = (sourceId, sessionId) => keys.keyOf(sourceOf(sourceId), String(sessionId || ''));
  const wantFile = path.join(wantDir, WANT_FILE);
  const tmpName = (what) => path.join(wantDir, `.${WANT_FILE}.${what}.${process.pid}.${crypto.randomBytes(6).toString('hex')}`);
  return {
    graph: () => graph,
    of(sourceId, sessionId) {
      const k = keyOf(sourceId, sessionId);
      if (!k) return null;
      const at = graph.at || now();
      try { return graphs.linksOf(graph, k, { relays: relays(now()), talks: talks(now()), at }); } catch (e) { say(`dependency graph: ${(e && e.message) || e}`); return null; }
    },
    countsOf(sourceId, sessionId) { const k = keyOf(sourceId, sessionId); return k ? graphs.countsOf(graph, k) : null; },
    view(opts2) { return graphs.viewOf(graph, graph.here || new Set(), opts2); },
    onDidChange(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    /* fn() when the counts countsOf() gives may have changed: what the session list draws on its rows. */
    onDidChangeCounts(fn) { countListeners.add(fn); return { dispose: () => countListeners.delete(fn) }; },
    onDidWantMap(fn) { wantListeners.add(fn); return { dispose: () => wantListeners.delete(fn) }; },
    /* Records that the conversation is to open in its agent map view; the window that shows it takes the record. */
    wantMap(sourceId, sessionId) {
      const k = keyOf(sourceId, sessionId);
      if (!k) return;
      try {
        fs.mkdirSync(wantDir, { recursive: true });
        writeAtomic(wantFile, JSON.stringify({ key: k, at: now() }));
      } catch (e) { say(`dependency graph: ${(e && e.message) || e}`); }
      if (!folders.has(wantDir) || !folders.get(wantDir).watcher) watchAll();
      const ids = keys.parse(k);
      for (const fn of [...wantListeners]) { try { fn(ids.sourceId, ids.sessionId); } catch (_) { /* ignored */ } }
    },
    /* Whether the record names this conversation; true once only, in one window. */
    takeMapWanted(sourceId, sessionId) {
      const k = keyOf(sourceId, sessionId);
      if (!k) return false;
      const w = readJson(wantFile);
      if (!w || w.key !== k || now() - (+w.at || 0) > WANT_MS) return false;
      const mine = tmpName('take');
      try { fs.renameSync(wantFile, mine); } catch (_) { /* another window took it first */ return false; }
      const got = readJson(mine);
      const ok = !!got && got.key === k && now() - (+got.at || 0) <= WANT_MS;
      /* A newer record came between the read and the rename: it goes back unless a newer one still is there. */
      if (!ok && got) { try { fs.linkSync(mine, wantFile); } catch (_) { /* a newer one is there */ } }
      try { fs.unlinkSync(mine); } catch (_) { /* gone */ }
      return ok;
    },
    refresh: () => full(),
    /* Lists the plan folders again soon: a source was registered or removed. */
    rescan() {
      if (rescanTimer || closing) return;
      rescanTimer = setTimeout(() => { rescanTimer = 0; full(); }, settleMs);
    },
    dispose() {
      closing = true;
      clearInterval(scanTimer);
      clearInterval(placesTimer);
      for (const t of [first, settle, recheck, pollTimer, rescanTimer]) if (t) clearTimeout(t);
      settle = recheck = pollTimer = rescanTimer = 0;
      if (listSub && typeof listSub.dispose === 'function') { try { listSub.dispose(); } catch (_) { /* gone */ } }
      for (const d of folders.values()) unwatch(d);
      folders.clear();
      listeners.clear();
      countListeners.clear();
      wantListeners.clear();
      files.clear();
      sideCache.clear();
      archives.clear();
      cached.clear();
    },
  };
}

module.exports = { createDepGraph, sourceOf, ACTIVE_DAYS, SCAN_MS, SETTLE_MS, PLACES_MS, POLL_MS, WRITING_MS };
