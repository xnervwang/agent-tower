// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for what the page judges by the reply of the model each row came from (contract.js replyId), as the Claude Code
 * panel's new look judges by the answer whether a short text is a remark on the calls after it; rows of no reply are
 * judged by their turn. The view keeps each row's reply, and the words of two replies are two rows.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../media/chat.js');
const vm = require('../../src/ui/view-model.js');

const say = (reply, turn = 't1') => ({ remark: true, reply, turn });
const words = (reply, turn = 't1') => ({ reply, turn });
const call = (reply, turn = 't1') => ({ call: true, reply, turn });

test('a remark is a short text the same reply goes on from to call a tool', () => {
  assert.deepEqual(P.remarkPicks([say('A'), call('A')]), [0]);
  assert.deepEqual(P.remarkPicks([say('A'), words('A'), call('A')]), [0], "the reply's thinking or other words between them");
  assert.deepEqual(P.remarkPicks([say('A'), say('A'), call('A')]), [0, 1]);
  assert.deepEqual(P.remarkPicks([say('A'), call('B')]), [], 'a call of the next reply, which began with it');
  assert.deepEqual(P.remarkPicks([say('A'), words('B'), call('B')]), []);
  assert.deepEqual(P.remarkPicks([say('A'), words(''), call('A')]), [], 'a row of no reply between them');
  assert.deepEqual(P.remarkPicks([say('A'), words('A')]), [], 'a reply that called nothing');
  assert.deepEqual(P.remarkPicks([say('A'), call('A'), say('C'), call('C')]), [0, 2]);
});

test('a row of no reply is judged by its turn: a call of its turn right after the text', () => {
  assert.deepEqual(P.remarkPicks([say(''), call('')]), [0]);
  assert.deepEqual(P.remarkPicks([say('A'), call('')]), [0], 'a call whose reply the engine could not tell');
  assert.deepEqual(P.remarkPicks([say(''), call('A')]), [0]);
  assert.deepEqual(P.remarkPicks([say(''), words(''), call('')]), [], 'only right after it');
  assert.deepEqual(P.remarkPicks([say('', 't1'), call('', 't2')]), []);
});

const claude = [{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't1', at: 1000, modelId: 'claude/claude-opus-5-5', effort: 'medium' }];
const rows = (events) => vm.reduceAll([...claude, ...events], vm.initialState(), 9000).items
  .filter((it) => ['text', 'reasoning', 'tool', 'question'].includes(it.kind));

test('a row keeps the reply it came from, and every row of words or thinking has the model, as Claude Code Plus writes it on each row', () => {
  const got = rows([
    { type: 'reasoning', delta: 'Let me look.', at: 1100, replyId: 'msg_1' },
    { type: 'text', delta: 'Checking the folder now.', at: 1200, replyId: 'msg_1' },
    { type: 'toolCall', id: 'c1', name: 'Bash', input: { command: 'ls' }, at: 1300, replyId: 'msg_1' },
    { type: 'toolResult', id: 'c1', content: 'a', isError: false, at: 1400 },
    { type: 'reasoning', delta: '', durationMs: 12000, at: 1450, replyId: 'msg_2' },
    { type: 'text', delta: 'Two files.', at: 1500, replyId: 'msg_2' },
  ]);
  assert.deepEqual(got.map((it) => [it.kind, it.replyId, it.rowModel]), [
    ['reasoning', 'msg_1', 'opus-5-5 medium'],
    ['text', 'msg_1', 'opus-5-5 medium'],
    ['tool', 'msg_1', undefined],
    ['reasoning', 'msg_2', 'opus-5-5 medium'],
    ['text', 'msg_2', 'opus-5-5 medium'],
  ]);
});

test("two replies' words are two rows", () => {
  const got = rows([
    { type: 'text', delta: 'First answer.', at: 1100, replyId: 'msg_1' },
    { type: 'text', delta: 'Second answer.', at: 1200, replyId: 'msg_2' },
    { type: 'text', delta: ' Still the second.', at: 1250, replyId: 'msg_2' },
  ]);
  assert.deepEqual(got.map((it) => [it.text, it.replyId]), [['First answer.', 'msg_1'], ['Second answer. Still the second.', 'msg_2']]);
  assert.equal(rows([{ type: 'text', delta: 'One', at: 1100, replyId: 'msg_1' }, { type: 'text', delta: ' row.', at: 1200 }]).length, 1, 'a delta of no reply goes on the row');
});

test("a question has its call's reply", () => {
  const got = rows([
    { type: 'toolCall', id: 'q1', name: 'AskUserQuestion', input: { questions: [{ question: 'Which?', options: [{ label: 'A' }, { label: 'B' }] }] }, at: 1300, replyId: 'msg_1' },
    { type: 'question', requestId: 'r1', toolId: 'q1', message: 'Which?', schema: { type: 'object', properties: { a: { type: 'string', title: 'Which?' } } }, at: 1300 },
  ]);
  assert.equal(got.find((it) => it.kind === 'question').replyId, 'msg_1');
});
