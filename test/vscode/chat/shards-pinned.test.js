// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The split the chat window test's --shard <index>/<count> makes today (lib/shards.js over test/lib/shards.js), pinned
 * on a fixed step table and fixed step times: with a record, with none (the static table of step names), for a pattern's
 * steps and for a run of its own option; fewest(), the lines --plan prints, how records are read, and the fields of
 * step-times.json. Anything built beside the split, such as a plan of a whole run, must leave every one of these as it
 * is. The step table stands in for lib/steps.js, put in require's cache before lib/shards.js is loaded.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const NEEDS = {
  'new-conversation': [], apple: [], basics: [], opencode: [], replies: ['opencode'], fork: ['opencode', 'replies'],
  'gap-page': [], sidebar: [], zoom: [], 'cx-alpha': [], 'cx-hotel': [], 'cx-zulu': ['cx-alpha'], 'claude-bravo': [],
  'claude-echo': ['claude-bravo'], 'claude-kilo': [], 'claude-november': [], 'claude-quebec': [], 'claude-tango': [],
  't3-one': [], 't4-two': [], 'odd-one': [],
};
const stepsFile = require.resolve('./lib/steps');
const stand = new Module(stepsFile);
Object.assign(stand, { filename: stepsFile, loaded: true, exports: { NEEDS, BASE: ['new-conversation'] } });
require.cache[stepsFile] = stand;
const shards = require('./lib/shards');
const lib = require('../../lib/shards');

/* Times of the table's steps; claude-november, claude-tango and odd-one have none. */
const TIMES = { 'new-conversation': 30, apple: 12, basics: 40, opencode: 25, replies: 18, fork: 50, 'gap-page': 7,
  sidebar: 33, zoom: 5, 'cx-alpha': 61, 'cx-hotel': 14, 'cx-zulu': 9, 'claude-bravo': 22, 'claude-echo': 80,
  'claude-kilo': 3, 'claude-quebec': 44, 't3-one': 16, 't4-two': 120 };
/* A split as `<seconds>: <steps>` lines, one a shard. */
const lines = (p) => p.shards.map((s) => `${s.seconds}: ${s.steps.join(' ')}`);
const head = (p) => ({ from: p.from, count: p.count, total: p.total, estimated: p.estimated, median: p.median, rows: p.rows });

test('with a record, the split by step times is as it was', () => {
  const three = shards.plan({ count: 3, times: TIMES });
  assert.deepStrictEqual(head(three), { from: 'times', count: 3, total: 21, estimated: ['claude-november', 'claude-tango', 'odd-one'], median: 23.5, rows: 0 });
  assert.deepStrictEqual(lines(three), [
    '241.5: new-conversation apple basics claude-november t3-one t4-two',
    '237.5: new-conversation opencode replies fork gap-page cx-alpha cx-hotel cx-zulu claude-tango',
    '240.5: new-conversation sidebar zoom claude-bravo claude-echo claude-kilo claude-quebec odd-one',
  ]);
  assert.deepStrictEqual(lines(shards.plan({ count: 7, times: TIMES })), [
    '109.5: new-conversation apple claude-quebec odd-one',
    '107.5: new-conversation basics cx-hotel claude-tango',
    '123: new-conversation opencode replies fork',
    '110: new-conversation gap-page cx-alpha cx-zulu claude-kilo',
    '107.5: new-conversation sidebar zoom claude-november t3-one',
    '132: new-conversation claude-bravo claude-echo',
    '150: new-conversation t4-two',
  ]);
  const subset = shards.plan({ count: 2, times: TIMES, subset: new Set(['new-conversation', 'opencode', 'replies', 'fork', 'zoom', 'cx-hotel']) });
  assert.deepStrictEqual([head(subset).median, head(subset).total, lines(subset)], [21.5, 6, ['123: new-conversation opencode replies fork', '49: new-conversation zoom cx-hotel']]);
});

test('with no record, the split by the static table is as it was', () => {
  const five = shards.plan({ count: 5, times: null });
  assert.deepStrictEqual(head(five), { from: 'static', count: 5, total: 21, estimated: [], median: 0, rows: 14 });
  assert.deepStrictEqual(lines(five), [
    '5: new-conversation opencode replies fork gap-page claude-bravo claude-tango',
    '4: new-conversation apple basics cx-alpha claude-kilo',
    '4: new-conversation opencode replies claude-bravo claude-echo odd-one',
    '4: new-conversation sidebar zoom cx-hotel claude-november',
    '4: new-conversation cx-alpha cx-zulu claude-quebec t3-one t4-two',
  ]);
  const rows = [
    '3: new-conversation opencode replies fork gap-page',
    '2: new-conversation apple basics',
    '3: new-conversation opencode replies odd-one',
    '2: new-conversation sidebar zoom',
    '1: new-conversation cx-alpha',
    '1: new-conversation cx-hotel',
    '1: new-conversation cx-alpha cx-zulu',
    '1: new-conversation claude-bravo',
    '1: new-conversation claude-bravo claude-echo',
    '1: new-conversation claude-kilo',
    '1: new-conversation claude-november',
    '1: new-conversation claude-quebec',
    '1: new-conversation claude-tango',
    '2: new-conversation t3-one t4-two',
  ];
  assert.deepStrictEqual(lines(shards.plan({ count: shards.STATIC.length, times: null })), rows);
  assert.deepStrictEqual(lines(shards.plan({ count: 30, times: null })), [...rows, ...Array(16).fill('0: ')]);
});

test('a run of its own option, fewest() and the picked steps are as they were', () => {
  const run = shards.plan({ count: 2, times: { restricted: 31.5 }, run: 'restricted' });
  assert.deepStrictEqual([head(run), lines(run), [...shards.pick(run, 1)], [...shards.pick(run, 2)]],
    [{ from: 'run', count: 2, total: 1, estimated: [], median: 0, rows: 0 }, ['31.5: restricted', '0: '], ['restricted'], []]);
  const six = [
    '133: new-conversation apple claude-november claude-quebec claude-tango',
    '133: new-conversation basics sidebar cx-hotel t3-one',
    '130: new-conversation opencode replies fork gap-page',
    '131.5: new-conversation zoom cx-alpha cx-zulu claude-kilo odd-one',
    '132: new-conversation claude-bravo claude-echo',
    '150: new-conversation t4-two',
  ];
  const f = (limit) => { const x = shards.fewest({ limit, times: TIMES }); return [x.count, lines(x.plan)]; };
  assert.deepStrictEqual(f(100), [6, six]);
  assert.deepStrictEqual(f(150), [6, six]);
  assert.deepStrictEqual(f(400), [2, [
    '345: new-conversation apple basics opencode replies fork zoom claude-bravo claude-echo claude-november claude-tango t3-one',
    '344.5: new-conversation gap-page sidebar cx-alpha cx-hotel cx-zulu claude-kilo claude-quebec t4-two odd-one',
  ]]);
  assert.deepStrictEqual([...shards.pick(shards.plan({ count: 3, times: TIMES }), 2)],
    ['new-conversation', 'opencode', 'replies', 'fork', 'gap-page', 'cx-alpha', 'cx-hotel', 'cx-zulu', 'claude-tango']);
});

test('the lines --plan prints are as they were', () => {
  const read = { records: [{ file: 'a', at: '2026-12-19T01:00:00.000Z', platform: 'linux' }], skipped: [] };
  assert.deepStrictEqual(shards.describe(shards.plan({ count: 3, times: TIMES }), { index: 2, read }), [
    '3 shards of 21 steps, from the step times of 1 record (linux, the latest at 2026-12-19T01:00:00.000Z); 3 steps not in them counted at the median, 23.5 s',
    '  shard 1/3: 6 steps, about 4.0 min: new-conversation apple basics claude-november t3-one t4-two',
    '  shard 2/3 (this run): 9 steps, about 4.0 min: new-conversation opencode replies fork gap-page cx-alpha cx-hotel cx-zulu claude-tango',
    '  shard 3/3: 8 steps, about 4.0 min: new-conversation sidebar zoom claude-bravo claude-echo claude-kilo claude-quebec odd-one',
  ]);
  const st = shards.describe(shards.plan({ count: 30, times: null }));
  assert.deepStrictEqual([st.length, st[0], st[1], st[14], st[15]], [31,
    '30 shards of 21 steps, by the static table of step names: no record of step times; only 14 shards can have steps, a row of it each',
    '  shard 1/30: 5 steps: new-conversation opencode replies fork gap-page', '  shard 14/30: 3 steps: new-conversation t3-one t4-two', '  shard 15/30: 0 steps']);
  assert.deepStrictEqual(shards.describe(shards.plan({ count: 2, times: { restricted: 31.5 }, run: 'restricted' }), { index: 1 }),
    ['2 shards of the restricted run, one step, which the first shard takes', '  shard 1/2 (this run): 1 step, about 32 s: restricted', '  shard 2/2: 0 steps']);
});

test('test/lib/shards.js packs and counts as it did', () => {
  const items = [['a', 5, []], ['b', 4, ['a']], ['c', 3, []], ['d', 3, ['c']], ['e', 2, []], ['f', 1, ['e', 'a']], ['g', 9, []]]
    .map(([id, seconds, needs], order) => ({ id, seconds, order, needs }));
  const of = (list) => list.map((s) => `${s.seconds}: ${s.ids.join(' ')}`);
  assert.deepStrictEqual(of(lib.pack(items, 2)), ['12: a b e f', '15: c d g']);
  assert.deepStrictEqual(of(lib.pack(items, 3)), ['9: a b', '14: a c d e f', '9: g']);
  assert.deepStrictEqual([10, 14, 20].map((l) => { const f = lib.fewest(items, l); return [f.count, of(f.shards)]; }),
    [[4, ['9: a b', '8: a e f', '6: c d', '9: g']], [3, ['9: a b', '14: a c d e f', '9: g']], [2, ['12: a b e f', '15: c d g']]]);
});

test('step-times.json keeps its fields, and records are read as they were', () => {
  const r = shards.record({ steps: { a: 1.5 }, platform: 'linux', arch: 'x64', run: '', vscode: '1.147.0', at: '2026-12-19T01:00:00.000Z' });
  assert.deepStrictEqual(Object.keys(r), ['kind', 'at', 'platform', 'arch', 'run', 'vscode', 'steps']);
  assert.deepStrictEqual(r, { kind: 'agent-tower-chat-step-times', at: '2026-12-19T01:00:00.000Z', platform: 'linux', arch: 'x64', run: 'steps', vscode: '1.147.0', steps: { a: 1.5 } });
  assert.strictEqual(shards.RECORD, 'step-times.json');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-shards-pinned-'));
  const put = (rel, body) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), typeof body === 'string' ? body : JSON.stringify(body)); };
  put('a/step-times.json', shards.record({ steps: { apple: 5, zoom: 7 }, platform: 'linux', at: '2026-12-19T02:00:00.000Z' }));
  put('b/fake/step-times.json', shards.record({ steps: { apple: 6, basics: -1, fork: 'x' }, platform: 'linux', at: '2026-12-19T01:00:00.000Z' }));
  put('c/step-times.json', shards.record({ steps: { apple: 99, sidebar: 3 }, platform: 'win32', at: '2026-12-19T03:00:00.000Z' }));
  put('d/rerun/01-apple/step-times.json', shards.record({ steps: { apple: 1 }, platform: 'linux', at: '2026-12-19T04:00:00.000Z' }));
  put('e/shots/step-times.json', shards.record({ steps: { apple: 2 }, platform: 'linux', at: '2026-12-19T04:00:00.000Z' }));
  put('f/step-times.json', '{ not json');
  put('g/step-times.json', { kind: 'something-else', steps: { apple: 3 } });
  put('h/other.json', shards.record({ steps: { apple: 4 }, platform: 'linux', at: '2026-12-19T05:00:00.000Z' }));
  const rel = (x) => path.relative(dir, x).split(path.sep).join('/');
  const linux = shards.readTimes([dir], { platform: 'linux' });
  assert.deepStrictEqual([linux.steps, linux.records.map((x) => [rel(x.file), x.at, x.platform]), linux.skipped.map((s) => [rel(s.file), s.why.length > 0])],
    [{ apple: 5, zoom: 7 }, [['b/fake/step-times.json', '2026-12-19T01:00:00.000Z', 'linux'], ['a/step-times.json', '2026-12-19T02:00:00.000Z', 'linux']],
      [['f/step-times.json', true], ['g/step-times.json', true]]]);
  assert.strictEqual(linux.skipped[1].why, 'it is not a record of step times');
  assert.deepStrictEqual(shards.readTimes([dir], { platform: 'darwin' }).steps, { apple: 99, zoom: 7, sidebar: 3 });
  assert.deepStrictEqual(shards.readTimes([path.join(dir, 'h', 'other.json')], { platform: 'linux' }).steps, { apple: 4 });
});
