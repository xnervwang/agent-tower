// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn a notice, another conversation's message or a scheduled prompt started is the user's once the user answers a
 * question card in it, as Claude Code Plus counts one (its relay.js lastTurnByUser): its end chimes (view-model
 * turnBy, head().byMessage) and counts as the user's (session-manager lastTurnByUser). Auto mode's Continue / Stop
 * dialog makes the conversation wait for the user's choice until it is settled (session-manager waitingFor).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model');
const { createSessionManager } = require('../../src/host/session-manager');

const T0 = Date.UTC(2026, 11, 1, 12, 0, 0);
const A = '3f2b6c1e-0000-4000-8000-0000000000b1';
const NOTICE = 'Supervisor notice from Agent Tower, not a message from the user: "Build" finished its turn.';

function run(events) {
  let s = vm.initialState();
  let t = T0;
  for (const ev of events) { t += 1000; s = vm.reduce(s, ev, t); }
  return s;
}

test('answering a question card in a turn a notice started makes the turn the user\'s', () => {
  const start = [{ type: 'turnStart', turnId: 't1', at: T0 }, { type: 'userMessage', text: NOTICE, at: T0 },
    { type: 'question', requestId: 'q1', questions: [{ question: 'Which day?', options: [{ label: 'Friday' }] }] }];
  assert.equal(vm.head(run(start)).byMessage, true, 'a notice\'s turn is not the user\'s');
  const answered = run([...start, { type: 'questionSettled', requestId: 'q1', action: 'accept' }]);
  assert.equal(vm.head(answered).byMessage, false, 'answered, it is');
  const dismissed = run([...start, { type: 'questionSettled', requestId: 'q1', action: 'cancel' }]);
  assert.equal(vm.head(dismissed).byMessage, true, 'dismissed, it stays the notice\'s');
});

function manager() {
  const convs = [];
  const m = createSessionManager({
    info: async (id) => ({ id, cwd: '/w', status: 'idle' }),
    makeConversation: async () => {
      const listeners = new Set();
      const c = { on(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; }, fire(ev) { for (const fn of [...listeners]) fn(ev); }, dispose() {} };
      convs.push(c);
      return c;
    },
    isLooking: () => false,
    now: () => 5000,
  });
  return { m, convs };
}

test('the session manager counts the turn as the user\'s once the user answers its question card, and a dialog as a wait', async () => {
  const { m, convs } = manager();
  await m.open(A);
  const c = convs[0];
  c.fire({ type: 'turnStart', turnId: 't1', at: 10 });
  c.fire({ type: 'userMessage', text: NOTICE, at: 11 });
  c.fire({ type: 'question', requestId: 'q1', questions: [{ question: 'Which day?' }] });
  c.fire({ type: 'questionSettled', requestId: 'q1', action: 'accept' });
  c.fire({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 20 });
  assert.notEqual(m.snapshot(A).lastTurnByUser, false, 'the snapshot leaves out lastTurnByUser when it is true');
  c.fire({ type: 'turnStart', turnId: 't0', at: 21 });
  c.fire({ type: 'userMessage', text: NOTICE, at: 22 });
  c.fire({ type: 'question', requestId: 'q0', questions: [{ question: 'Which day?' }] });
  c.fire({ type: 'questionSettled', requestId: 'q0', action: 'cancel' });
  c.fire({ type: 'turnEnd', turnId: 't0', reason: 'endTurn', at: 25 });
  assert.equal(m.snapshot(A).lastTurnByUser, false, 'a question the user dismissed leaves the turn the notice\'s');
  c.fire({ type: 'turnStart', turnId: 't2', at: 30 });
  c.fire({ type: 'dialog', requestId: 'd1', kind: 'auto-mode', title: 'Continue?', choices: [{ id: 'continue', label: 'Continue' }, { id: 'stop', label: 'Stop' }] });
  assert.deepEqual([m.snapshot(A).activity, m.snapshot(A).waitingFor], ['waiting', { kind: 'choice' }], 'auto mode\'s Continue or Stop waits for the user');
  c.fire({ type: 'dialogSettled', requestId: 'd1', choice: 'continue' });
  assert.equal(m.snapshot(A).activity, 'working', 'until the user chooses');
});
