// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/host/view-record.js: how each conversation is looked at, its Focus view and its subagent filter, kept by its id
 * in a Memento: nothing is stored for a conversation where neither was ever set, only the newest MAX are kept, and a
 * deleted conversation's record is dropped.
 */
const test = require('node:test');
const assert = require('node:assert');
const { createViewRecord, KEY, MAX } = require('../../src/host/view-record');

const memento = () => {
  const m = new Map();
  return { m, get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); } };
};
const A = 'ses_viewrecord0000000000001';
const B = 'ses_viewrecord0000000000002';
const C = 'ses_viewrecord0000000000003';

test('a conversation keeps the Focus view set in it; one where it was never set has no record', () => {
  const memo = memento();
  const r = createViewRecord({ memo });
  assert.strictEqual(r.focus(A), undefined);
  assert.strictEqual(r.setFocus(A, true), true);
  assert.strictEqual(r.setFocus(B, false), true);
  assert.strictEqual(r.focus(A), true);
  assert.strictEqual(r.focus(B), false, 'off is kept as well, apart from the setting');
  assert.strictEqual(r.focus(C), undefined);
  r.setFocus(A, false);
  assert.strictEqual(r.focus(A), false);
  assert.deepStrictEqual(Object.keys(memo.m.get(KEY)).sort(), [A, B], 'in the Memento under its key');
  assert.strictEqual(createViewRecord({ memo }).focus(B), false, 'read again from the Memento, as after a reload');
});

test('a conversation keeps its subagent filter beside its Focus view; with none set, the filter is all', () => {
  const memo = memento();
  const r = createViewRecord({ memo });
  assert.strictEqual(r.sub(A), 'all');
  assert.strictEqual(r.setSub(A, 'main'), true);
  assert.strictEqual(r.setSub(B, 'toolu_01Abc'), true);
  assert.deepStrictEqual([r.sub(A), r.sub(B), r.sub(C)], ['main', 'toolu_01Abc', 'all']);
  r.setFocus(A, true);
  assert.deepStrictEqual([r.focus(A), r.sub(A)], [true, 'main'], 'the Focus view and the filter are saved separately');
  r.setSub(A, 'all');
  assert.deepStrictEqual([r.focus(A), r.sub(A)], [true, 'all']);
  r.setSub(B, 'all');
  assert.ok(!(B in memo.m.get(KEY)), 'a conversation with nothing left to save is removed from the record');
  assert.strictEqual(r.setSub(C, ''), false);
  assert.strictEqual(r.setSub(C, 'a b'), false, 'not a filter');
  assert.strictEqual(r.setSub(C, 7), false);
  assert.strictEqual(r.sub(C), 'all');
});

test('a conversation keeps whether its agent map view shows the picture or the tables; the picture is kept as nothing', () => {
  const memo = memento();
  const r = createViewRecord({ memo });
  assert.strictEqual(r.mapMode(A), 'graph');
  assert.strictEqual(r.setMapMode(A, 'table'), true);
  assert.deepStrictEqual([r.mapMode(A), r.mapMode(B)], ['table', 'graph']);
  r.setMap(A, true);
  assert.deepStrictEqual([r.map(A), r.mapMode(A)], [true, 'table'], 'kept beside whether the view shows');
  assert.strictEqual(createViewRecord({ memo }).mapMode(A), 'table', 'read again from the Memento, as after a reload');
  r.setMap(A, false);
  r.setMapMode(A, 'graph');
  assert.ok(!(A in memo.m.get(KEY)), 'a conversation with nothing left to save is removed from the record');
  assert.strictEqual(r.setMapMode(B, 'list'), false, 'not a mode');
  assert.strictEqual(r.setMapMode('', 'table'), false, 'no id');
  assert.strictEqual(r.mapMode(B), 'graph');
});

test('nothing is saved with no id, an overlong id or no Memento; a value of another shape counts as none', () => {
  const memo = memento();
  const r = createViewRecord({ memo });
  assert.strictEqual(r.setFocus('', true), false);
  assert.strictEqual(r.setFocus(undefined, true), false);
  assert.strictEqual(r.setFocus('x'.repeat(201), true), false);
  assert.strictEqual(r.setSub('', 'main'), false);
  assert.strictEqual(memo.m.has(KEY), false);
  const none = createViewRecord({});
  assert.strictEqual(none.setFocus(A, true), true);
  assert.strictEqual(none.focus(A), undefined);
  const odd = memento();
  odd.m.set(KEY, { [A]: 'on', [B]: { on: 1, sub: 3 }, [C]: { on: true, sub: 'main', at: 1 } });
  const r2 = createViewRecord({ memo: odd });
  assert.deepStrictEqual([A, B, C].map((id) => [r2.focus(id), r2.sub(id)]), [[undefined, 'all'], [undefined, 'all'], [true, 'main']]);
});

test('the newest are kept, the oldest go first', () => {
  const memo = memento();
  const r = createViewRecord({ memo, max: 3 });
  let now = 1000;
  const real = Date.now;
  Date.now = () => now;
  try {
    for (const n of [1, 2, 3, 4]) { now += 10; r.setFocus(`ses_viewrecord000000000000${n}`, n % 2 === 0); }
    now += 10;
    r.setSub('ses_viewrecord0000000000002', 'main');
  } finally { Date.now = real; }
  assert.deepStrictEqual(Object.keys(memo.m.get(KEY)).sort(), [B, C, 'ses_viewrecord0000000000004']);
  assert.strictEqual(r.focus(A), undefined, 'the oldest goes back to the setting');
  assert.ok(MAX >= 100, 'room for many conversations');
});

test('a deleted conversation\'s record goes, one id or several, and nothing is written for an id never kept', () => {
  const memo = memento();
  const r = createViewRecord({ memo });
  for (const id of [A, B, C]) r.setFocus(id, true);
  r.setSub(A, 'main');
  r.drop(A);
  assert.deepStrictEqual([r.focus(A), r.sub(A)], [undefined, 'all']);
  r.drop([B, 'ses_viewrecord0000000000009']);
  assert.deepStrictEqual(Object.keys(memo.m.get(KEY)), [C]);
  let writes = 0;
  const counted = { get: memo.get, update: async (k, v) => { writes++; memo.m.set(k, v); } };
  createViewRecord({ memo: counted }).drop(['ses_viewrecord0000000000009', '', null]);
  assert.strictEqual(writes, 0);
});
