// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for `fast` after the model and effort in a reply's figures and over its calls, as Claude Code Plus writes it,
 * when the usage of the reply says it came in fast mode; without that field the figures are as before.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model');

function run(usage) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  for (const ev of [{ type: 'turnStart', turnId: 't1', at: 1, effort: 'medium' }, { type: 'text', delta: 'hi' },
    { type: 'usage', input: 10, output: 5, contextUsed: 15, model: 'claude-opus-5-5', ...usage }, { type: 'turnEnd', reason: 'endTurn', at: 3000 }]) s = vm.reduce(s, ev, 3000);
  return s.items.find((i) => i.kind === 'figures');
}

test('a reply that came in fast mode says fast after its effort', () => {
  const f = run({ fast: true });
  assert.match(f.text, /opus-5-5 medium fast$/);
  assert.equal(f.fast, true);
});

test('without the field, or with it false, the figures are as before', () => {
  assert.match(run({}).text, /opus-5-5 medium$/);
  assert.match(run({ fast: false }).text, /opus-5-5 medium$/);
  assert.equal(run({}).fast, undefined);
});
