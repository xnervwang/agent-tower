// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Giving up an opening of a conversation (src/host/session-manager.js abandon()), as a tab's Try again does for one
 * that is stuck: another opening begins at once, and whoever waited for the one given up gets that one's result. The
 * one given up goes on where it waits; if it opens the conversation after all, what it opened is closed again and the
 * lock stays with the later opening, and if it fails nothing comes of it. Without abandon() an opening is as it was:
 * open()s of one conversation share it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createSessionManager } = require('../../src/host/session-manager');
const { createLocks } = require('../../src/host/locks');

const A = '3f2b6c1e-0000-4000-8000-00000000ab01';
const flush = async (n = 20) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };

/* A manager whose n-th opening waits until the test settles it (`calls[n]`), with its conversation `inner` when given. */
function setup({ same = null, inner = null } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'na-abandon-'));
  const locks = createLocks({ dir, pid: 1000, alive: () => false });
  const peer = createLocks({ dir, pid: 2000, alive: () => true });
  const calls = [];
  const lines = [];
  const manager = createSessionManager({
    locks,
    info: async (id) => ({ id, title: 'T', cwd: '/w', status: 'idle' }),
    makeConversation: () => new Promise((resolve, reject) => {
      const conv = { n: calls.length, inner: inner || null, disposed: 0, on: () => () => {}, send() {}, abort() {}, dispose() { conv.disposed++; } };
      calls.push({ conv, open: () => resolve(conv), fail: (e) => reject(e || new Error('no')) });
    }),
    ...(same ? { sameConversation: same } : {}),
    log: (l) => lines.push(l),
  });
  return { manager, calls, locks, peer, lines };
}

test('open()s of one conversation share one opening, as without abandon()', async () => {
  const s = setup();
  const a = s.manager.open(A), b = s.manager.open(A);
  await flush();
  assert.strictEqual(s.calls.length, 1);
  s.calls[0].open();
  const [ra, rb] = await Promise.all([a, b]);
  assert.strictEqual(ra.entry, rb.entry);
  assert.strictEqual(s.manager.abandon(A), false, 'nothing to give up once it is open');
});

test('abandon() with no opening under way does nothing', () => {
  const s = setup();
  assert.strictEqual(s.manager.abandon(A), false);
  assert.strictEqual(s.calls.length, 0);
});

test('whoever waits for an opening given up gets the result of the one that took its place', async () => {
  const s = setup();
  const waiting = s.manager.open(A);
  await flush();
  assert.strictEqual(s.manager.abandon(A), true);
  await flush();
  assert.strictEqual(s.calls.length, 2, 'another began at once');
  const joined = s.manager.open(A);
  await flush();
  assert.strictEqual(s.calls.length, 2, 'a later open() waits for that one too');
  s.calls[1].open();
  const [r, j] = await Promise.all([waiting, joined]);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.entry.conversation, s.calls[1].conv);
  assert.strictEqual(j.entry, r.entry);
});

test('an opening given up that opens after all is closed again: the conversation stays the later one, with its lock', async () => {
  const s = setup();
  s.manager.open(A);
  await flush();
  s.manager.abandon(A);
  await flush();
  s.calls[1].open();
  await flush();
  s.calls[0].open();
  await flush();
  assert.strictEqual(s.calls[0].conv.disposed, 1, 'what the one given up opened is closed');
  assert.strictEqual(s.calls[1].conv.disposed, 0);
  assert.strictEqual(s.manager.get(A).conversation, s.calls[1].conv, 'and never takes the later one\'s place');
  assert.deepStrictEqual(s.manager.ids(), [A]);
  assert.strictEqual(s.peer.holder(A), 1000, 'the lock is still this window\'s');
});

test('an opening given up that opens after the later one failed is closed again, and the lock let go', async () => {
  const s = setup();
  const waiting = s.manager.open(A);
  await flush();
  s.manager.abandon(A);
  await flush();
  s.calls[1].fail(new Error('the host went away'));
  const r = await waiting;
  assert.strictEqual(r.ok, false, 'the waiter got the later one\'s failure');
  s.calls[0].open();
  await flush();
  assert.strictEqual(s.calls[0].conv.disposed, 1);
  assert.strictEqual(s.manager.has(A), false);
  assert.strictEqual(s.peer.holder(A), 0, 'no lock is left behind');
});

test('an opening given up that opens while the later one still waits is let go of once that one is over', async () => {
  const s = setup();
  s.manager.open(A);
  await flush();
  s.manager.abandon(A);
  await flush();
  s.calls[0].open();
  await flush();
  assert.strictEqual(s.calls[0].conv.disposed, 0, 'not yet: the later one may end with the same conversation');
  assert.strictEqual(s.manager.has(A), false, 'nor does it show here');
  s.calls[1].open();
  await flush();
  assert.strictEqual(s.calls[0].conv.disposed, 1);
  assert.strictEqual(s.manager.get(A).conversation, s.calls[1].conv);
});

test('an opening given up that fails changes nothing for the later one', async () => {
  const s = setup();
  s.manager.open(A);
  await flush();
  s.manager.abandon(A);
  await flush();
  s.calls[1].open();
  await flush();
  s.calls[0].fail(new Error('late'));
  await flush();
  assert.strictEqual(s.manager.get(A).conversation, s.calls[1].conv);
  assert.strictEqual(s.calls[1].conv.disposed, 0);
  assert.strictEqual(s.peer.holder(A), 1000, 'its lock stays');
});

test('what an opening given up opened is not disposed when it is the conversation the later one has (sameConversation)', async () => {
  const shared = {};
  const s = setup({ inner: shared, same: (a, b) => !!a && !!b && a.inner === b.inner });
  s.manager.open(A);
  await flush();
  s.manager.abandon(A);
  await flush();
  s.calls[1].open();
  await flush();
  s.calls[0].open();
  await flush();
  assert.strictEqual(s.calls[0].conv.disposed, 0, 'the backend handed both the same conversation: it stays');
  assert.strictEqual(s.manager.get(A).conversation, s.calls[1].conv);
});
