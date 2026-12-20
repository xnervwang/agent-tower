// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Implement this plan? on an OpenCode page (media/opencode-plan.js, chat.js paintImplement): asked about the last
 * turn after your last message when it ran in plan mode, ended as it should and said something, while the conversation
 * is idle and still in plan mode, once for each such turn; a Codex page asks as before.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/opencode-plan.js');
const vm = require('../../src/ui/view-model');
const { at: pageAt } = require('./page-order');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
/* The turn's rows after your message; the page gives them with that message first (chat.js paintImplement). */
const YOURS = { kind: 'user', turn: 't1' };
const ROWS = [
  { kind: 'text', turn: 't1', text: 'Plan: 1. read the test 2. fix the sum.', replyId: 'msg_a' },
  { kind: 'figures', turn: 't1', reason: 'endTurn', mode: 'plan' },
];
const ask = (rows, how = {}) => P.implementTarget([YOURS, ...rows], { idle: true, mode: 'plan', ...how });

test('the turn after your last message, run in plan mode and ended as it should, is asked about by its last words\' message', () => {
  assert.equal(ask(ROWS), 'msg_a');
  assert.equal(ask(ROWS, { idle: false }), '', 'not while a turn runs');
  assert.equal(ask(ROWS, { mode: 'build' }), '', 'not once the conversation has left plan mode');
  assert.equal(ask(ROWS, { answered: new Set(['msg_a']) }), '', 'not again once answered');
  assert.equal(ask([ROWS[0], { ...ROWS[1], mode: 'build' }]), '', 'not for a turn run in build');
  assert.equal(ask([ROWS[0], { ...ROWS[1], reason: 'aborted' }]), '', 'not for a turn you stopped');
  assert.equal(ask([ROWS[0], { ...ROWS[1], reason: 'error' }]), '', 'not for a turn that failed');
  assert.equal(ask([ROWS[1]]), '', 'not for a turn that said nothing');
  assert.equal(ask([{ ...ROWS[0], hidden: true }, ROWS[1]]), '', 'nor for one whose words the page does not draw');
  assert.equal(ask([ROWS[0]]), '', 'not before the turn has ended');
  assert.equal(ask([...ROWS, { kind: 'user', turn: 't2' }]), '', 'not for a turn before your last message');
  assert.equal(P.implementTarget(ROWS, { idle: true, mode: 'plan' }), 'msg_a', 'nor does it need your message first');
  assert.equal(ask([{ ...ROWS[0], replyId: '' }, ROWS[1]]), 'turn:t1', 'by the turn where its words name no message');
  assert.equal(ask([...ROWS, { kind: 'text', turn: 't2', text: 'Done.', replyId: 'msg_b' }, { kind: 'figures', turn: 't2', reason: 'endTurn', mode: 'build' }]), '',
    'not once a later turn, run in build, has ended');
  assert.equal(P.modeOf([{ id: 'effort', value: 'low' }, { id: 'mode', value: 'plan' }]), 'plan');
  assert.equal(P.modeOf([]), '');
});

test("the view model's rows of a plan mode turn give the page what it asks by", () => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'opencode' }, 1);
  s = vm.reduceAll([
    { type: 'turnStart', turnId: 't1', at: 1, modelId: 'p/m', mode: 'plan' },
    { type: 'userMessage', text: 'Plan the fix.', at: 1 },
    { type: 'text', delta: 'Plan: read, then fix.', replyId: 'msg_a' },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 3 },
  ], s, 2);
  /* As the page gives them: from your last message on, that message first. */
  const tail = s.items.slice(s.items.findIndex((it) => it.kind === 'user'));
  assert.equal(tail[0].kind, 'user');
  assert.equal(P.implementTarget(tail, { idle: s.status === 'idle', mode: 'plan' }), 'msg_a');
  const figures = s.items.find((it) => it.kind === 'figures');
  assert.equal(figures.mode, 'plan');
  const plain = vm.reduceAll([{ type: 'turnStart', turnId: 't2', at: 1 }, { type: 'turnEnd', turnId: 't2', reason: 'endTurn', at: 2 }], vm.initialState(), 2);
  assert.equal('mode' in plain.items.find((it) => it.kind === 'figures'), false, 'a turn that names no mode keeps none');
});

test('the page asks it on an OpenCode page by the turn, and on a Codex page by the plan as before', () => {
  assert.match(PAGE, /const OP = AGENT === 'OpenCode' && window\.OpenCodePlan \? window\.OpenCodePlan : null;/);
  assert.ok(PAGE.indexOf('const OP = AGENT') > PAGE.indexOf('const AGENT = '), 'made once the page knows its agent: read before, the page stops as it starts');
  assert.match(PAGE, /const id = !caps\.implementPlan \? '' : OP \? OP\.implementTarget\(tail, \{ idle: !!head && head\.status === 'idle', mode: OP\.modeOf\(lastOptions\), answered: planAnswered \}\)\n\s*: T\.implementTarget\(tail, \{ idle: !!head && head\.status === 'idle', plan: T\.planOn\(lastOptions\), answered: planAnswered \}\);/);
  assert.match(PAGE, /tail\.unshift\(\{ id: it\.id, kind: it\.kind, otherKind: it\.otherKind, state: it\.state,\n[^\n]*\n\s*if \(it\.kind === 'user'\) break;/, 'the page gives the rows from your last message on, that message first');
  assert.match(PAGE, /\.\.\.\(OP \? \{ turn: it\.turn, reason: it\.reason, mode: it\.mode, replyId: it\.replyId, text: it\.kind === 'text' \? it\.text : '', hidden: it\.hidden === true \} : \{\}\)/);
  assert.ok(pageAt('opencode-plan.js') > 0 && pageAt('opencode-plan.js') < pageAt('chat.js'), 'loaded before the page script');
});
