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

test('past what a result shows, a running call keeps the end of what it printed, after a line that says its start was cut', () => {
  const CUT = '[output truncated]\n';
  let s = start('codex');
  s = vm.reduce(s, { type: 'toolOutput', id: 'c1', delta: 'x'.repeat(19990), at: 1002 }, 1002);
  s = vm.reduce(s, { type: 'toolOutput', id: 'c1', delta: 'y'.repeat(30), at: 1003 }, 1003);
  assert.equal(call(s).result, `${CUT}${'x'.repeat(19970)}${'y'.repeat(30)}`, 'its last 20000 characters, as Codex\'s page keeps them');
  s = vm.reduce(s, { type: 'toolOutput', id: 'c1', delta: 'z'.repeat(5), at: 1004 }, 1004);
  assert.equal(call(s).result, `${CUT}${'x'.repeat(19965)}${'y'.repeat(30)}${'z'.repeat(5)}`, 'and goes on keeping its end');
  s = vm.reduce(s, { type: 'toolResult', id: 'c1', content: 'whole', isError: false, at: 1005 }, 1005);
  assert.equal(call(s).result, 'whole', 'the result gives the whole, with no such line');
});

test('what the agent did not pass on before a delta is not shown as if it had been printed next to what came before', () => {
  let s = start('codex');
  s = vm.reduce(s, { type: 'toolOutput', id: 'c1', delta: 'early\n', at: 1002 }, 1002);
  s = vm.reduce(s, { type: 'toolOutput', id: 'c1', delta: 'late\n', skipped: 50000, at: 1003 }, 1003);
  assert.equal(call(s).result, '[output truncated]\nlate\n', 'only what came after the cut, under the line that says so');
});

test('a running call cut in the middle of a character written as two code units starts after it', () => {
  let s = start('codex');
  s = vm.reduce(s, { type: 'toolOutput', id: 'c1', delta: `a${'\u{1F600}'.repeat(10000)}b`, at: 1002 }, 1002);
  const kept = call(s).result.slice('[output truncated]\n'.length);
  assert.ok(!/^[\udc00-\udfff]/.test(kept), 'no half character first');
  assert.ok(kept.endsWith('b'));
});

test('on a Codex page chat.js writes a running command whole, and its box does not open in an editor on a click, as Codex\'s page', () => {
  const PAGE = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
  assert.match(PAGE, /const live = !!CT && shell && it\.state === 'running';\n[\s\S]{0,1200}?\n\s*let fold = shell && !entry\.outAll && !live \? foldOf\(result\) : null;/,
    'not first folded to its first lines, which the Codex timeline would write over');
  assert.match(PAGE, /const cut = \(\) => !\(CT && entry\.item && P\.isShell\(entry\.item\.name\) && \(part === 'output' \|\| entry\.item\.state === 'running'\)\)\n\s*&& P\.partCut\(/,
    'a click on it opens nothing while it runs, nor on its output, on a Codex page');
});

test('output for a call the page does not know, or an empty delta, changes nothing', () => {
  const s = start('codex');
  assert.equal(vm.reduce(s, { type: 'toolOutput', id: 'other', delta: 'a', at: 1002 }, 1002), s);
  assert.equal(vm.reduce(s, { type: 'toolOutput', id: 'c1', delta: '', at: 1002 }, 1002), s);
});
