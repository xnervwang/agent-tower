// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation gives the user's message back before the turn that answers it starts: the userMessage of a
 * message sent while it is idle, and of one it held for the end of a turn, comes ahead of the turnStart. The page is
 * busy from that message on (view-model head()), so that the message and the turn's working line come in one update:
 * in two, a page drawn between them shows the message at rest, its row's own room under it, and the next frame moves
 * it up for the working line.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model');

const head = (s) => { const h = vm.head(s); return [h.status, h.turnStartedAt]; };
const codex = () => vm.reduceAll([{ type: 'ui.agent', engine: 'codex' }], vm.initialState(), 1000);

test('a Codex page is busy from the message the conversation gives back until its turn starts', () => {
  let s = codex();
  assert.deepEqual(head(s), ['idle', null], 'idle before the message');
  s = vm.reduce(s, { type: 'userMessage', text: 'Hello there', at: 1100, clientId: 'c1' }, 1100);
  assert.deepEqual(head(s), ['working', 1100], 'busy from the message given back, its time counted from it');
  assert.equal(vm.head(s).runs, false, 'nothing runs yet: the box still sends rather than queues');
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1300 }, 1300);
  assert.deepEqual(head(s), ['working', 1300], 'then the turn that answers it');
  s = vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'completed', at: 1500 }, 1500);
  assert.deepEqual(head(s), ['idle', null], 'idle once the turn ends');
});

test('a message held for the end of a turn keeps a Codex page busy from that end to the turn it starts', () => {
  let s = codex();
  s = vm.reduceAll([{ type: 'userMessage', text: 'First', at: 1100, clientId: 'c1' }, { type: 'turnStart', turnId: 't1', at: 1100 }], s, 1100);
  /* The end of the turn and the held message given back come together, its turn after them. */
  s = vm.reduceAll([{ type: 'turnEnd', turnId: 't1', reason: 'completed', at: 1500 }, { type: 'userMessage', text: 'Queued after', at: 1500, clientId: 'c2' }], s, 1500);
  assert.deepEqual(head(s), ['working', 1500], 'busy between the turns');
  s = vm.reduce(s, { type: 'turnStart', turnId: 't2', at: 1600 }, 1600);
  assert.deepEqual(head(s), ['working', 1600]);
});

test('a Codex page is idle again when the turn for the message does not start, and is not made busy by what is not the user\'s', () => {
  let s = vm.reduce(codex(), { type: 'userMessage', text: 'Fails to start', at: 1100, clientId: 'c1' }, 1100);
  s = vm.reduce(s, { type: 'turnEnd', turnId: '', reason: 'error', at: 1200, error: { kind: 'unavailable', message: 'gone' } }, 1200);
  assert.deepEqual(head(s), ['idle', null], 'a turn that ended before it began takes the message with it');
  const sending = vm.reduce(codex(), { type: 'ui.sending', text: 'A first message' }, 1000);
  assert.deepEqual(head(sending), ['idle', null], 'a first message the page shows as it sends it, not given back yet, is the page\'s own');
  const goal = vm.reduce(codex(), { type: 'userMessage', text: 'Keep the monthly totals right', at: 1100, goal: true }, 1100);
  assert.deepEqual(head(goal), ['idle', null], 'a goal\'s objective, Sent as goal, waits for no turn of its own: Codex starts the goal\'s turn or not');
  for (const engine of ['opencode', 'claude']) {
    const other = vm.reduceAll([{ type: 'ui.agent', engine }, { type: 'userMessage', text: 'Hello', at: 1100 }], vm.initialState(), 1100);
    assert.equal(vm.head(other).status, 'idle', `${engine}: its page goes by its own engine`);
  }
});
