// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a CPU profile the long run keeps (test/longhaul/run.js) says about where the time went, for its report. A
 * profile is the `profile` Profiler.stop of the DevTools protocol answers: { nodes: [{ id, callFrame: { functionName,
 * url, lineNumber, columnNumber }, children }], startTime, endTime, samples, timeDeltas }, times in microseconds. A
 * sample's time is the time until the next sample (the last one's until endTime), as DevTools counts it.
 *
 *   summarize(profile, { resolve })
 *                            { ms, functions: [{ key, self, total }] }: the profile's length and, for each function
 *                            (its name, file and line: key()), the milliseconds of the samples it was running in (self)
 *                            and of those it was on the stack in (total, a sample counted once however many times the
 *                            function is on its stack), heaviest self first. V8's own entries keep their names:
 *                            (idle), (program), (garbage collector). resolve(callFrame), when given, names a frame of a
 *                            bundle by the place it came from ({ name, file, line } or null; resolver() makes one)
 *   resolver(maps)           resolve() from source maps: [{ bundle, dir, map }], `bundle` the bundle's file name
 *                            (page.js), `dir` its folder from the extension's (chat/bundle), `map` the parsed map
 *   compare(a, b, n)         rows for the functions among the n heaviest of a or b by self time or by total time:
 *                            [{ key, a: { self, total }, b: { self, total } }], each as a share of a core over its
 *                            profile's length (100 is one core all the time), heaviest self in b first
 *   key(callFrame)           "name file:line", the file as label() gives it
 *   label(url)               a script's file as the report gives it: from the folder of the installed extension or of
 *                            the repository on, else the last three parts of its path
 */

const path = require('path');
const SM = require('./sourcemap');

/* The last part of a path that says which script it is, its query and fragment left out. */
function label(url) {
  const u = String(url || '').replace(/^file:\/\//, '').replace(/[?#].*$/, '');
  if (!u) return '';
  const ext = /\/extensions\/[^/]+\/(.*)$/.exec(u);
  if (ext) return ext[1];
  const repo = /\/agent-tower\/(.*)$/.exec(u);
  if (repo) return repo[1];
  return u.split('/').slice(-3).join('/');
}

function key(cf) {
  const c = cf || {};
  const name = c.functionName || '(anonymous)';
  if (!c.url) return name;
  return `${name} ${label(c.url)}:${(Number(c.lineNumber) || 0) + 1}`;
}

function resolver(maps) {
  const by = new Map((Array.isArray(maps) ? maps : []).map((m) => [m.bundle, { dir: m.dir || '', at: SM.create(m.map).at }]));
  return (cf) => {
    const m = /\/([^/?#]+)(?:[?#].*)?$/.exec(String((cf && cf.url) || ''));
    const b = m ? by.get(m[1]) : null;
    if (!b) return null;
    const r = b.at(Number(cf.lineNumber) || 0, Number(cf.columnNumber) || 0);
    if (!r || !r.source) return null;
    return { name: r.name, file: path.posix.normalize(path.posix.join(b.dir, r.source)), line: r.line };
  };
}

function summarize(profile, { resolve = null } = {}) {
  const p = profile || {};
  const nodes = Array.isArray(p.nodes) ? p.nodes : [];
  const samples = Array.isArray(p.samples) ? p.samples : [];
  const deltas = Array.isArray(p.timeDeltas) ? p.timeDeltas : [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const parent = new Map();
  for (const n of nodes) for (const c of n.children || []) parent.set(c, n.id);
  /* A frame of a bundle is named by its source's place, with the source's name for it where the map has one. */
  const keyOf = (cf) => {
    const r = resolve && cf && cf.url ? resolve(cf) : null;
    return r ? `${r.name || cf.functionName || '(anonymous)'} ${r.file}:${r.line + 1}` : key(cf);
  };
  const keys = new Map(nodes.map((n) => [n.id, keyOf(n.callFrame)]));
  /* The functions on the stack of each leaf, each once, the root left out. */
  const stacks = new Map();
  const stackOf = (id) => {
    if (stacks.has(id)) return stacks.get(id);
    const out = new Set();
    for (let x = id; x !== undefined && byId.has(x); x = parent.get(x)) if (parent.has(x)) out.add(keys.get(x));
    const list = [...out];
    stacks.set(id, list);
    return list;
  };
  const self = new Map(), total = new Map();
  let t = Number(p.startTime) || 0;
  const times = samples.map((_, i) => (t += Number(deltas[i]) || 0));
  const end = Number(p.endTime) || (times.length ? times[times.length - 1] : 0);
  for (let i = 0; i < samples.length; i++) {
    const us = Math.max(0, (i + 1 < times.length ? times[i + 1] : end) - times[i]);
    const leaf = samples[i];
    if (!byId.has(leaf)) continue;
    const k = keys.get(leaf);
    self.set(k, (self.get(k) || 0) + us);
    for (const s of stackOf(leaf)) total.set(s, (total.get(s) || 0) + us);
  }
  const ms = Math.max(0, end - (Number(p.startTime) || 0)) / 1000;
  const functions = [...new Set([...self.keys(), ...total.keys()])]
    .map((k) => ({ key: k, self: (self.get(k) || 0) / 1000, total: (total.get(k) || 0) / 1000 }))
    .sort((x, y) => y.self - x.self || y.total - x.total);
  return { ms, functions };
}

const share = (ms, of) => (of > 0 ? Math.round((ms / of) * 100 * 100) / 100 : null);

function compare(a, b, n = 15) {
  const sa = a && a.functions ? a : summarize(a);
  const sb = b && b.functions ? b : summarize(b);
  const top = (s, f) => s.functions.slice().sort((x, y) => y[f] - x[f]).slice(0, n).map((x) => x.key);
  const names = [...new Set([...top(sb, 'self'), ...top(sa, 'self'), ...top(sb, 'total'), ...top(sa, 'total')])];
  const find = (s, k) => s.functions.find((x) => x.key === k) || { self: 0, total: 0 };
  return names.map((k) => {
    const x = find(sa, k), y = find(sb, k);
    return { key: k, a: { self: share(x.self, sa.ms), total: share(x.total, sa.ms) }, b: { self: share(y.self, sb.ms), total: share(y.total, sb.ms) } };
  }).sort((x, y) => (y.b.self || 0) - (x.b.self || 0) || (y.b.total || 0) - (x.b.total || 0));
}

module.exports = { summarize, compare, resolver, key, label };
