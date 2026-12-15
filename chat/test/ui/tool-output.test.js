// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a call prints while it runs (the engine's toolOutput, src/engines/contract.js) shows in its row as it comes,
 * as Codex's page shows a running command's output; the call's toolResult then gives the whole of it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model');

const call = (s) => s.items.find((i) => i.kind === 'tool');
const start = (engine) => vm.reduceAll([
  { type: 'ui.agent', engine },
  { type: 'turnStart', turnId: 't1', at: 1000 },
  { type: 'toolCall', id: 'c1', name: 'shell', input: { command: 'make' }, at: 1001 },
], vm.initialState(), 1001);

test('a running call shows what it printed so far, and its result replaces that', () => {
  let s = start('codex');
  s = vm.reduce(s, { type: 'toolOutput', id: 'c1', delta: 'line 1\n', at: 1002 }, 1002);
  s = vm.reduce(s, { type: 'toolOutput', id: 'c1', delta: 'line 2\n', at: 1003 }, 1003);
  assert.deepEqual([call(s).state, call(s).result], ['running', 'line 1\nline 2\n'], 'shown as it comes, the call still running');
  s = vm.reduce(s, { type: 'toolResult', id: 'c1', content: 'line 1\nline 2\nline 3\n', isError: false, at: 1004 }, 1004);
  assert.deepEqual([call(s).state, call(s).result], ['done', 'line 1\nline 2\nline 3\n'], 'the result gives the whole');
  s = vm.reduce(s, { type: 'toolOutput', id: 'c1', delta: 'late\n', at: 1005 }, 1005);
  assert.equal(call(s).result, 'line 1\nline 2\nline 3\n', 'output after the result adds nothing');
});

test('a call whose turn was stopped still takes what its process prints, until its result', () => {
  let s = start('codex');
  s = vm.reduce(s, { type: 'toolOutput', id: 'c1', delta: 'a\n', at: 1002 }, 1002);
  s = vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 1003 }, 1003);
  assert.equal(call(s).state, 'aborted');
  s = vm.reduce(s, { type: 'toolOutput', id: 'c1', delta: 'b\n', at: 1004 }, 1004);
  assert.equal(call(s).result, 'a\nb\n', 'it goes on growing');
});

test('what a running call prints is cut where a result is, the count of the rest kept up to date', () => {
  let s = start('codex');
  s = vm.reduce(s, { type: 'toolOutput', id: 'c1', delta: 'x'.repeat(19990), at: 1002 }, 1002);
  s = vm.reduce(s, { type: 'toolOutput', id: 'c1', delta: 'y'.repeat(30), at: 1003 }, 1003);
  assert.equal(call(s).result, `${'x'.repeat(19990)}${'y'.repeat(10)}\n… (20 more characters)`);
  s = vm.reduce(s, { type: 'toolOutput', id: 'c1', delta: 'z'.repeat(5), at: 1004 }, 1004);
  assert.equal(call(s).result, `${'x'.repeat(19990)}${'y'.repeat(10)}\n… (25 more characters)`, 'later output only adds to the count');
});

test('output for a call the page does not know, or an empty delta, changes nothing', () => {
  const s = start('codex');
  assert.equal(vm.reduce(s, { type: 'toolOutput', id: 'other', delta: 'a', at: 1002 }, 1002), s);
  assert.equal(vm.reduce(s, { type: 'toolOutput', id: 'c1', delta: '', at: 1002 }, 1002), s);
});
