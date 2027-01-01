// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Splitting the chat window test's steps over shards (lib/shards.js), which run.js takes with --shard i/N: by the times
 * the steps took in the latest runs' records (step-times.json, which run.js writes), or, with no record, by the static
 * table of step name patterns. Also run.js's --plan, which prints the split and opens no window.
 */
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const shards = require('./lib/shards');
const { NEEDS, BASE, chosen } = require('./lib/steps');

const NAMES = Object.keys(NEEDS);
const RUN_JS = path.join(__dirname, 'run.js');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'chat-shards-'));
/* Every step at 10 s, but for the ones given. */
const timesOf = (more = {}) => ({ ...Object.fromEntries(NAMES.map((n) => [n, 10])), ...more });

test('a shard is given as <index>/<count>', () => {
  assert.deepStrictEqual(shards.parse('2/6'), { index: 2, count: 6 });
  assert.deepStrictEqual(shards.parse(' 1/1 '), { index: 1, count: 1 });
  for (const bad of ['0/3', '4/3', '2', 'a/b', '1/0', '-1/2', '1.5/3']) assert.throws(() => shards.parse(bad), /--shard/, bad);
});

test('the static table names every step once', () => {
  for (const name of NAMES) assert.strictEqual(shards.STATIC.filter((p) => new RegExp(p).test(name)).length, 1, name);
});

test('with no record and as many shards as the static table has rows, each shard is one row with what its steps need', () => {
  const p = shards.plan({ count: shards.STATIC.length, times: null });
  assert.strictEqual(p.from, 'static');
  const got = p.shards.map((_, i) => [...shards.pick(p, i + 1)].join(' ')).sort();
  const want = shards.STATIC.map((s) => [...chosen(s)].join(' ')).sort();
  assert.deepStrictEqual(got, want);
});

test('with no record and fewer shards, the rows are packed whole by their number of steps', () => {
  const p = shards.plan({ count: 3, times: null });
  assert.strictEqual(p.shards.length, 3);
  const picks = [1, 2, 3].map((i) => shards.pick(p, i));
  for (const row of shards.STATIC) {
    const steps = NAMES.filter((n) => new RegExp(row).test(n));
    assert.strictEqual(picks.filter((s) => steps.every((x) => s.has(x))).length >= 1, true, row);
  }
  assert.deepStrictEqual(NAMES.filter((n) => !picks.some((s) => s.has(n))), []);
});

test('with a record, a step longer than a shard\'s share has a shard of its own, with the base step', () => {
  const p = shards.plan({ count: 10, times: timesOf({ 'cc-probe-askwait': 3000 }) });
  assert.strictEqual(p.from, 'times');
  const i = p.shards.findIndex((s) => s.steps.includes('cc-probe-askwait'));
  assert.deepStrictEqual(p.shards[i].steps, [...BASE, 'cc-probe-askwait']);
  assert.strictEqual(p.shards[i].seconds, 3010);
  const fork = p.shards.find((s) => s.steps.includes('fork'));
  for (const x of ['new-conversation', 'fake-chat', 'opencode', 'replies']) assert.ok(fork.steps.includes(x), x);
  assert.deepStrictEqual(NAMES.filter((n) => !p.shards.some((s) => s.steps.includes(n))), []);
  for (const s of p.shards) assert.ok(s.steps.includes(BASE[0]));
});

test('a step the record does not have counts at the median of those it has', () => {
  const t = timesOf();
  delete t.basics;
  const p = shards.plan({ count: 4, times: t });
  assert.deepStrictEqual([p.estimated, p.median], [['basics'], 10]);
});

test('a run of its own option is one step, which the first shard takes', () => {
  const p = shards.plan({ count: 3, times: null, run: 'restricted' });
  assert.deepStrictEqual([[...shards.pick(p, 1)], [...shards.pick(p, 2)], [...shards.pick(p, 3)]], [['restricted'], [], []]);
});

test('a pattern\'s steps are split among themselves', () => {
  const p = shards.plan({ count: 2, times: timesOf(), subset: chosen('^gap-') });
  const all = new Set([...shards.pick(p, 1), ...shards.pick(p, 2)]);
  assert.deepStrictEqual(NAMES.filter((n) => all.has(n)), ['new-conversation', 'gap-page', 'gap-host']);
});

test('fewest() gives the least shards whose longest fits a time', () => {
  const subset = chosen('^(gap-|split$|tab-switch$)');
  const times = timesOf({ 'gap-host': 100 });
  assert.deepStrictEqual([200, 115, 50].map((limit) => shards.fewest({ limit, times, subset }).count), [1, 2, 2]);
});

test('the records are read from files and folders, the latest of this system first, with no rerun\'s, no unreadable one and none of the core window test\'s', () => {
  const dir = tmp();
  const put = (rel, obj) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), typeof obj === 'string' ? obj : JSON.stringify(obj)); };
  put('a/step-times.json', shards.record({ steps: { basics: 5, split: 7 }, platform: 'linux', at: '2026-12-19T01:00:00.000Z' }));
  put('b/out/step-times.json', shards.record({ steps: { basics: 6 }, platform: 'linux', at: '2026-12-19T02:00:00.000Z' }));
  put('c/step-times.json', shards.record({ steps: { basics: 99 }, platform: 'win32', at: '2026-12-19T03:00:00.000Z' }));
  put('d/rerun/01-basics/step-times.json', shards.record({ steps: { basics: 1 }, platform: 'linux', at: '2026-12-19T04:00:00.000Z' }));
  put('e/step-times.json', '{ not json');
  put('f/core/step-times.json', { kind: 'agent-tower-core-step-times', at: '2026-12-19T05:00:00.000Z', platform: 'linux', steps: { basics: 2 } });
  const linux = shards.readTimes([dir], { platform: 'linux' });
  assert.deepStrictEqual(linux.steps, { basics: 6, split: 7 });
  assert.strictEqual(linux.records.length, 2);
  assert.deepStrictEqual(linux.skipped.map((s) => path.relative(dir, s.file)), [path.join('e', 'step-times.json')]);
  assert.deepStrictEqual(shards.readTimes([dir], { platform: 'darwin' }).steps, { basics: 99, split: 7 });
  assert.deepStrictEqual(shards.readTimes([path.join(dir, 'a', 'step-times.json')], { platform: 'linux' }).steps, { basics: 5, split: 7 });
  assert.deepStrictEqual(shards.readTimes([path.join(dir, 'none')], { platform: 'linux' }).steps, {});
});

test('a record keeps its fields and adds the time before the first step after them', () => {
  const r = shards.record({ steps: { basics: 1 }, platform: 'linux', arch: 'x64', at: '2026-12-19T01:00:00.000Z', outside: 42.5 });
  assert.deepStrictEqual([Object.keys(r), r.outside], [['kind', 'at', 'platform', 'arch', 'run', 'vscode', 'steps', 'outside'], 42.5]);
  assert.strictEqual('outside' in shards.record({ steps: {} }), false);
});

test('the clock gives each step the time from its start to the next step\'s', () => {
  const c = shards.clock();
  c.stop(500);
  c.start('a', 1000);
  c.start('b', 4000);
  c.stop(4500);
  c.stop(9000);
  assert.deepStrictEqual(c.steps(), { a: 3, b: 0.5 });
});

test('run.js --plan prints the split and opens no window', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, shards.RECORD), JSON.stringify(shards.record({ steps: timesOf({ 'cc-probe-askwait': 3000 }), platform: process.platform })));
  const env = { ...process.env, AGENT_TOWER_CHAT_UI_STEPS: '' };
  delete env.AGENT_TOWER_CHAT_UI_SHARD;
  const r = cp.spawnSync(process.execPath, [RUN_JS, '--plan', '--shard', '2/10', '--shard-times', dir], { encoding: 'utf8', env, timeout: 60000 });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, new RegExp(`^10 shards of ${NAMES.length} steps, from the step times of 1 record`, 'm'));
  assert.match(r.stdout, /^ {2}shard 2\/10 \(this run\): /m);
  assert.match(r.stdout, /^ {2}shard \d+\/10: 2 steps, about 50\.2 min: new-conversation cc-probe-askwait$/m);
  const within = cp.spawnSync(process.execPath, [RUN_JS, '--plan', '--within', '60', '--shard-times', dir], { encoding: 'utf8', env, timeout: 60000 });
  assert.strictEqual(within.status, 0, within.stderr);
  assert.match(within.stdout, /^\d+ shards keep each within 60 min: the longest is about \d+(\.\d)? min$/m);
});
