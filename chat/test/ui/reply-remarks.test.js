// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for what the page judges by the reply of the model each row came from (contract.js replyId), as the Claude Code
 * panel's new look and Claude Code Plus judge by the answer: whether a short text is a remark on the calls after it,
 * and which row of each reply has the model after its time. Rows of no reply are judged by their turn, as before.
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

test("the model goes after the time of each reply's first row of words or thinking, as Claude Code Plus writes it", () => {
  const got = rows([
    { type: 'reasoning', delta: 'Let me look.', at: 1100, replyId: 'msg_1' },
    { type: 'text', delta: 'Checking the folder now.', at: 1200, replyId: 'msg_1' },
    { type: 'toolCall', id: 'c1', name: 'Bash', input: { command: 'ls' }, at: 1300, replyId: 'msg_1' },
    { type: 'toolResult', id: 'c1', content: 'a', isError: false, at: 1400 },
    { type: 'text', delta: 'Two files.', at: 1500, replyId: 'msg_2' },
  ]);
  assert.deepEqual(got.map((it) => [it.kind, it.replyId, it.rowModel]), [
    ['reasoning', 'msg_1', 'opus-5-5 medium'],
    ['text', 'msg_1', ''],
    ['tool', 'msg_1', undefined],
    ['text', 'msg_2', 'opus-5-5 medium'],
  ]);
});

test("a reply that follows a thinking row of another reply has the model, which the turn's rule left out", () => {
  const got = rows([
    { type: 'reasoning', delta: 'Search first.', at: 1100, replyId: 'msg_1' },
    { type: 'toolCall', id: 'c1', name: 'ToolSearch', input: { query: 'x' }, at: 1200, replyId: 'msg_1' },
    { type: 'toolResult', id: 'c1', content: 'found', isError: false, at: 1300 },
    { type: 'text', delta: 'Found it.', at: 1400, replyId: 'msg_2' },
  ]);
  assert.deepEqual(got.map((it) => [it.kind, it.rowModel]), [['reasoning', 'opus-5-5 medium'], ['text', 'opus-5-5 medium']], 'the hidden call shows no row between them');
});

test("two replies' words are two rows, each with the model", () => {
  const got = rows([
    { type: 'text', delta: 'First answer.', at: 1100, replyId: 'msg_1' },
    { type: 'text', delta: 'Second answer.', at: 1200, replyId: 'msg_2' },
    { type: 'text', delta: ' Still the second.', at: 1250, replyId: 'msg_2' },
  ]);
  assert.deepEqual(got.map((it) => [it.text, it.rowModel]), [['First answer.', 'opus-5-5 medium'], ['Second answer. Still the second.', 'opus-5-5 medium']]);
  assert.equal(rows([{ type: 'text', delta: 'One', at: 1100, replyId: 'msg_1' }, { type: 'text', delta: ' row.', at: 1200 }]).length, 1, 'a delta of no reply goes on the row');
});

test("a thinking row without words of a reply after the first has none; a question has its call's reply", () => {
  const got = rows([
    { type: 'text', delta: 'Thinking it over.', at: 1100, replyId: 'msg_1' },
    { type: 'reasoning', delta: '', durationMs: 12000, at: 1200, replyId: 'msg_1' },
    { type: 'toolCall', id: 'q1', name: 'AskUserQuestion', input: { questions: [{ question: 'Which?', options: [{ label: 'A' }, { label: 'B' }] }] }, at: 1300, replyId: 'msg_1' },
    { type: 'question', requestId: 'r1', toolId: 'q1', message: 'Which?', schema: { type: 'object', properties: { a: { type: 'string', title: 'Which?' } } }, at: 1300 },
  ]);
  const thought = got.find((it) => it.kind === 'reasoning');
  assert.equal(thought.rowModel, '');
  assert.equal(got.find((it) => it.kind === 'question').replyId, 'msg_1');
});
