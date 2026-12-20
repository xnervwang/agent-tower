// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Splits the steps of the chat window test (run.js) over shards, one window each, which run.js takes with --shard
 * <index>/<count>. The split goes by the time each step took in the latest records of earlier runs: run.js writes one,
 * step-times.json, into its results folder as each step ends, and --shard-times names the files or folders to read
 * them from (folders are searched, but not their rerun/ folders, whose steps ran alone). A record of this system is
 * read before one of another, the latest last, so each step has the time it took most lately; a step no record has
 * counts at the median of those it has. Steps go in from the longest with the steps it needs (lib/steps.js NEEDS, and
 * the base step) into the shard that ends soonest (test/lib/shards.js), so a step longer than a shard's share has a
 * shard of its own. With no record the steps are split by STATIC, the patterns of step names the three-system runs
 * were split by, one row a shard when there are as many shards as rows, and otherwise whole rows packed by their
 * number of steps. A run with an option of its own (--restricted, --steward, --title-order) is one step, which the
 * first shard takes. The same records and steps always give the same split, on every machine of a run.
 */
const fs = require('fs');
const path = require('path');
const { pack, fewest: fewestOf, median, longest, about } = require('../../../lib/shards');
const { NEEDS, BASE } = require('./steps');

const RECORD = 'step-times.json';
const KIND = 'agent-tower-chat-step-times';
/* The split by step names, from before step times were recorded: each step is in the first row that matches it. */
const STATIC = ['^cx-[a-f]', '^cx-[g-q]', '^cx-[r-z]', '^claude-[a-c]', '^claude-[d-f]', '^claude-[g-l]', '^claude-[m-o]', '^claude-[p-r]',
  '^claude-[s-z]', '^(t3-|t4-)', '^(?!cx-|claude-|t3-|t4-)[a-e]', '^(?!cx-|claude-|t3-|t4-)[f-n]', '^(?!cx-|claude-|t3-|t4-)[o-r]',
  '^(?!cx-|claude-|t3-|t4-)[s-z]'];
/* Folders of a results folder that hold no record of the run's own steps. */
const SKIP = new Set(['rerun', 'node_modules', '.git', 'shots', 'failures', 'vscode-logs', 'xdg']);

/** `text`, as --shard takes it: { index, count }. */
function parse(text) {
  const m = /^\s*([1-9]\d*)\/([1-9]\d*)\s*$/.exec(String(text || ''));
  if (!m || Number(m[1]) > Number(m[2])) throw new Error(`--shard takes <index>/<count>, an index from 1 to the count, not ${JSON.stringify(String(text || ''))}`);
  return { index: Number(m[1]), count: Number(m[2]) };
}

/** A record of the times in `steps` (seconds by step name), as run.js writes it. */
function record({ steps, platform = process.platform, arch = process.arch, run = '', vscode = '', at = new Date().toISOString() }) {
  return { kind: KIND, at, platform, arch, run: run || 'steps', vscode, steps };
}

/** The step times of the records at `paths` (files, or folders to search): { steps, records, skipped }, `records`
    the ones read, oldest first, and `skipped` each file that is not a record, with why. */
function readTimes(paths, { platform = process.platform } = {}) {
  const files = [];
  const walk = (p, depth, given) => {
    let st;
    try { st = fs.statSync(p); } catch (_) { return; }
    if (st.isFile()) { if (given || path.basename(p) === RECORD) files.push(p); return; }
    if (!st.isDirectory() || depth > 8) return;
    let list = [];
    try { list = fs.readdirSync(p, { withFileTypes: true }); } catch (_) { return; }
    for (const e of list.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      if (e.isDirectory() && SKIP.has(e.name)) continue;
      if (e.isDirectory() || e.name === RECORD) walk(path.join(p, e.name), depth + 1, false);
    }
  };
  for (const p of paths) if (p) walk(path.resolve(p), 0, true);
  const read = [], skipped = [];
  for (const file of files) {
    let r;
    try { r = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { skipped.push({ file, why: e.message }); continue; }
    if (!r || r.kind !== KIND || !r.steps || typeof r.steps !== 'object') { skipped.push({ file, why: 'it is not a record of step times' }); continue; }
    read.push({ file, at: String(r.at || ''), platform: String(r.platform || ''), steps: r.steps });
  }
  const own = read.filter((r) => r.platform === platform);
  const used = [...(own.length ? own : read)].sort((a, b) => a.at.localeCompare(b.at));
  const steps = {};
  for (const r of used) for (const [k, v] of Object.entries(r.steps)) if (typeof v === 'number' && v >= 0) steps[k] = v;
  return { steps, records: used.map(({ file, at, platform: p }) => ({ file, at, platform: p })), skipped };
}

/* `names` with every step they need, followed through, and the base step when there is any: in their order. */
function expand(names) {
  const out = new Set();
  const add = (x) => { if (out.has(x) || !(x in NEEDS)) return; out.add(x); for (const y of NEEDS[x]) add(y); };
  for (const x of names) add(x);
  if (out.size) for (const x of BASE) add(x);
  return Object.keys(NEEDS).filter((x) => out.has(x));
}

/* The steps of the plan: those of `subset` (a Set, or null for all of them), in their order. */
const namesOf = (subset) => Object.keys(NEEDS).filter((n) => !subset || subset.has(n));

/* The steps as items of test/lib/shards.js, each needing what lib/steps.js says and the base step. */
function itemsOf(names, times) {
  const have = names.filter((n) => typeof times[n] === 'number' && times[n] >= 0);
  const mid = median(have.map((n) => times[n]));
  const items = names.map((id, order) => ({ id, order, seconds: have.includes(id) ? times[id] : mid,
    needs: [...(NEEDS[id] || []), ...BASE.filter((b) => b !== id)] }));
  return { items, mid, estimated: names.filter((n) => !have.includes(n)) };
}

/**
 * The split of the steps of `subset` (a Set of names, or null for every step) into `count` shards, by `times` (seconds
 * by step name, or null for none). `run` is the run with an option of its own, or ''. { count, total, from ('times',
 * 'static' or 'run'), shards: [{ steps, seconds }], estimated, median, rows }: each shard's steps are all it runs, the
 * steps they need among them, and its `seconds` its expected time, or with no record its number of steps.
 */
function plan({ count, times = null, subset = null, run = '' }) {
  if (run) {
    const takes = !subset || subset.has(run);
    return { count, total: 1, from: 'run', run, estimated: [], median: 0, rows: 0,
      shards: Array.from({ length: count }, (_, i) => ({ steps: !i && takes ? [run] : [], seconds: !i && takes && times && typeof times[run] === 'number' ? times[run] : 0 })) };
  }
  const names = namesOf(subset);
  if (times && names.some((n) => typeof times[n] === 'number' && times[n] >= 0)) {
    const { items, mid, estimated } = itemsOf(names, times);
    return { count, total: names.length, from: 'times', estimated, median: mid, rows: 0,
      shards: pack(items, count).map((s) => ({ steps: s.ids, seconds: s.seconds })) };
  }
  const rows = STATIC.map((p) => ({ re: new RegExp(p), steps: [] }));
  const others = [];
  for (const n of names) {
    const row = rows.find((r) => r.re.test(n));
    (row ? row.steps : others).push(n);
  }
  if (others.length) rows.push({ steps: others });
  const filled = rows.filter((r) => r.steps.length);
  const items = filled.map((r, k) => ({ id: String(k), order: names.indexOf(r.steps[0]), seconds: r.steps.length, needs: [] }));
  const shards = pack(items, count).map((s) => ({ steps: expand(s.ids.flatMap((k) => filled[Number(k)].steps)), seconds: s.seconds }));
  return { count, total: names.length, from: 'static', estimated: [], median: 0, rows: filled.length, shards };
}

/** The steps shard `index` (from 1) of `p` runs, in their order. */
function pick(p, index) {
  return new Set((p.shards[index - 1] || { steps: [] }).steps);
}

/** The least number of shards up to `most` whose longest is expected within `limit` seconds, by `times`, and its split:
    { count, plan }. When none is, the least whose longest is as short as it gets. */
function fewest({ limit, times, subset = null, run = '', most = 0 }) {
  if (run) return { count: 1, plan: plan({ count: 1, times, subset, run }) };
  const names = namesOf(subset);
  const { items } = itemsOf(names, times || {});
  const { count } = fewestOf(items, limit, most || items.length);
  return { count, plan: plan({ count, times, subset }) };
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The lines that say `p`: one line on how it was made, then one per shard, `index` (from 1) marked as this run's.
    `read` is what readTimes() gave, to name the records. */
function describe(p, { index = 0, read = null } = {}) {
  let head;
  if (p.from === 'run') head = `${plural(p.count, 'shard')} of the ${p.run} run, one step, which the first shard takes`;
  else if (p.from === 'static') {
    head = `${plural(p.count, 'shard')} of ${plural(p.total, 'step')}, by the static table of step names: no record of step times`;
    if (p.count > p.rows) head += `; only ${plural(p.rows, 'shard')} can have steps, a row of it each`;
  } else {
    const records = read ? read.records : [];
    const latest = records.length ? records[records.length - 1] : null;
    head = `${plural(p.count, 'shard')} of ${plural(p.total, 'step')}, from the step times of ${plural(records.length, 'record')}`
      + `${latest ? ` (${latest.platform || 'a system not named'}, the latest at ${latest.at || 'a time not named'})` : ''}`;
    if (p.estimated.length) head += `; ${plural(p.estimated.length, 'step')} not in them counted at the median, ${Math.round(p.median * 10) / 10} s`;
  }
  if (read && read.skipped.length) head += `; not read: ${read.skipped.map((s) => `${s.file} (${s.why})`).join(', ')}`;
  const lines = [head];
  p.shards.forEach((s, i) => {
    const size = p.from === 'times' || (p.from === 'run' && s.seconds) ? `, ${about(s.seconds)}` : '';
    lines.push(`  shard ${i + 1}/${p.count}${i + 1 === index ? ' (this run)' : ''}: ${plural(s.steps.length, 'step')}${size}${s.steps.length ? `: ${s.steps.join(' ')}` : ''}`);
  });
  return lines;
}

/** The time of each step: start() a step as it begins, which ends the one before, and stop() at the end. */
function clock() {
  const steps = {};
  let at = null, since = 0;
  const stop = (now = Date.now()) => {
    if (at === null) return;
    steps[at] = Math.round((steps[at] || 0) * 1000 + (now - since)) / 1000;
    at = null;
  };
  const start = (name, now = Date.now()) => { stop(now); at = name; since = now; };
  return { start, stop, steps: () => ({ ...steps }) };
}

module.exports = { RECORD, STATIC, parse, record, readTimes, plan, pick, fewest, describe, clock, longest };
