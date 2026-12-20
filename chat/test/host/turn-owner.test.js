// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* src/host/turn-owner.js: whose turn a conversation's events show. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createTurnOwner, messageOwner } = require('../../src/host/turn-owner');
const line = require('../../../src/message-line');

const peer = line.compose({ title: 'Lead', sourceId: 'codex', sessionId: '019a2b3c-0000-7000-8000-0000000c0de2', text: 'hello' });
const run = (owner, events) => { for (const ev of events) owner.event(ev); return owner.byUser(); };

test('a turn a message from another conversation started, with nothing from the user, is not the user\'s; the next one the user starts is', () => {
  const o = createTurnOwner();
  assert.equal(run(o, [{ type: 'turnStart' }, { type: 'userMessage', text: peer }, { type: 'turnEnd' }]), false);
  assert.equal(run(o, [{ type: 'turnStart' }, { type: 'userMessage', text: 'go on' }, { type: 'turnEnd' }]), true);
  assert.equal(run(o, [{ type: 'turnStart' }, { type: 'userMessage', text: peer }, { type: 'userMessage', text: 'and this' }, { type: 'turnEnd' }]), true,
    'one the user also wrote in stays the user\'s');
});

test('a message that comes before its turnStart, as Codex sends it, counts in the turn that starts next', () => {
  const o = createTurnOwner();
  assert.equal(run(o, [{ type: 'userMessage', text: peer }, { type: 'turnStart' }, { type: 'turnEnd' }]), false);
  assert.equal(run(o, [{ type: 'userMessage', text: 'mine' }, { type: 'turnStart' }, { type: 'turnEnd' }]), true);
});

test('a wake-up\'s message and a synthetic one another session sent are not the user\'s; a turn with no message is', () => {
  assert.equal(messageOwner({ text: '[Wake-up set in this conversation: 5 min]' }), 'other');
  assert.equal(messageOwner({ synthetic: true, origin: 'peer', text: '' }), 'other');
  assert.equal(messageOwner({ synthetic: true, origin: 'other', text: '' }), '');
  assert.equal(messageOwner({ text: 'plain words' }), 'user');
  assert.equal(run(createTurnOwner(), [{ type: 'turnStart' }, { type: 'turnEnd' }]), true);
});

test('a message held behind the running turn counts only in the turn that takes it up', () => {
  const o = createTurnOwner();
  assert.equal(run(o, [{ type: 'turnStart' }, { type: 'userMessage', text: peer }, { type: 'userMessage', text: 'mine', held: true, messageId: 'u1' }, { type: 'turnEnd' }]), false,
    'held, it does not make the running turn the user\'s');
  assert.equal(o.event({ type: 'userMessage', text: 'mine', held: true }), '');
  assert.equal(run(o, [{ type: 'turnStart' }, { type: 'userMessage', text: 'mine', messageId: 'u1' }, { type: 'turnEnd' }]), true);
});

test("a turn that carries no origin, as OpenCode starts one when a sub-agent's report comes back, stays the user's", () => {
  const o = createTurnOwner();
  assert.equal(run(o, [{ type: 'turnStart', turnId: 't1' }, { type: 'turnEnd', turnId: 't1' }]), true);
  assert.equal(run(o, [{ type: 'turnStart', turnId: 't2', unsolicited: true, origin: 'subagent-report' }, { type: 'userMessage', synthetic: true, origin: 'subagent-report', text: 'Done.' }, { type: 'turnEnd', turnId: 't2' }]), true,
    'one Claude Code or Codex marks as a sub-agent\'s report is too: it carries on work the user asked for, as a background task\'s end does');
  assert.equal(run(o, [{ type: 'turnStart', turnId: 't3', unsolicited: true, origin: 'subagent-message' }, { type: 'userMessage', synthetic: true, origin: 'subagent-message', text: 'Halfway.' }, { type: 'turnEnd', turnId: 't3' }]), false,
    'one a message a sub-agent sent while it ran began is not');
});
