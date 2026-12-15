// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A box the agent's interface shows and waits on (Claude Code's auto mode Continue / Stop, Session paused, an MCP
 * server's form: a `dialog` event) makes the conversation wait for the user's choice, as a permission request does,
 * until its `dialogSettled`.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createLocks } = require('../../src/host/locks');
const { createSessionManager } = require('../../src/host/session-manager');
const { predicate } = require('../../../src/wait-reason');

const A = '3f2b6c1e-0000-4000-8000-0000000000d1';

function fakeConversation() {
  const listeners = new Set();
  return {
    on(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    fire(ev) { for (const fn of [...listeners]) fn(ev); },
    send() { return Promise.resolve(); }, abort() {}, dispose() {},
  };
}

test('a dialog makes the conversation wait for a choice, and its settling lets it go on', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'na-smd-'));
  const made = [];
  const manager = createSessionManager({
    locks: createLocks({ dir, pid: 1000, alive: () => true }),
    info: async (id) => ({ id, cwd: '/w', status: 'idle' }),
    makeConversation: async ({ id }) => { const c = fakeConversation(); c.id = id; made.push(c); return c; },
    isLooking: () => false, keepInterrupted: () => {}, keepUnsent: () => {}, now: () => 5000,
  });
  await manager.open(A);
  const c = made[0];
  c.fire({ type: 'turnStart', turnId: 't1', at: 1 });
  c.fire({ type: 'dialog', requestId: 'd1', kind: 'autoModeFallback', title: 'Auto mode paused' });
  assert.deepEqual([manager.snapshot(A).activity, manager.snapshot(A).waitingFor], ['waiting', { kind: 'choice' }]);
  c.fire({ type: 'permission', requestId: 'p1', request: { tool: 'Bash' } });
  c.fire({ type: 'dialogSettled', requestId: 'd1', choice: 'continue' });
  assert.deepEqual(manager.snapshot(A).waitingFor, { kind: 'permission', tool: 'Bash' }, 'a request still open goes on waiting');
  c.fire({ type: 'permissionSettled', requestId: 'p1', decision: 'allowOnce' });
  assert.deepEqual([manager.snapshot(A).activity, manager.snapshot(A).waitingFor], ['working', undefined]);
});

test('the words for a choice and for a held message are there', () => {
  assert.equal(predicate({ kind: 'choice' }), 'is waiting for you to choose');
  assert.equal(predicate({ kind: 'heldMessage' }), 'has a message from another conversation for you to review');
});

test("a turn begun for an event from outside the conversation is not the user's", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'na-sme-'));
  const made = [];
  const manager = createSessionManager({
    locks: createLocks({ dir, pid: 1000, alive: () => true }),
    info: async (id) => ({ id, cwd: '/w', status: 'idle' }),
    makeConversation: async ({ id }) => { const c = fakeConversation(); c.id = id; made.push(c); return c; },
    isLooking: () => false, keepInterrupted: () => {}, keepUnsent: () => {}, now: () => 5000,
  });
  await manager.open(A);
  const c = made[0];
  c.fire({ type: 'turnStart', turnId: 'e1', at: 1, unsolicited: true, origin: 'event' });
  c.fire({ type: 'userMessage', text: '<channel source="ci">Build 12 failed</channel>', at: 1, synthetic: true, origin: 'event' });
  c.fire({ type: 'turnEnd', turnId: 'e1', reason: 'endTurn', at: 2 });
  assert.equal(manager.snapshot(A).lastTurnByUser, false);
});
