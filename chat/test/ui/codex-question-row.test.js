// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that a question Codex's model asks (request_user_input) leaves in the log the row a Claude Code question
 * leaves, as the Claude Code panel draws AskUserQuestion: while it waits, a call drawn as "Question" with the blue
 * ringed dot (media/chat.js P.questionAsking); once it is answered, dismissed or its turn stopped, that call ends and the
 * question's own row takes its place, with the call's start and end and its figures. Codex gives such a question as a
 * request only, with no call of its own, so the page's model (src/ui/view-model.js) makes the call; a replayed question
 * comes settled and gets its call settled too, and a page drawn again from the events the window kept, which time Codex's
 * untimed request and its settling alike, leaves the row without an end. The question card itself is unchanged, and so
 * are the other pages and Codex's other requests.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const P = require('../../media/chat.js');
const { historyFor } = require('../../src/host/history.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const SCHEMA = { type: 'object', properties: { date_format: { type: 'string', title: 'Date format', description: 'Which date format should the report use?',
  oneOf: [{ const: 'ISO 8601', title: 'ISO 8601', description: 'Dates like 2024-03-09' }, { const: 'US', title: 'US', description: 'Dates like 03/09/2024' }] } } };
const MESSAGE = 'Which date format should the report use?';

function run(engine, events) {
  return vm.reduceAll([{ type: 'ui.agent', engine }, ...events], vm.initialState(), 1);
}
const codexStart = [{ type: 'userMessage', text: 'Write the monthly report.', at: 1000 }, { type: 'turnStart', turnId: 't1', at: 1000, modelId: 'codex/gpt-5.5', effort: 'high' }];
const codexAsk = { type: 'question', requestId: 'r1', message: MESSAGE, schema: SCHEMA, source: 'requestUserInput', toolId: 'call_1', blocking: true, at: 2000 };
const claudeStart = [{ type: 'userMessage', text: 'Write the monthly report.', at: 1000 }, { type: 'turnStart', turnId: 't1', at: 1000 }];
const claudeAsk = [{ type: 'toolCall', id: 'toolu_1', name: 'AskUserQuestion', input: { questions: [{ question: MESSAGE, header: 'Date format', options: [{ label: 'ISO 8601' }, { label: 'US' }] }] }, at: 2000 },
  { type: 'question', requestId: 'r1', message: MESSAGE, schema: SCHEMA, toolId: 'toolu_1', at: 2000 }];

const callOf = (s) => s.items.find((it) => it.kind === 'tool');
const questionOf = (s) => s.items.find((it) => it.kind === 'question');
const kinds = (s) => s.items.map((it) => it.kind);

test("a question Codex's model asks has, while it waits, the call a Claude Code question has: drawn as Question with the ringed dot", () => {
  const s = run('codex', [...codexStart, codexAsk]);
  const call = callOf(s);
  const q = questionOf(s);
  assert.ok(call, 'a call for it in the log');
  assert.deepEqual(kinds(s), kinds(run('claude', [...claudeStart, ...claudeAsk])), 'in the order a Claude Code page has them: the call, then its question');
  assert.equal(call.questionItem, q.id);
  assert.equal(q.toolId, call.toolId);
  assert.equal(call.state, 'running');
  assert.equal(call.at, 2000, 'its time is the question\'s');
  assert.ok(P.questionAsking(call, q), "the page draws it as the waiting question's row, its time and Question");
  assert.match(call.callFigures, /gpt-5\.5 high/, "its time line's figures, as a call of the turn has them");
  assert.equal(vm.head(s).status, 'waiting', 'the conversation waits on it as before');
  assert.equal(q.decision, null, 'its card still asks');
});

test("answered, the call ends and the question's row takes its place with the question, the answer, and the call's end", () => {
  const s = run('codex', [...codexStart, codexAsk, { type: 'questionSettled', requestId: 'r1', action: 'accept', answer: { date_format: 'ISO 8601' }, at: 9000 }]);
  const call = callOf(s);
  const q = questionOf(s);
  assert.equal(call.state, 'done');
  assert.equal(call.doneAt, 9000);
  assert.equal(P.questionAsking(call, q), false, "the call's row gives way to the question's");
  assert.equal(q.decision, 'answered');
  assert.equal(q.doneAt, 9000, 'its time line runs from the question to its answer, as a Claude Code question\'s does');
  assert.deepEqual(q.answer, { date_format: 'ISO 8601' });
  assert.equal(q.fields[0].description, MESSAGE);
  assert.deepEqual(q.fields[0].options.map((o) => o.label), ['ISO 8601', 'US']);
  const claude = run('claude', [...claudeStart, ...claudeAsk, { type: 'questionSettled', requestId: 'r1', action: 'accept' }, { type: 'toolResult', id: 'toolu_1', content: 'ISO 8601', at: 9000 }]);
  assert.deepEqual([callOf(s).state, q.decision, q.doneAt], [callOf(claude).state, questionOf(claude).decision, questionOf(claude).doneAt], 'as a Claude Code page has it');
  assert.equal(vm.head(s).status, 'working');
});

test("dismissed with Esc, or settled as its turn is stopped, the call ends as a Claude Code question's dismissed call", () => {
  for (const action of ['cancel', 'decline']) {
    const s = run('codex', [...codexStart, codexAsk, { type: 'questionSettled', requestId: 'r1', action, at: 5000 }, { type: 'turnEnd', reason: 'aborted', at: 5100 }]);
    const call = callOf(s);
    const q = questionOf(s);
    assert.equal(call.state, 'error', action);
    assert.equal(call.doneAt, 5000, action);
    assert.equal(q.decision, 'dismissed', action);
    assert.equal(q.doneAt, 5000, action);
    assert.equal(P.questionAsking(call, q), false, action);
  }
  const ended = run('codex', [...codexStart, codexAsk, { type: 'turnEnd', reason: 'aborted', at: 5100 }]);
  assert.equal(callOf(ended).state, 'aborted', 'a turn that ends before it is settled stops its call');
  assert.equal(P.questionAsking(callOf(ended), questionOf(ended)), false);
});

test('a question Codex answers by itself when nobody does ends its call when its time is up', () => {
  const s = run('codex', [...codexStart, { ...codexAsk, blocking: false, autoResolveMs: 60000 }, { type: 'questionSettled', requestId: 'r1', action: 'cancel', timedOut: true, at: 62000 }]);
  assert.equal(callOf(s).state, 'error');
  assert.equal(questionOf(s).doneAt, 62000);
});

test('a replayed question, which comes settled with its answer, has its call settled too, and its end from the settling after it', () => {
  const replayed = { type: 'question', requestId: 'ask:t1:call_1', message: MESSAGE, schema: SCHEMA, settled: 'accept', answer: { date_format: 'US' }, at: 2000 };
  const timed = run('codex', [...codexStart, replayed, { type: 'questionSettled', requestId: 'ask:t1:call_1', action: 'accept', answer: { date_format: 'US' }, at: 7000 }]);
  assert.deepEqual([callOf(timed).state, callOf(timed).doneAt, questionOf(timed).doneAt, questionOf(timed).decision], ['done', 7000, 7000, 'answered'],
    'the time Codex gave the model the answer, which a replay gives with its settling, ends the call and the row');
  assert.equal(timed.items.filter((it) => it.kind === 'tool').length, 1, 'still one call');
  const s = run('codex', [...codexStart, replayed]);
  const call = callOf(s);
  const q = questionOf(s);
  assert.ok(call);
  assert.equal(call.questionItem, q.id);
  assert.equal(call.state, 'done');
  assert.equal(q.decision, 'answered');
  assert.deepEqual(q.answer, { date_format: 'US' });
  assert.equal(P.questionAsking(call, q), false);
  assert.match(call.callFigures, /gpt-5\.5 high/, "the answered row's figures");
  assert.equal(q.doneAt, undefined, 'without that settling (a call with no output), no end');
  assert.equal(call.doneAt, null, 'nor for its call');
});

test("Codex's request and its settling come untimed: timed as they reach the page, the row runs to the answer; drawn again from the events kept, it has no end", () => {
  const untimed = { ...codexAsk };
  delete untimed.at;
  const settledUntimed = { type: 'questionSettled', requestId: 'r1', action: 'accept', answer: { date_format: 'ISO 8601' } };
  let live = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  for (const ev of codexStart) live = vm.reduce(live, ev);
  live = vm.reduce(live, untimed, 2000);
  live = vm.reduce(live, settledUntimed, 9000);
  assert.deepEqual([questionOf(live).at, questionOf(live).doneAt, callOf(live).doneAt], [2000, 9000, 9000], 'each at the time the page got it');
  const kept = historyFor([...codexStart, untimed, settledUntimed]).events;
  const again = run('codex', kept);
  assert.equal(questionOf(again).at, 1000, 'the time of the event before it');
  assert.equal(questionOf(again).doneAt, undefined, 'no end at its own start');
  assert.equal(callOf(again).state, 'done');
  assert.equal(callOf(again).doneAt, null);
});

test("Codex's other requests and the other pages are left as they are", () => {
  const form = run('codex', [...codexStart, { type: 'question', requestId: 'r2', message: 'importer: details', schema: SCHEMA, source: 'elicitation', server: 'importer', at: 2000 }]);
  assert.equal(callOf(form), undefined, "an MCP server's form has no call");
  const approval = run('codex', [...codexStart, { ...codexAsk, approval: { tool: 'mcp__ledger__delete_rows' } }]);
  assert.equal(callOf(approval), undefined, "Codex asking through a question to approve an MCP tool's call has none");
  const claude = run('claude', [...claudeStart, ...claudeAsk]);
  assert.equal(claude.items.filter((it) => it.kind === 'tool').length, 1, "a Claude Code question keeps its one call");
  const loose = run('claude', [...claudeStart, { type: 'question', requestId: 'r3', message: MESSAGE, schema: SCHEMA, at: 2000 }]);
  assert.equal(callOf(loose), undefined, 'a Claude Code question with no call gets none');
  const opencode = run('opencode', [...claudeStart, { type: 'question', requestId: 'r4', message: MESSAGE, schema: SCHEMA, at: 2000 }]);
  assert.equal(callOf(opencode), undefined, 'nor does an OpenCode one');
});

test("the page draws the waiting call as Question, hides it once its question is settled, and gives the question's row its figures", () => {
  assert.match(PAGE, /entry\.name\.textContent = asking \? 'Question' : /);
  assert.match(PAGE, /entry\.el\.hidden = !!item\.questionItem && !asking;/);
  assert.match(PAGE, /if \(asked && asked\.qBox && asked\.time && !asking\) \{ asked\.figuresFrom = item; callFiguresInto\(asked, item\); \}/);
  assert.match(PAGE, /if \(item\.decision\) stampIn\(entry\.time, item, item\.doneAt \? `\$\{stamp\(item\.at\)\}→\$\{clock\(item\.doneAt\)\}` : ''\);/);
  assert.match(PAGE, /if \(AGENT === 'Claude Code' \|\| \(AGENT === 'Codex' && !cxOwn\)\) ccAskCard\(entry\);/, "the card is Claude Code's card, as before");
});
