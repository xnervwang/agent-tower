// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/host/focus-record.js: each conversation's Focus view, kept by its id in a Memento; nothing kept for one it was
 * never turned in, the newest MAX kept, and a deleted conversation's dropped.
 */
const test = require('node:test');
const assert = require('node:assert');
const { createFocusRecord, KEY, MAX } = require('../../src/host/focus-record');

const memento = () => {
  const m = new Map();
  return { m, get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); } };
};

test('a conversation keeps the Focus view set in it, and one never set in has none kept', () => {
  const memo = memento();
  const r = createFocusRecord({ memo });
  assert.strictEqual(r.get('ses_focusrecord000000000001'), undefined);
  assert.strictEqual(r.set('ses_focusrecord000000000001', true), true);
  assert.strictEqual(r.set('ses_focusrecord000000000002', false), true);
  assert.strictEqual(r.get('ses_focusrecord000000000001'), true);
  assert.strictEqual(r.get('ses_focusrecord000000000002'), false, 'off is kept as well, apart from the setting');
  assert.strictEqual(r.get('ses_focusrecord000000000003'), undefined);
  r.set('ses_focusrecord000000000001', false);
  assert.strictEqual(r.get('ses_focusrecord000000000001'), false);
  assert.deepStrictEqual(Object.keys(memo.m.get(KEY)).sort(), ['ses_focusrecord000000000001', 'ses_focusrecord000000000002'], 'in the Memento under its key');
  const again = createFocusRecord({ memo });
  assert.strictEqual(again.get('ses_focusrecord000000000002'), false, 'read again from the Memento, as after a reload');
});

test('no id, a long one, or no Memento keeps nothing', () => {
  const memo = memento();
  const r = createFocusRecord({ memo });
  assert.strictEqual(r.set('', true), false);
  assert.strictEqual(r.set(undefined, true), false);
  assert.strictEqual(r.set('x'.repeat(201), true), false);
  assert.strictEqual(memo.m.has(KEY), false);
  const none = createFocusRecord({});
  assert.strictEqual(none.set('ses_focusrecord000000000001', true), true);
  assert.strictEqual(none.get('ses_focusrecord000000000001'), undefined);
  const odd = memento();
  odd.m.set(KEY, { ses_focusrecord000000000001: 'on', ses_focusrecord000000000002: { on: 1 }, ses_focusrecord000000000003: { on: true, at: 1 } });
  const r2 = createFocusRecord({ memo: odd });
  assert.deepStrictEqual(['ses_focusrecord000000000001', 'ses_focusrecord000000000002', 'ses_focusrecord000000000003'].map((id) => r2.get(id)), [undefined, undefined, true], 'a value of another shape counts as none');
});

test('the newest are kept, the oldest go first', () => {
  const memo = memento();
  const r = createFocusRecord({ memo, max: 3 });
  let now = 1000;
  const real = Date.now;
  Date.now = () => now;
  try {
    for (const n of [1, 2, 3, 4]) { now += 10; r.set(`ses_focusrecord00000000000${n}`, n % 2 === 0); }
  } finally { Date.now = real; }
  assert.deepStrictEqual(Object.keys(memo.m.get(KEY)).sort(), ['ses_focusrecord000000000002', 'ses_focusrecord000000000003', 'ses_focusrecord000000000004']);
  assert.strictEqual(r.get('ses_focusrecord000000000001'), undefined, 'the oldest goes back to the setting');
  assert.ok(MAX >= 100, 'room for many conversations');
});

test('a deleted conversation\'s Focus view goes, one id or several, and nothing is written for an id never kept', () => {
  const memo = memento();
  const r = createFocusRecord({ memo });
  for (const n of [1, 2, 3]) r.set(`ses_focusrecord00000000000${n}`, true);
  r.drop('ses_focusrecord000000000001');
  assert.strictEqual(r.get('ses_focusrecord000000000001'), undefined);
  r.drop(['ses_focusrecord000000000002', 'ses_focusrecord000000000009']);
  assert.deepStrictEqual(Object.keys(memo.m.get(KEY)), ['ses_focusrecord000000000003']);
  let writes = 0;
  const counted = { get: memo.get, update: async (k, v) => { writes++; memo.m.set(k, v); } };
  createFocusRecord({ memo: counted }).drop(['ses_focusrecord000000000009', '', null]);
  assert.strictEqual(writes, 0);
});
