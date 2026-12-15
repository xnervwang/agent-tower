// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * historyFrom (chat/src/host/history-from.js): the events that come while history() reads are given after it, without
 * the ones the history already has, except a message the agent took up that the history gave as still held.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('events');
const { historyFrom } = require('../../src/host/history-from');

/* A conversation whose history() answers `events` after emitting `during`. */
function conversation(events, during) {
  const e = new EventEmitter();
  return {
    on: (fn) => { e.on('event', fn); return () => e.removeListener('event', fn); },
    async history() { for (const ev of during) e.emit('event', ev); return events; },
  };
}

test('an event the history has is left out of what came while it read, and the rest come in order', async () => {
  const conv = conversation([{ type: 'userMessage', messageId: 'u1', text: 'a' }],
    [{ type: 'userMessage', messageId: 'u1', text: 'a' }, { type: 'text', delta: 'b' }, { type: 'userMessage', messageId: 'u2', text: 'c' }]);
  const r = await historyFrom(conv);
  assert.deepEqual(r.took().map((ev) => ev.messageId || ev.delta), ['b', 'u2']);
});

test('a message the history gives as held and the agent takes up while it reads comes after it, and a second held copy does not', async () => {
  const conv = conversation([{ type: 'userMessage', messageId: 'u1', text: 'a', held: true }],
    [{ type: 'userMessage', messageId: 'u1', text: 'a', held: true }, { type: 'userMessage', messageId: 'u1', text: 'a' }]);
  const r = await historyFrom(conv);
  assert.deepEqual(r.took(), [{ type: 'userMessage', messageId: 'u1', text: 'a' }]);
});
