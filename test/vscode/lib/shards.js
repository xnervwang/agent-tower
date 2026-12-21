// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Splits the steps of the core window test (their files in steps/) over shards, one run of run.js each, which run.js
 * takes with --shard <index>/<count>. ui.js times each step from its start to its end and writes the times into
 * <out>/step-times.json as each step ends: a record of test/lib/shards.js's core kind, which also keeps `outside`, the
 * time of the window stage that no step had (opening and closing its windows, mostly). --shard-times names the files or
 * folders to read records from, searched as the chat window test's are (test/vscode/chat/lib/shards.js), and a record
 * of the chat window test found there is passed over. A record of this system is taken before one of another, and one
 * of a --look run only for a --look run, unless there is no other; of those, the latest last, so each step has the time
 * it took most lately. A step no record has counts at the median of those it has. The steps go in from the longest with
 * the steps it needs (the needs of its file, lib/steps.js table(), followed through) into the shard that ends soonest
 * (test/lib/shards.js), so a step needed in two shards runs in both. With no record every step counts the same, and the
 * steps are split by their number. The same records and steps always give the same split, on every machine of a run.
 */
const path = require('path');
const common = require('../../lib/shards');
const steps = require('./steps');

const RECORD = 'step-times.json';
const KIND = common.KINDS.core;
const UI = path.join(__dirname, '..', 'ui.js');
/* Folders of a results folder that hold no record of the run's own steps. */
const SKIP = new Set(['rerun', 'node_modules', '.git', 'shots', 'failures', 'state', 'logs', 'vscode-logs', 'xdg']);

/** The steps of the window test whose files are in `dir` (steps/), in their order, and the steps each needs: { names, needs }. */
function table(dir = steps.DIR) {
  return steps.table(dir);
}

/** A record of the times in `steps` (seconds by step name) and of `outside`, as ui.js writes it; `look` for a --look run. */
function record({ steps: times, outside = 0, look = false, platform = process.platform, arch = process.arch, vscode = '', at = new Date().toISOString() }) {
  return common.record({ kind: KIND, steps: times, platform, arch, run: look ? 'look' : 'steps', vscode, at, more: { outside } });
}

/** The step times of the records at `paths` (files, or folders to search): { steps, outside, records, skipped }.
    `outside` is that of the latest record used, or null when none says it; `records` the ones used, oldest first. */
function readTimes(paths, { platform = process.platform, look = false } = {}) {
  const { read, skipped } = common.readRecords(common.findRecords(paths, { name: RECORD, skip: SKIP }), { kind: KIND });
  const run = look ? 'look' : 'steps';
  const same = read.filter((r) => r.run === run);
  const pool = same.length ? same : read;
  const own = pool.filter((r) => r.platform === platform);
  const used = common.byTime(own.length ? own : pool);
  const outs = used.map((r) => r.record.outside).filter((v) => typeof v === 'number' && v >= 0);
  return { steps: common.latest(used), outside: outs.length ? outs[outs.length - 1] : null,
    records: used.map(({ file, at, platform: p, run: r }) => ({ file, at, platform: p, run: r })), skipped };
}

/* The steps of `t` that `subset` (a Set, or null for all of them) has, as items of test/lib/shards.js: by `times`
   when it has any of them, the others at the median, and otherwise one each. */
function itemsOf(t, subset, times) {
  const names = t.names.filter((n) => !subset || subset.has(n));
  const have = times ? names.filter((n) => typeof times[n] === 'number' && times[n] >= 0) : [];
  const mid = have.length ? common.median(have.map((n) => times[n])) : 0;
  const items = names.map((id, order) => ({ id, order, seconds: !have.length ? 1 : have.includes(id) ? times[id] : mid, needs: t.needs[id] || [] }));
  return { names, items, from: have.length ? 'times' : 'count', mid, estimated: have.length ? names.filter((n) => !have.includes(n)) : [] };
}

/**
 * The split of the steps of `subset` (a Set of names, or null for every step of `t`) into `count` shards, by `times`
 * (seconds by step name, or null for none). { count, total, from ('times' or 'count'), shards: [{ steps, seconds }],
 * estimated, median }: each shard's steps are all it runs, the steps they need among them, and its `seconds` its
 * expected time, or with no record its number of steps.
 */
function plan({ count, times = null, subset = null, t = table() }) {
  const { names, items, from, mid, estimated } = itemsOf(t, subset, times);
  return { count, total: names.length, from, estimated, median: mid,
    shards: common.pack(items, count).map((s) => ({ steps: s.ids, seconds: s.seconds })) };
}

/** The steps shard `index` (from 1) of `p` runs. */
function pick(p, index) {
  return new Set((p.shards[index - 1] || { steps: [] }).steps);
}

/** The least number of shards up to `most` whose longest, with `outside` added to each, is expected within `limit`
    seconds, and its split: { count, plan }. When none is, the least whose longest is as short as it gets. */
function fewest({ limit, times, subset = null, t = table(), outside = 0, most = 0 }) {
  const { items } = itemsOf(t, subset, times);
  const { count } = common.fewest(items, limit - (outside || 0), most || items.length);
  return { count, plan: plan({ count, times, subset, t }) };
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The lines that say `p`: one on how it was made, then one per shard, `index` (from 1) marked as this run's. `read`
    is what readTimes() gave, to name the records. */
function describe(p, { index = 0, read = null } = {}) {
  let head;
  if (p.from === 'count') head = `${plural(p.count, 'shard')} of ${plural(p.total, 'step')}, by their number: no record of step times`;
  else {
    const records = read ? read.records : [];
    const latestOne = records.length ? records[records.length - 1] : null;
    head = `${plural(p.count, 'shard')} of ${plural(p.total, 'step')}, from the step times of ${plural(records.length, 'record')}`
      + `${latestOne ? ` (${latestOne.platform || 'a system not named'}, the latest at ${latestOne.at || 'a time not named'})` : ''}`;
    if (p.estimated.length) head += `; ${plural(p.estimated.length, 'step')} not in them counted at the median, ${Math.round(p.median * 10) / 10} s`;
    if (read && typeof read.outside === 'number') head += `; outside the steps, ${common.about(read.outside)} a run`;
  }
  if (read && read.skipped.length) head += `; not read: ${read.skipped.map((s) => `${s.file} (${s.why})`).join(', ')}`;
  const lines = [head];
  p.shards.forEach((s, i) => {
    const size = p.from === 'times' ? `, ${common.about(s.seconds)}` : '';
    lines.push(`  shard ${i + 1}/${p.count}${i + 1 === index ? ' (this run)' : ''}: ${plural(s.steps.length, 'step')}${size}${s.steps.length ? `: ${s.steps.join(' ')}` : ''}`);
  });
  return lines;
}

/**
 * The steps a run of run.js takes: those `only` (the text of AGENT_TOWER_UI_STEPS) picks with the steps they need, and
 * with `shard` (the text of --shard) that shard of them, by the records at `paths`. { picked, by, note }: `picked` a Set,
 * or null for every step; `by` what picked them, for a line; `note` the line that says the split, or ''.
 */
function choose({ only = '', shard = '', paths = [], look = false, platform = process.platform, t = table() }) {
  let picked = steps.chosen({ names: t.names, only: only ? new RegExp(only) : null, needs: t.needs });
  let by = `AGENT_TOWER_UI_STEPS (${only})`, note = '';
  if (shard) {
    const { index, count } = common.parse(shard);
    const read = readTimes(paths, { platform, look });
    const split = plan({ count, times: Object.keys(read.steps).length ? read.steps : null, subset: picked, t });
    note = `shard ${index}/${count}: ${describe(split, { index, read })[0]}`;
    picked = pick(split, index);
    by = `shard ${index}/${count}${only ? ` of AGENT_TOWER_UI_STEPS (${only})` : ''}`;
  }
  return { picked, by, note };
}

/* ui.js times its steps with clock(), and run.js names a shard's steps with exact(): both are test/lib/shards.js's. */
module.exports = { RECORD, KIND, UI, table, record, readTimes, plan, pick, fewest, describe, choose, clock: common.clock, exact: common.exact };
