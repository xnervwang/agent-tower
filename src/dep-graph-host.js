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
 * SCAN_MS; between scans fs.watch() names the plan files that changed, and only those are read again, the changes of
 * SETTLE_MS gathered into one rebuild. A plan counts when it was written in the last ACTIVE_DAYS days, or its
 * conversation is shown in this window or named by another plan. A file whose inode, size and time did not change is
 * not parsed again. Listeners hear of a rebuild only when the graph's meaning changed.
 *
 * "Show it in the agent map" (wantMap) is a small record in the shared folder, so the window that opens the
 * conversation, this one or another, switches its page to the agent map view (takeMapWanted) even when a click here
 * brought another window forward.
 */
const fs = require('fs');
const path = require('path');
const graphs = require('./dep-graph');
const keys = require('./supervisors/keys');
const table = require('./supervisors/table');
const { readPlanAt } = require('./workplan');
const sources = require('./sources');
const sessionWindows = require('./session-windows');
const { sharedHome } = require('./files');
const { withoutMarks } = require('./title-marks');
const engineRegistry = require('./engines/registry');
const rules = require('./session-rules');

const ACTIVE_DAYS = 3;
const SCAN_MS = 3 * 60e3;
const SETTLE_MS = 1000;
/* The session list's idea of what is where changes without any file event; it is looked at this often. */
const PLACES_MS = 15e3;
const WANT_FILE = 'want-map.json';
const WANT_MS = 60e3;
const PLAN_FILE = /^([A-Za-z0-9][A-Za-z0-9_-]{0,199})\.json$/;
const MAX_SIDE_BYTES = 256 * 1024;

const readJson = (file, max = MAX_SIDE_BYTES) => {
  try {
    const st = fs.statSync(file, { throwIfNoEntry: false });
    if (!st || st.size > max) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (_) { return null; }
};

/* A source id for an engine id or a source id ('claude' or 'claude-code'). */
function sourceOf(id) {
  const s = String(id || '');
  if (engineRegistry.byId(s)) return engineRegistry.sourceIdOf(s);
  return s;
}

/*
 * `host` is { vscode, registry, say, sessionList (src/session-list.js), hostAlive(sourceId, sessionId) }: `hostAlive` says
 * whether Agent Tower's background process holds a conversation no window shows.
 * `opts.home` replaces the shared folder and `opts.now` the clock, for tests.
 */
function createDepGraph(host, opts = {}) {
  const { registry, say } = host;
  const now = opts.now || Date.now;
  const home = opts.home || host.home || sharedHome();
  const supDir = path.join(home, 'supervisors');
  const wantDir = path.join(home, 'depgraph');
  const listeners = new Set();
  const wantListeners = new Set();
  /* file -> { ino, mtimeMs, size, plan, sourceId, sessionId, dir } */
  const planCache = new Map();
  /* file -> { key, value } for the small files beside plans */
  const sideCache = new Map();
  let files = new Map();
  let graph = { nodes: new Map(), edges: [] };
  let sig = '';
  let closing = false;
  let settle = 0;
  const watchers = [];
  const dirtyFiles = new Set();

  const dirs = () => {
    const out = [];
    for (const e of registry.list()) {
      for (const dir of [sources.planDirOf(e.source), ...sources.planReadDirsOf(e.source)].filter(Boolean)) {
        if (!out.some((d) => d.dir === dir)) out.push({ sourceId: e.id, dir });
      }
    }
    return out;
  };
  const statOf = (file) => { try { return fs.statSync(file, { throwIfNoEntry: false }) || null; } catch (_) { return null; } };
  const side = (file, read) => {
    const st = statOf(file);
    if (!st) { sideCache.delete(file); return null; }
    const k = `${st.ino}:${st.mtimeMs}:${st.size}`;
    const had = sideCache.get(file);
    if (had && had.key === k) return had.value;
    const value = read(readJson(file));
    sideCache.set(file, { key: k, value });
    return value;
  };
  const planAt = (file, sessionId) => {
    const st = statOf(file);
    if (!st) { planCache.delete(file); return null; }
    const had = planCache.get(file);
    if (had && had.ino === st.ino && had.mtimeMs === st.mtimeMs && had.size === st.size) return had;
    const plan = readPlanAt(file, sessionId);
    const entry = { ino: st.ino, mtimeMs: st.mtimeMs, size: st.size, plan };
    planCache.set(file, entry);
    return entry;
  };

  /* Every plan file of every source's folder, file -> { sourceId, sessionId, dir }. */
  function scan() {
    const next = new Map();
    for (const { sourceId, dir } of dirs()) {
      let names = [];
      try { names = fs.readdirSync(dir); } catch (_) { continue; }
      for (const name of names) {
        const m = PLAN_FILE.exec(name);
        if (!m || !sources.usableId(m[1])) continue;
        next.set(path.join(dir, name), { sourceId, sessionId: m[1], dir });
      }
    }
    files = next;
    for (const f of planCache.keys()) if (!files.has(f)) planCache.delete(f);
  }

  /* Where the session list and the window entries put each conversation. */
  function places() {
    const out = new Map();
    const list = host.sessionList;
    let rows = [];
    try { rows = list && typeof list.rows === 'function' ? list.rows() : []; } catch (_) { rows = []; }
    for (const r of rows) {
      const k = keys.keyOf(r.sourceId, r.sessionId);
      if (!k) continue;
      const vs = (r.elsewhere || []).filter((x) => !x.background);
      const where = r.here ? { kind: 'here', label: 'this window' }
        : vs.some((x) => x.kind === 'vscode') ? { kind: 'window', label: (vs.find((x) => x.kind === 'vscode').label || 'another VS Code window').replace(/^the VS Code window /, '') }
          : vs.length ? { kind: 'window', label: vs[0].label || 'another program' }
            : r.live || (r.elsewhere || []).some((x) => x.background) ? { kind: 'background', label: 'Agent Tower background' }
              : { kind: 'none', label: '' };
      /* The row's dot as the list draws it (src/session-rules.js dotOf): red when it needs the user, green while a turn
         runs, a ring for background work alone. */
      const dot = { red: 'needs', green: 'working', greenRing: 'background' }[rules.dotOf(r)] || 'idle';
      out.set(k, { where, title: withoutMarks(r.title || ''), row: r, dot });
    }
    let others = new Map();
    try { others = sessionWindows.elsewhere(registry.list().map((e) => ({ sourceId: e.id, planDir: sources.planDirOf(e.source) }))); } catch (_) { others = new Map(); }
    for (const [pair, wins] of others) {
      let ids;
      try { ids = JSON.parse(pair); } catch (_) { continue; }
      const k = keys.keyOf(ids[0], ids[1]);
      if (!k || out.has(k)) continue;
      const w = wins[0] || {};
      out.set(k, { where: { kind: 'window', label: w.name || `process ${w.pid}` }, title: '', row: null, dot: '' });
    }
    return out;
  }

  function rebuild() {
    if (closing) return;
    const at = now();
    const cutoff = at - ACTIVE_DAYS * 86400e3;
    const where = places();
    const convs = new Map();
    const titles = new Map();
    const wanted = new Set([...where.entries()].filter(([, p]) => p.where.kind === 'here').map(([k]) => k));
    let stewards = {}, leads = {};
    try { stewards = table.read(supDir) || {}; } catch (_) { stewards = {}; }
    try { leads = (table.state(supDir) || {}).leads || {}; } catch (_) { leads = {}; }
    for (const [sup, entry] of Object.entries(stewards)) {
      wanted.add(sup);
      if (entry && entry.title) titles.set(sup, entry.title);
      for (const m of (entry && entry.manages) || []) { wanted.add(m); if (entry.names && entry.names[m]) titles.set(m, entry.names[m]); }
    }
    const read = [];
    for (const [file, f] of files) {
      const k = keys.keyOf(f.sourceId, f.sessionId);
      if (!k) continue;
      const st = statOf(file);
      if (!st) continue;
      if (st.mtimeMs < cutoff && !wanted.has(k)) continue;
      read.push({ file, f, k });
    }
    for (const { file, f, k } of read) {
      const p = planAt(file, f.sessionId);
      const plan = p && p.plan;
      const base = file.replace(/\.json$/, '');
      const reply = side(`${base}.reply.json`, (d) => (d && typeof d.reply === 'string' ? { text: d.reply.slice(0, 2000), at: +d.at || 0 } : null));
      const titled = side(`${base}.title.json`, (d) => (d && typeof d.title === 'string' ? d.title : ''));
      const subagents = side(`${base}.tasks`, (d) => (d && Array.isArray(d.tasks) ? d.tasks.filter((t) => t && t.type === 'subagent' && t.status === 'running').length : null));
      const place = where.get(k);
      convs.set(k, { sourceId: f.sourceId, sessionId: f.sessionId, title: (place && place.title) || titled || '', where: place ? place.where : { kind: 'none', label: '' }, dot: place ? place.dot : '',
        plan, reply, subagents: Number.isInteger(subagents) ? subagents : null });
      if (plan && !plan.error) for (const { n } of graphs.walk(plan.nodes)) if (n.awaits && n.awaits.kind === 'session' && n.awaits.title) {
        const ak = keys.keyOf(n.awaits.sourceId, n.awaits.sessionId);
        if (ak && !titles.has(ak)) titles.set(ak, n.awaits.title);
      }
    }
    /* The conversations this window shows that have no plan are in the centre all the same. */
    for (const [k, p] of where) {
      if (convs.has(k) || (p.where.kind !== 'here' && !wanted.has(k))) continue;
      const ids = keys.parse(k);
      if (ids) convs.set(k, { sourceId: ids.sourceId, sessionId: ids.sessionId, title: p.title, where: p.where, dot: p.dot, plan: null, reply: null, subagents: null });
    }
    const next = graphs.build({ convs, stewards, leads, titles });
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
    const meaning = JSON.stringify([[...graph.here].sort(), [...graph.nodes.values()].map((n) => [n.key, n.title, n.where.kind, n.where.label, n.doing, n.waitsUser,
      n.waitsUnknown, n.waitsOthers, n.waitedBy, n.last, n.subagents, n.rows.map((r) => [r.number, r.title, r.state, r.waitingOn])]).sort(),
    graph.edges.map((e) => [e.kind, e.from, e.to, e.count, e.lead]).sort(), [...graph.nodes.values()].map((n) => n.dot || '')]);
    if (meaning === sig) return;
    sig = meaning;
    for (const fn of [...listeners]) { try { fn(); } catch (e) { say(`dependency graph: ${(e && e.message) || e}`); } }
  }

  const soon = () => {
    if (settle || closing) return;
    settle = setTimeout(() => {
      settle = 0;
      for (const f of dirtyFiles) if (!files.has(f)) { const m = PLAN_FILE.exec(path.basename(f)); const d = dirs().find((x) => x.dir === path.dirname(f)); if (m && d) files.set(f, { sourceId: d.sourceId, sessionId: m[1], dir: d.dir }); }
      dirtyFiles.clear();
      try { rebuild(); } catch (e) { say(`dependency graph: ${(e && e.message) || e}`); }
    }, SETTLE_MS);
  };
  const watchAll = () => {
    for (const w of watchers.splice(0)) { try { w.close(); } catch (_) { /* gone */ } }
    for (const { dir } of dirs()) {
      try {
        watchers.push(fs.watch(dir, { persistent: false }, (_, name) => {
          const n = String(name || '');
          if (name && !PLAN_FILE.test(n) && !/\.(reply|title)\.json$|\.tasks$/.test(n)) return;
          if (PLAN_FILE.test(n)) dirtyFiles.add(path.join(dir, n));
          soon();
        }));
      } catch (_) { /* scanned all the same */ }
    }
    for (const d of [supDir, path.join(supDir, 'relay')]) {
      try { watchers.push(fs.watch(d, { persistent: false }, (_, name) => { if (!name || /^(stewards|sends)\.json$/.test(String(name))) soon(); })); } catch (_) { /* scanned */ }
    }
    try {
      fs.mkdirSync(wantDir, { recursive: true });
      watchers.push(fs.watch(wantDir, { persistent: false }, () => {
        const w = readJson(path.join(wantDir, WANT_FILE));
        if (!w || typeof w.key !== 'string' || now() - (+w.at || 0) > WANT_MS) return;
        const ids = keys.parse(w.key);
        if (ids) for (const fn of [...wantListeners]) { try { fn(ids.sourceId, ids.sessionId); } catch (_) { /* ignored */ } }
      }));
    } catch (_) { /* this window then only hears its own asks */ }
  };
  const full = () => { try { scan(); watchAll(); rebuild(); } catch (e) { say(`dependency graph: ${(e && e.message) || e}`); } };
  const scanTimer = setInterval(full, opts.scanMs || SCAN_MS);
  const placesTimer = setInterval(soon, opts.placesMs || PLACES_MS);
  setTimeout(full, 0);

  const relays = () => {
    const d = readJson(path.join(supDir, 'relay', 'sends.json'), 4 * 1024 * 1024) || {};
    const out = [];
    for (const [k, list] of Object.entries(d)) {
      const to = keys.managedId(k);
      for (const e of Array.isArray(list) ? list : []) {
        const from = e && keys.managedId(String(e.steward || ''));
        if (to && from && now() - (+e.at || 0) < 3600e3) out.push({ from, to, at: +e.at || 0 });
      }
    }
    return out;
  };
  const talks = () => {
    const d = readJson(path.join(home, 'messages', 'pairs.json')) || {};
    const out = [];
    for (const p of Array.isArray(d.pairs) ? d.pairs : []) {
      const a = p && keys.managedId(String(p.a || '')), b = p && keys.managedId(String(p.b || ''));
      const count = (Array.isArray(p.sent) ? p.sent : []).filter((t) => now() - (+t || 0) < 600e3).length;
      if (a && b && count) out.push({ a, b, count });
    }
    return out;
  };

  const keyOf = (sourceId, sessionId) => keys.keyOf(sourceOf(sourceId), String(sessionId || ''));
  return {
    graph: () => graph,
    of(sourceId, sessionId) {
      const k = keyOf(sourceId, sessionId);
      if (!k) return null;
      try { return graphs.linksOf(graph, k, { relays: relays(), talks: talks(), at: graph.at || now() }); } catch (e) { say(`dependency graph: ${(e && e.message) || e}`); return null; }
    },
    countsOf(sourceId, sessionId) { const k = keyOf(sourceId, sessionId); return k ? graphs.countsOf(graph, k) : null; },
    view(opts2) { return graphs.viewOf(graph, graph.here || new Set(), opts2); },
    onDidChange(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    onDidWantMap(fn) { wantListeners.add(fn); return { dispose: () => wantListeners.delete(fn) }; },
    /* Records that the conversation is to open in its agent map view; the window that shows it takes the record. */
    wantMap(sourceId, sessionId) {
      const k = keyOf(sourceId, sessionId);
      if (!k) return;
      try {
        fs.mkdirSync(wantDir, { recursive: true });
        const tmp = path.join(wantDir, `.${WANT_FILE}.${process.pid}`);
        fs.writeFileSync(tmp, JSON.stringify({ key: k, at: now() }));
        fs.renameSync(tmp, path.join(wantDir, WANT_FILE));
      } catch (e) { say(`dependency graph: ${(e && e.message) || e}`); }
      const ids = keys.parse(k);
      for (const fn of [...wantListeners]) { try { fn(ids.sourceId, ids.sessionId); } catch (_) { /* ignored */ } }
    },
    takeMapWanted(sourceId, sessionId) {
      const k = keyOf(sourceId, sessionId);
      const file = path.join(wantDir, WANT_FILE);
      const w = readJson(file);
      if (!k || !w || w.key !== k || now() - (+w.at || 0) > WANT_MS) return false;
      try { fs.unlinkSync(file); } catch (_) { /* another window took it first */ return false; }
      return true;
    },
    refresh: () => full(),
    dispose() {
      closing = true;
      clearInterval(scanTimer);
      clearInterval(placesTimer);
      if (settle) clearTimeout(settle);
      for (const w of watchers.splice(0)) { try { w.close(); } catch (_) { /* gone */ } }
      listeners.clear();
      wantListeners.clear();
    },
  };
}

module.exports = { createDepGraph, sourceOf, ACTIVE_DAYS, SCAN_MS, SETTLE_MS };
