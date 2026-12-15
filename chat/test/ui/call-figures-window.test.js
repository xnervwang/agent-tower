// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The context over a Claude Code call's row is a share of the window, as under its reply and as Claude Code Plus writes
 * it over the panel's tool calls. A conversation's first turn learns its model's window only from the program's result
 * at the turn's end: until then a call shows no share, as Claude Code Plus writes none with no window, and once the
 * window is known each call of the turn shows its share of the context as it stood at that call (view-model
 * callFigures, the 'usage' reducer).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model');

const rows = (s) => s.items.filter((it) => it.kind === 'tool' || it.kind === 'figures').map((it) => (it.kind === 'tool' ? [it.name, it.callFigures] : ['reply', it.text]));
const usage = (contextUsed, more = {}) => ({ type: 'usage', input: 10, output: 5, contextUsed, ...more });
const FIRST = [
  { type: 'ui.agent', engine: 'claude' },
  { type: 'turnStart', turnId: 't1', at: 1000, modelId: 'claude/claude-opus-5-5', effort: 'medium' },
  { type: 'toolCall', id: 'b1', name: 'Bash', input: { command: 'python3 -c 1', description: 'Print numbers' }, at: 1100 }, usage(20100),
  { type: 'toolResult', id: 'b1', content: 'ok', at: 1200 },
  { type: 'toolCall', id: 'b2', name: 'Read', input: { file_path: 'f.txt' }, at: 1300 }, usage(30000),
  { type: 'toolResult', id: 'b2', content: 'ok', at: 1400 },
  { type: 'text', delta: 'L1DONE', at: 1500 },
];

test("a first turn's calls show no context before the window is known, not a count of tokens", () => {
  const s = vm.reduceAll(FIRST, vm.initialState(), 1600);
  assert.deepEqual(rows(s), [['Bash', 'opus-5-5 medium'], ['Read', 'opus-5-5 medium']]);
});

test("once the turn's result gives the window, each call of the turn shows its share as the reply does", () => {
  const s = vm.reduceAll([...FIRST, usage(31000, { contextWindow: 1000000, costUsd: 0.107 }), { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 6000 }], vm.initialState(), 7000);
  assert.deepEqual(rows(s), [['Bash', 'ctx 2% · opus-5-5 medium'], ['Read', 'ctx 3% · opus-5-5 medium'], ['reply', '5s · ctx 3% · cost $0.107 · opus-5-5 medium']],
    "each call's share is of the context as it stood at that call");
});

test('a turn that knows its window from the start writes the share at once, and a later turn keeps the window', () => {
  const s = vm.reduceAll([...FIRST, usage(31000, { contextWindow: 200000, costUsd: 0.05 }), { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 6000 },
    { type: 'ui.model', model: { id: 'claude/claude-opus-5-5', name: 'Opus 5.5', contextWindow: 200000 } },
    { type: 'turnStart', turnId: 't2', at: 7000, modelId: 'claude/claude-opus-5-5', effort: 'medium' },
    { type: 'toolCall', id: 'b3', name: 'Bash', input: { command: 'ls' }, at: 7100 }, usage(40000)], vm.initialState(), 8000);
  assert.deepEqual(rows(s).pop(), ['Bash', 'ctx 20% · cost $0.050 · opus-5-5 medium']);
});

test('a turn that ends with no window leaves its calls with no context', () => {
  const s = vm.reduceAll([...FIRST, { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 6000 }], vm.initialState(), 7000);
  assert.deepEqual(rows(s).slice(0, 2), [['Bash', 'opus-5-5 medium'], ['Read', 'opus-5-5 medium']]);
});

test('another agent\'s call with no window keeps its count of tokens', () => {
  const s = vm.reduceAll([{ type: 'ui.agent', engine: 'opencode' }, { type: 'turnStart', turnId: 't1', at: 1000, modelId: 'fake/fake-small' },
    { type: 'toolCall', id: 'a', name: 'read_file', input: { path: 'x' }, at: 1100 }, usage(4320)], vm.initialState(), 2000);
  assert.deepEqual(rows(s), [['read_file', 'ctx 4.3k · fake-small']]);
});
