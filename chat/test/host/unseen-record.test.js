// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createUnseenRecord } = require('../../src/host/unseen-record');
const { createSessionManager } = require('../../src/host/session-manager');

const memento = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); }, m }; };

test('the record keeps the conversations with a reply nobody has looked at, the newest up to its size, and none without storage', () => {
  const memo = memento();
  const r = createUnseenRecord({ memo, max: 2 });
  r.note('a', true);
  r.note('b', true);
  assert.deepStrictEqual([r.has('a'), r.has('b'), r.has('c')], [true, true, false]);
  r.note('a', false);
  assert.strictEqual(r.has('a'), false);
  r.note('a', true); r.note('c', true);
  assert.strictEqual(Object.keys(memo.m.get('agentTower.chat.unseenReplies')).length, 2, 'only the newest are kept');
  const none = createUnseenRecord({});
  none.note('a', true);
  assert.strictEqual(none.has('a'), false);
});

test('a conversation the record holds opens with its reply unseen, and one it does not hold as before', async () => {
  const held = new Set(['ses_a']);
  const manager = createSessionManager({
    info: async (id) => ({ id, cwd: '/w', status: 'idle' }),
    makeConversation: async () => ({ on() { return { dispose() {} }; }, dispose() {} }),
    unseen: (id) => held.has(id),
  });
  await manager.open('ses_a');
  await manager.open('ses_b');
  assert.deepStrictEqual([manager.snapshot('ses_a').unseen, manager.snapshot('ses_b').unseen], [true, false]);
  manager.seen('ses_a');
  assert.strictEqual(manager.snapshot('ses_a').unseen, false);
});
