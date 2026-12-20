// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Splits work into shards of about equal expected time: the parts of test/check.js, the steps of the chat window test
 * (test/vscode/chat/lib/shards.js). An item is { id, seconds, order, needs }: its expected time, its place in the run
 * order, and the ids of the items it needs, which run in its shard before it. Items go in from the one that costs most
 * with what it needs to the one that costs least, each into the shard where it ends soonest, the first such shard on a
 * tie; an item already in a shard, put there with an item that needs it, is not put in again. So an item needed by
 * items of two shards runs, and counts, in both. Each shard keeps the run order, and the shards are ordered by their
 * first items, the empty ones last; the same items always give the same shards.
 *
 * Also what the window tests share around their splits: the records of step times they write (record(), found by
 * findRecords() and read by readRecords()), the clock that times their steps, and the --shard <index>/<count> they take.
 * A record names its kind, one of KINDS, so that the two window tests can keep theirs in one folder: each reads its own
 * and passes over the other's without a word.
 */
const fs = require('fs');
const path = require('path');

/* The kinds of record of step times, by the window test that writes it. */
const KINDS = Object.freeze({ chat: 'agent-tower-chat-step-times', core: 'agent-tower-core-step-times' });

/* The ids `id` needs, followed through, in `byId`. */
function needed(id, byId, seen = new Set()) {
  for (const d of (byId.get(id) || {}).needs || []) {
    if (seen.has(d) || !byId.has(d)) continue;
    seen.add(d);
    needed(d, byId, seen);
  }
  return seen;
}

/** `items` in `count` shards: [{ ids, seconds }], ids in run order. */
function pack(items, count) {
  const byId = new Map(items.map((x) => [x.id, x]));
  const withNeeds = new Map(items.map((x) => [x.id, [x.id, ...needed(x.id, byId)]]));
  const cost = (ids, have) => ids.reduce((s, id) => s + (have && have.has(id) ? 0 : byId.get(id).seconds), 0);
  const shards = Array.from({ length: Math.max(1, count) }, () => ({ ids: new Set(), seconds: 0 }));
  const placed = new Set();
  const order = [...items].sort((a, b) => cost(withNeeds.get(b.id)) - cost(withNeeds.get(a.id)) || a.order - b.order);
  for (const x of order) {
    if (placed.has(x.id)) continue;
    const ids = withNeeds.get(x.id);
    let best = 0, end = Infinity;
    shards.forEach((s, i) => { const e = s.seconds + cost(ids, s.ids); if (e < end) { best = i; end = e; } });
    for (const id of ids) { shards[best].ids.add(id); placed.add(id); }
    shards[best].seconds = end;
  }
  const orderOf = (id) => byId.get(id).order;
  const out = shards.map((s) => ({ ids: [...s.ids].sort((a, b) => orderOf(a) - orderOf(b)), seconds: s.seconds }));
  const first = (s) => s.ids.map(orderOf);
  return out.map((s, i) => ({ s, i })).sort((a, b) => {
    const x = first(a.s), y = first(b.s);
    if (!x.length || !y.length) return (x.length ? 0 : 1) - (y.length ? 0 : 1) || a.i - b.i;
    for (let k = 0; k < Math.min(x.length, y.length); k++) if (x[k] !== y[k]) return x[k] - y[k];
    return x.length - y.length || a.i - b.i;
  }).map((e) => e.s);
}

const longest = (shards) => shards.reduce((m, s) => Math.max(m, s.seconds), 0);

/** The least count, up to `most`, whose longest shard is expected within `limit` seconds: { count, shards }. When no
    count fits, the least whose longest shard is no longer than with `most` shards, which is as short as it gets. */
function fewest(items, limit, most = items.length) {
  const top = Math.max(1, most);
  let floor = null;
  for (let n = 1; n <= top; n++) {
    const shards = pack(items, n);
    if (longest(shards) <= limit) return { count: n, shards };
  }
  floor = longest(pack(items, top));
  for (let n = 1; n <= top; n++) {
    const shards = pack(items, n);
    if (longest(shards) <= floor) return { count: n, shards };
  }
  return { count: top, shards: pack(items, top) };
}

/** The median of `values`, 0 for none. */
function median(values) {
  const v = [...values].sort((a, b) => a - b);
  if (!v.length) return 0;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** A time in seconds as a run's lines say it: `about 42 s`, or `about 12.5 min` from a minute on. */
function about(seconds) {
  return seconds < 60 ? `about ${Math.round(seconds)} s` : `about ${(Math.round(seconds / 6) / 10).toFixed(1)} min`;
}

/** `text`, as --shard takes it: { index, count }. */
function parse(text) {
  const m = /^\s*([1-9]\d*)\/([1-9]\d*)\s*$/.exec(String(text || ''));
  if (!m || Number(m[1]) > Number(m[2])) throw new Error(`--shard takes <index>/<count>, an index from 1 to the count, not ${JSON.stringify(String(text || ''))}`);
  return { index: Number(m[1]), count: Number(m[2]) };
}

/** A record of `kind` (a value of KINDS) of the times in `steps` (seconds by step name), with `more` after its fields. */
function record({ kind, steps, platform = process.platform, arch = process.arch, run = '', vscode = '', at = new Date().toISOString(), more = {} }) {
  return { kind, at, platform, arch, run: run || 'steps', vscode, steps, ...more };
}

/** The files named `name` at `paths`: a file given is taken whatever its name, a folder is searched down to 8 levels
    but not into the folders named in `skip`; in the order given, each folder's entries by name. */
function findRecords(paths, { name, skip = new Set() }) {
  const files = [];
  const walk = (p, depth, given) => {
    let st;
    try { st = fs.statSync(p); } catch (_) { return; }
    if (st.isFile()) { if (given || path.basename(p) === name) files.push(p); return; }
    if (!st.isDirectory() || depth > 8) return;
    let list = [];
    try { list = fs.readdirSync(p, { withFileTypes: true }); } catch (_) { return; }
    for (const e of list.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      if (e.isDirectory() && skip.has(e.name)) continue;
      if (e.isDirectory() || e.name === name) walk(path.join(p, e.name), depth + 1, false);
    }
  };
  for (const p of paths) if (p) walk(path.resolve(p), 0, true);
  return files;
}

/** The records of `kind` in `files`: { read: [{ file, at, platform, run, steps, record }], skipped: [{ file, why }] },
    `read` in the order of `files`. A record of another of KINDS is passed over and not said; any other file is skipped. */
function readRecords(files, { kind }) {
  const others = new Set(Object.values(KINDS).filter((k) => k !== kind));
  const read = [], skipped = [];
  for (const file of files) {
    let r;
    try { r = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { skipped.push({ file, why: e.message }); continue; }
    if (r && others.has(r.kind)) continue;
    if (!r || r.kind !== kind || !r.steps || typeof r.steps !== 'object') { skipped.push({ file, why: 'it is not a record of step times' }); continue; }
    read.push({ file, at: String(r.at || ''), platform: String(r.platform || ''), run: String(r.run || ''), steps: r.steps, record: r });
  }
  return { read, skipped };
}

/** Each step's time in `records`, read in the order given, so the latest of them last wins: seconds by step name. */
function latest(records) {
  const steps = {};
  for (const r of records) for (const [k, v] of Object.entries(r.steps)) if (typeof v === 'number' && v >= 0) steps[k] = v;
  return steps;
}

/** `records` oldest first, by the time each was written. */
const byTime = (records) => [...records].sort((a, b) => a.at.localeCompare(b.at));

/** The time of each step: start() a step as it begins, which ends the one before, and stop() at the end. outside()
    is the time since the clock was made that no step had, up to `now`. */
function clock(made = Date.now()) {
  const steps = {};
  let at = null, since = 0;
  const stop = (now = Date.now()) => {
    if (at === null) return;
    steps[at] = Math.round((steps[at] || 0) * 1000 + (now - since)) / 1000;
    at = null;
  };
  const start = (name, now = Date.now()) => { stop(now); at = name; since = now; };
  const outside = (now = Date.now()) => {
    const timed = Object.values(steps).reduce((s, v) => s + v, 0) * 1000 + (at === null ? 0 : now - since);
    return Math.max(0, Math.round(now - made - timed) / 1000);
  };
  return { start, stop, outside, steps: () => ({ ...steps }) };
}

/** A regular expression that names exactly the steps `names`, as AGENT_TOWER_UI_STEPS and AGENT_TOWER_CHAT_UI_STEPS
    take it; for none, one that names no step (an empty one would name every step). */
function exact(names) {
  const list = [...names];
  return list.length ? `^(${list.map((n) => String(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})$` : '^$';
}

/**
 * The segment named `name` of the plan of a whole run in `file` (test/vscode/full-plan.js), for the window test `runner`
 * ('chat' or 'core'): { name, pattern, args, alone }, `pattern` the regular expression of its steps ('' for every step),
 * `args` the options it runs with, and `alone` whether it runs one step alone for a run that failed it (a plan of
 * full-plan.js --reruns-from), so that the run does not run its failed step alone once more. Throws, saying why, for a
 * file that is not such a plan, a name it does not have, or a segment of the other window test.
 */
function segmentOf(file, name, runner) {
  let p;
  try { p = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(`--plan-file ${file} cannot be read: ${e.message}`); }
  if (!p || p.kind !== 'agent-tower-full-plan' || !Array.isArray(p.segments)) throw new Error(`--plan-file ${file} is not a plan of test/vscode/full-plan.js`);
  const s = p.segments.find((x) => x && x.name === name);
  if (!s) throw new Error(`the plan ${file} has no segment ${JSON.stringify(name)}; it has ${p.segments.map((x) => x.name).join(', ')}`);
  if (s.runner !== runner) throw new Error(`segment ${name} of ${file} is one of the ${s.runner} window test, not of the ${runner} one`);
  return { name, pattern: String(s.pattern || ''), args: Array.isArray(s.args) ? s.args.map(String) : [], alone: s.alone === true };
}

/* The step filter each window test reads from the environment, and the chat window test's options that make a run of
   their own. A segment sets the filter itself and brings such an option itself, so either one given beside it would
   name, on the command line, steps the run does not take. */
const STEPS_VAR = { chat: 'AGENT_TOWER_CHAT_UI_STEPS', core: 'AGENT_TOWER_UI_STEPS' };
const OWN_RUN = { chat: ['--restricted', '--steward', '--title-order'], core: [] };

/**
 * `argv` with --plan-file <file> --segment <name> put in the place of the segment's options, and the segment, or null
 * when `argv` names none. Both or neither must be there, and neither the step filter of `runner` in `env` nor a run
 * option the segment does not bring is taken beside them.
 */
function withSegment(argv, runner, env = process.env) {
  const at = (k) => argv.indexOf(k);
  const fileAt = at('--plan-file'), nameAt = at('--segment');
  if (fileAt < 0 && nameAt < 0) return { argv: [...argv], segment: null };
  if (fileAt < 0 || nameAt < 0 || !argv[fileAt + 1] || !argv[nameAt + 1]) throw new Error('--segment <name> takes its plan from --plan-file <file>: give both');
  const segment = segmentOf(argv[fileAt + 1], argv[nameAt + 1], runner);
  const rest = argv.filter((_, i) => i !== fileAt && i !== fileAt + 1 && i !== nameAt && i !== nameAt + 1);
  const name = STEPS_VAR[runner];
  if (name && env[name]) {
    throw new Error(`--segment ${segment.name} sets ${name} itself, and ${name} is set beside it: that filter would be read from the command line `
      + `as this run's, not the steps the run takes. Unset it, or give the steps in ${name} without --segment`);
  }
  const own = (OWN_RUN[runner] || []).find((o) => rest.includes(o) && !segment.args.includes(o));
  if (own) {
    throw new Error(`--segment ${segment.name} does not bring ${own}, and ${own} is given beside it: that option would be read from the command line `
      + `as this run's, not the steps the run takes. Drop it, or name the segment of the plan that runs with it`);
  }
  return { argv: [...rest, ...segment.args.filter((a) => !rest.includes(a))], segment };
}

module.exports = { pack, fewest, median, longest, about, KINDS, parse, record, findRecords, readRecords, latest, byTime, clock, exact, segmentOf, withSegment };
