// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply's figures name the effort it ran at: the turnEnd's `effort` where the engine gives it (Claude Code reads it
 * back after /effort <level> and from the transcript), else the effort the turn started with.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model');

const turn = (start, end) => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', modelId: 'claude-opus-5-5', ...start }, { type: 'text', delta: 'Done.' }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', ...end }], s, 1000);
  return s.items.find((x) => x.kind === 'figures');
};

test("the reply's effort is the one the turn's end names, else the one it started with", () => {
  assert.equal(turn({ effort: 'medium' }, { effort: 'low' }).effort, 'low');
  assert.equal(turn({ effort: 'medium' }, {}).effort, 'medium');
  assert.equal(turn({}, { effort: ' high ' }).effort, 'high');
  assert.equal(turn({ effort: 'medium' }, { effort: '' }).effort, 'medium', 'an empty one says nothing');
  assert.equal(turn({ effort: 'medium' }, { effort: 7 }).effort, 'medium', 'only text');
  assert.match(turn({ effort: 'medium' }, { effort: 'low' }).text, /\blow\b/, 'and the figures line says it');
});
