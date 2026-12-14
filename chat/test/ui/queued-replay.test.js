// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the Queued row above the message box: a message sent while a turn runs leaves it once the agent takes
 * it, also when Claude Code gives the message back with the files that went with it after its text.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model.js');

const T = 1700000000000;
function running(engine) {
  const s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
  return vm.reduceAll([{ type: 'userMessage', text: 'first', at: T }, { type: 'turnStart', turnId: 't1', at: T }], s, T);
}

test('a queued message leaves the Queued row when it comes back with the files that went with it', () => {
  let s = running('claude');
  s = vm.reduce(s, { type: 'ui.queued', text: 'and add a test' }, T + 1);
  s = vm.reduce(s, { type: 'ui.queued', text: 'then run it' }, T + 2);
  assert.deepEqual(s.queued.map((q) => q.text), ['and add a test', 'then run it']);
  s = vm.reduceAll([{ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T + 3 }, { type: 'userMessage', text: 'and add a test\n\n@/w/src/sum.js', at: T + 4 }], s, T + 4);
  assert.deepEqual(s.queued.map((q) => q.text), ['then run it'], 'the open file Claude Code was told of follows the text');
  s = vm.reduce(s, { type: 'userMessage', text: 'then run it', at: T + 5 }, T + 5);
  assert.deepEqual(s.queued, [], 'the one with no file, by its text');
});

test('a message whose text only starts like a queued one does not take its place', () => {
  let s = running('claude');
  s = vm.reduce(s, { type: 'ui.queued', text: 'fix' }, T + 1);
  s = vm.reduce(s, { type: 'userMessage', text: 'fix the build', at: T + 2 }, T + 2);
  assert.deepEqual(s.queued.map((q) => q.text), ['fix'], 'not followed by a line end');
  s = vm.reduce(s, { type: 'ui.queued', text: 'fix the build' }, T + 3);
  s = vm.reduce(s, { type: 'userMessage', text: 'fix the build', at: T + 4 }, T + 4);
  assert.deepEqual(s.queued.map((q) => q.text), ['fix'], 'the one with the same text goes first');
});
