// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The marks of conversations whose changes overlap now, for the Supervisor panel (src/supervisors/view.js), the
 * dependency graph tab (src/dep-graph-host.js) and the agent map view (core.depGraph.of). They show what overlap.js
 * current() has: every pair that overlaps when last compared, whatever the notices told of it, the `overlap` notice's
 * "told once" not applying to them.
 *
 * Whichever place sends the supervisors' notices (a window or the conversation host) writes what it has beside the
 * supervisors' table after each of its passes, only when that changed: one file a place,
 * <dir>/overlaps-now.<machine>.<pid>.json, so that two places never write one file. A file names its pairs with what
 * says until when each holds: when each conversation was last active and, for one working tree, when each path was
 * touched. A reader takes what still holds now from every such file, the latest finding of a pair where two files have
 * it, so that a file its place left behind runs out within RECENT_MS on its own; a place that writes removes the files
 * no place has written for longer than that.
 *
 *   write(dir, pairs, { titles, now })   writes this place's file (pairs as overlap.js current() gives them; titles
 *                                        { key: title }); no file while there are none. True when it wrote.
 *   read(dir, now)                       { [key]: [mark] } for every conversation that overlaps now, each mark
 *                                        { key, title, kind, files, n, both, root, branch }: the other conversation,
 *                                        'tree' or 'branch', up to MAX_SHOWN of the paths (sorted) of the `n` there
 *                                        are, `both` whether both changed those paths (for 'tree' with none in common
 *                                        they are the other's), and where the other one is. The marks of one
 *                                        conversation: one working tree first, then by title.
 *
 * No editor API here.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { writeAtomic } = require('../files');
const { RECENT_MS } = require('./overlap');

const PREFIX = 'overlaps-now.';
const NAME = /^overlaps-now\.[A-Za-z0-9_-]{1,80}\.\d{1,10}\.json$/;
/* The most paths of a pair a file keeps for each side, and a mark names. */
const MAX_KEPT = 200;
const MAX_SHOWN = 200;
const MAX_BYTES = 4 * 1024 * 1024;
/* How long after its last write a file another place left is removed. */
const LEFT_MS = RECENT_MS + 10 * 60000;

const machine = () => String(os.hostname() || 'host').replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 80) || 'host';
const ownName = () => `${PREFIX}${machine()}.${process.pid}.json`;
const lastWritten = new Map();

/* What the file keeps of overlap.js current()'s pairs. */
function kept(pairs) {
  return (Array.isArray(pairs) ? pairs : []).filter((p) => p && (p.kind === 'tree' || p.kind === 'branch') && p.a && p.b).map((p) => {
    const out = { kind: p.kind, a: p.a, b: p.b, at: Number(p.at) || 0, active: p.active || {}, trees: p.trees || {} };
    if (p.kind === 'branch') {
      const files = Array.isArray(p.files) ? p.files : [];
      return { ...out, files: files.slice().sort().slice(0, MAX_KEPT), n: files.length };
    }
    const side = (k) => (p.files && Array.isArray(p.files[k]) ? p.files[k] : []).slice(0, MAX_KEPT);
    return { ...out, touched: { [p.a]: side(p.a), [p.b]: side(p.b) } };
  });
}

function write(dir, pairs, { titles = {}, now = Date.now() } = {}) {
  if (!dir) return false;
  const file = path.join(dir, ownName());
  const list = kept(pairs);
  const names = {};
  for (const p of list) for (const k of [p.a, p.b]) if (titles[k]) names[k] = String(titles[k]).slice(0, 200);
  const sig = JSON.stringify([list, names]);
  if (lastWritten.get(file) === sig) return false;
  try {
    if (list.length) {
      fs.mkdirSync(dir, { recursive: true });
      writeAtomic(file, JSON.stringify({ v: 1, at: now, pairs: list, titles: names }) + '\n');
    } else {
      try { fs.unlinkSync(file); } catch (_) { /* none */ }
    }
  } catch (_) { return false; }
  lastWritten.set(file, sig);
  /* The files of places gone. */
  try {
    for (const n of fs.readdirSync(dir)) {
      if (!NAME.test(n) || n === ownName()) continue;
      const f = path.join(dir, n);
      try { if (now - fs.statSync(f).mtimeMs > LEFT_MS) fs.unlinkSync(f); } catch (_) { /* gone */ }
    }
  } catch (_) { /* no folder */ }
  return true;
}

/* file -> { stamp, data } */
const cache = new Map();
function filesOf(dir) {
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => NAME.test(n)); } catch (_) { names = []; }
  const out = [];
  for (const n of names) {
    const f = path.join(dir, n);
    let st = null;
    try { st = fs.statSync(f); } catch (_) { st = null; }
    if (!st || !st.isFile() || st.size > MAX_BYTES) continue;
    const stamp = `${st.mtimeMs}:${st.size}`, had = cache.get(f);
    if (had && had.stamp === stamp) { out.push(had.data); continue; }
    let data = null;
    try { data = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { data = null; }
    if (!data || !Array.isArray(data.pairs)) continue;
    cache.set(f, { stamp, data });
    out.push(data);
  }
  for (const f of [...cache.keys()]) if (path.dirname(f) === dir && !names.includes(path.basename(f))) cache.delete(f);
  return out;
}

const fresh = (t, now) => now - (Number(t) || 0) < RECENT_MS;
const pathsOf = (list, now) => (Array.isArray(list) ? list : []).filter((e) => Array.isArray(e) && typeof e[0] === 'string' && fresh(e[1], now)).map((e) => e[0]);

function read(dir, now = Date.now()) {
  const out = {};
  if (!dir) return out;
  const best = new Map(), titles = {};
  for (const data of filesOf(dir)) {
    Object.assign(titles, data.titles && typeof data.titles === 'object' ? data.titles : {});
    for (const p of data.pairs) {
      if (!p || typeof p.a !== 'string' || typeof p.b !== 'string') continue;
      const id = [p.kind, ...[p.a, p.b].sort()].join('\n'), had = best.get(id);
      if (!had || (Number(p.at) || 0) > (Number(had.at) || 0)) best.set(id, p);
    }
  }
  const add = (key, mark) => { (out[key] || (out[key] = [])).push(mark); };
  for (const p of best.values()) {
    const active = p.active || {};
    if (!fresh(active[p.a], now) || !fresh(active[p.b], now)) continue;
    const trees = p.trees || {};
    const where = (k) => ({ root: String((trees[k] || {}).root || ''), branch: String((trees[k] || {}).branch || '') });
    if (p.kind === 'branch') {
      const files = (Array.isArray(p.files) ? p.files : []).filter((x) => typeof x === 'string');
      if (!files.length) continue;
      const n = Math.max(files.length, Number(p.n) || 0);
      add(p.a, { key: p.b, kind: 'branch', files: files.slice(0, MAX_SHOWN), n, both: true, ...where(p.b) });
      add(p.b, { key: p.a, kind: 'branch', files: files.slice(0, MAX_SHOWN), n, both: true, ...where(p.a) });
      continue;
    }
    if (p.kind !== 'tree') continue;
    const touched = p.touched || {};
    const a = pathsOf(touched[p.a], now), b = pathsOf(touched[p.b], now);
    if (!a.length || !b.length) continue;
    const common = a.filter((x) => b.includes(x)).sort();
    const mark = (theirs) => (common.length ? { files: common.slice(0, MAX_SHOWN), n: common.length, both: true }
      : { files: theirs.slice().sort().slice(0, MAX_SHOWN), n: theirs.length, both: false });
    add(p.a, { key: p.b, kind: 'tree', ...where(p.b), ...mark(b) });
    add(p.b, { key: p.a, kind: 'tree', ...where(p.a), ...mark(a) });
  }
  for (const list of Object.values(out)) {
    for (const m of list) m.title = String(titles[m.key] || '');
    list.sort((x, y) => (x.kind === y.kind ? 0 : x.kind === 'tree' ? -1 : 1) || x.title.localeCompare(y.title) || (x.key < y.key ? -1 : 1));
  }
  return out;
}

module.exports = { write, read, ownName, NAME, PREFIX, MAX_KEPT, MAX_SHOWN, LEFT_MS };
