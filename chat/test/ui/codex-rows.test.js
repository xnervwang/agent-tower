// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for rows a Codex conversation draws as Codex's own page does: a command left running past a replayed turn,
 * the phases of a reply's text, a finished command's end, a proposed plan and a code review, an image Codex generated,
 * and the context box's work plan line.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const O = require('../../media/agent-own.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

const codex = () => vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
const run = (events, s = codex()) => vm.reduceAll(events, s, 1000);
const ofKind = (s, kind) => s.items.filter((it) => it.kind === kind);

test('a command a replayed turn ended runs again once the engine says it still runs, and ends with its result', () => {
  const replay = run([
    { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'toolCall', id: 'c1', name: 'shell', input: { command: 'sleep 60' }, at: 2 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 3 },
  ]);
  assert.equal(ofKind(replay, 'tool')[0].state, 'aborted');
  const left = run([{ type: 'background', id: 'c1', kind: 'shell', title: 'sleep 60', status: 'running', at: 2 }], replay);
  assert.equal(ofKind(left, 'tool')[0].state, 'running');
  assert.equal(ofKind(left, 'tool')[0].doneAt, null);
  assert.equal(vm.head(left).background.length, 1);
  const ended = run([
    { type: 'toolResult', id: 'c1', content: 'imported', isError: false, at: 9 },
    { type: 'background', id: 'c1', kind: 'shell', title: 'sleep 60', status: 'done', at: 9 },
  ], left);
  assert.equal(ofKind(ended, 'tool')[0].state, 'done');
  assert.equal(ofKind(ended, 'tool')[0].result, 'imported');
});

test('a command left running that ends with no result is no longer drawn running; a stopped one with output stays stopped', () => {
  const s = run([
    { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'toolCall', id: 'c1', name: 'shell', input: { command: 'sleep 60' }, at: 2 },
    { type: 'background', id: 'c1', kind: 'shell', title: 'sleep 60', status: 'running', at: 3 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 4 },
    { type: 'background', id: 'c1', kind: 'shell', title: 'sleep 60', status: 'done', at: 7 },
  ]);
  assert.equal(ofKind(s, 'tool')[0].state, 'done');
  assert.equal(ofKind(s, 'tool')[0].doneAt, 7);
  const stopped = run([
    { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'toolCall', id: 'c2', name: 'shell', input: { command: 'yes' }, at: 2 },
    { type: 'toolResult', id: 'c2', content: 'y', isError: true, at: 3 },
    { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 4 },
    { type: 'background', id: 'c2', kind: 'shell', title: 'yes', status: 'running', at: 5 },
  ]);
  assert.equal(ofKind(stopped, 'tool')[0].state, 'error', 'a row with its result keeps it');
});

test("a reply's texts keep the phase Codex gives them, and texts of two phases are two rows", () => {
  const s = run([
    { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'text', delta: 'Looking at the ', phase: 'commentary', at: 2 },
    { type: 'text', delta: 'tests.', phase: 'commentary' },
    { type: 'text', delta: 'All green.', phase: 'final_answer', at: 3 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 4 },
  ]);
  const texts = ofKind(s, 'text');
  assert.deepEqual(texts.map((t) => [t.text, t.phase]), [['Looking at the tests.', 'commentary'], ['All green.', 'final_answer']]);
  const plain = run([{ type: 'turnStart', turnId: 't1', at: 1 }, { type: 'text', delta: 'a', at: 2 }, { type: 'text', delta: 'b', phase: 'sideways' }]);
  assert.deepEqual(ofKind(plain, 'text').map((t) => [t.text, t.phase]), [['ab', undefined]], 'no phase, or one Codex does not name, is no phase');
});

test("a Codex command that ended well says Success, and one that printed nothing says No output; other agents' say neither", () => {
  assert.deepEqual(O.commandEnd('Codex', true, 'done', 'a\n'), { noOutput: false, success: true });
  assert.deepEqual(O.commandEnd('Codex', true, 'done', ''), { noOutput: true, success: true });
  assert.deepEqual(O.commandEnd('Codex', true, 'error', '  \n'), { noOutput: true, success: false });
  assert.deepEqual(O.commandEnd('Codex', true, 'running', ''), { noOutput: false, success: false }, 'not before it ends');
  assert.deepEqual(O.commandEnd('Codex', true, 'aborted', ''), { noOutput: false, success: false });
  assert.deepEqual(O.commandEnd('Codex', false, 'done', ''), { noOutput: false, success: false }, 'only a command');
  assert.deepEqual(O.commandEnd('Claude Code', true, 'done', ''), { noOutput: false, success: false });
  assert.deepEqual(O.commandEnd('OpenCode', true, 'done', ''), { noOutput: false, success: false });
  assert.match(PAGE, /entry\.endLine\.append\(icon\('check'\), el\('span', null, 'Success'\)\);/);
  assert.match(PAGE, /const ended = O\.commandEnd\(AGENT, P\.isShell\(item\.name\), item\.state, result\);/);
  assert.match(PAGE, /entry\.outBox\.hidden = !\(result \|\| ended\.noOutput\)/, 'the OUT box shows for a command with no output');
  assert.match(PAGE, /entry\.endLine\.hidden = !ended\.success;/);
  assert.match(PAGE, /function showOutput\(entry, result\) \{[\s\S]{0,300}?if \(O\.commandEnd\(AGENT, P\.isShell\(it\.name\), it\.state, result\)\.noOutput\) result = 'No output';/);
  assert.match(CSS, /\.tool-out\.no-output pre \{[^}]*color: var\(--muted\);/);
  assert.match(CSS, /\.tool-end \{[^}]*justify-content: flex-end;/);
});
