// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for how a turn that failed because its agent's program could not be started reads on the page: an error of
 * kind 'notStarted' (src/contracts.js) shows its message alone, which says what happened and what to change, where an
 * error of the model keeps its label.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model');
const { ERROR_KINDS } = require('../../src/contracts');
const engine = require('../../../src/engines/contract');

const NOT_FOUND = 'Claude Code was not found at /opt/claude/bin/claude. Install it, or set agentTower.chat.claude.channels to where it is.';

function failed(error) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' }, 1);
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1 }, 1);
  s = vm.reduce(s, { type: 'userMessage', text: 'hello', at: 1 }, 1);
  s = vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'error', error, at: 2 }, 2);
  return s.items.filter((it) => it.kind === 'notice' || it.error).map((it) => it.text || vm.errorText(it.error)).filter(Boolean);
}

test('a program that could not be started is said without a label; an error of the model keeps its own', () => {
  assert.equal(vm.errorText({ kind: 'notStarted', message: NOT_FOUND }), NOT_FOUND);
  assert.equal(vm.errorText({ kind: 'unavailable', message: 'Overloaded' }), 'Model unavailable: Overloaded');
  assert.ok(failed({ kind: 'notStarted', message: NOT_FOUND }).some((t) => t === NOT_FOUND || t.endsWith(NOT_FOUND) && !/Model unavailable/.test(t)));
  assert.ok(!failed({ kind: 'notStarted', message: NOT_FOUND }).some((t) => /Model unavailable/.test(t)));
});

test('a program that quit while a turn ran is said without a label too', () => {
  const EXITED = 'Claude Code exited with code 1.';
  assert.equal(vm.errorText({ kind: 'exited', message: EXITED }), EXITED);
  assert.ok(failed({ kind: 'exited', message: EXITED }).includes(EXITED));
  assert.ok(!failed({ kind: 'exited', message: EXITED }).some((t) => /Model unavailable/.test(t)));
});

test('the kinds are in both contracts', () => {
  for (const kind of ['notStarted', 'exited']) {
    assert.ok(ERROR_KINDS.includes(kind), kind);
    assert.ok(engine.ERROR_KINDS.includes(kind), kind);
  }
});
