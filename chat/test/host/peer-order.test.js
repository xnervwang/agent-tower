// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The order other conversations' senders first spoke in each conversation, kept for the whole machine in the
 * extension's global state (src/host/peer-order.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createPeerOrder, KEY } = require('../../src/host/peer-order');

/* A global state as VS Code's: get, update, keys. */
function memo() {
  const m = new Map();
  return { get: (k) => m.get(k), update: (k, v) => { if (v === undefined) m.delete(k); else m.set(k, v); return Promise.resolve(); }, keys: () => [...m.keys()], m };
}

test('a sender keeps its place once it has one, and a sender first seen later goes after the others', () => {
  const store = memo();
  const a = createPeerOrder({ memo: store, now: () => 1 });
  assert.deepEqual(a.get('c1'), []);
  assert.deepEqual(a.add('c1', ['claude-code:c', 'claude-code:a']), ['claude-code:c', 'claude-code:a']);
  assert.deepEqual(a.add('c1', ['claude-code:b', 'claude-code:a']), ['claude-code:c', 'claude-code:a', 'claude-code:b'], 'one already there keeps its place');
  assert.deepEqual(store.get(`${KEY}c1`).keys, ['claude-code:c', 'claude-code:a', 'claude-code:b'], 'a key of its own for each conversation');
  const b = createPeerOrder({ memo: store });
  assert.deepEqual(b.get('c1'), ['claude-code:c', 'claude-code:a', 'claude-code:b'], 'another window, or the next start, reads the same');
  assert.deepEqual(b.get('c2'), [], 'each conversation its own');
});

test('only the conversations written last are kept, and nothing is kept with no conversation id or no global state', () => {
  const store = memo();
  let t = 0;
  const p = createPeerOrder({ memo: store, max: 2, now: () => ++t });
  p.add('c1', ['x:1']);
  p.add('c2', ['x:2']);
  p.add('c3', ['x:3']);
  assert.deepEqual(store.keys().filter((k) => k.startsWith(KEY)).sort(), [`${KEY}c2`, `${KEY}c3`]);
  assert.deepEqual(p.add('', ['x:1']), []);
  assert.deepEqual(createPeerOrder({}).add('c1', ['x:1']), []);
  assert.deepEqual(p.add('c3', [7, '', 'x'.repeat(500)]), ['x:3'], 'keys that are not strings, empty or too long are left out');
});
