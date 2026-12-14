// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * historyFor() splits a conversation's history into session records and events. Events that carry a kind of their
 * own (other events, background events) stay events, so a reopened conversation still draws its plan cards, turn
 * diffs, review rows, hook rows and the commands it left running.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { historyFor } = require('../../src/host/history');

test('events with a kind of their own are events, not session records', () => {
  const history = [
    { kind: 'meta', format: 1, id: 's1', cwd: '/w', createdAt: 1, providerId: 'p', modelId: 'm' },
    { type: 'turnStart', turnId: 't1', at: 1000 },
    { type: 'other', kind: 'plan', at: 1001, text: 'Plan' },
    { type: 'other', kind: 'turn/diff/updated', at: 1002 },
    { type: 'other', kind: 'enteredReviewMode', at: 1003 },
    { type: 'background', kind: 'shell', id: 'b1', at: 1004, title: 'npm test', state: 'running' },
    { type: 'turnEnd', at: 1005, stopReason: 'endTurn' },
    { kind: 'title', at: 1006, title: 'Tidy' },
  ];
  const { records, events } = historyFor(history);
  assert.deepEqual(records.map((r) => r.kind), ['meta', 'title']);
  assert.deepEqual(events.map((e) => e.type + (e.kind ? `:${e.kind}` : '')),
    ['turnStart', 'other:plan', 'other:turn/diff/updated', 'other:enteredReviewMode', 'background:shell', 'turnEnd']);
});

test('a plain message without a type is still a message record', () => {
  const { records, events } = historyFor([{ role: 'user', at: 5, content: [{ type: 'text', text: 'hi' }] }]);
  assert.equal(events.length, 0);
  assert.equal(records.length, 1);
  assert.equal(records[0].kind, 'message');
  assert.equal(records[0].at, 5);
});
