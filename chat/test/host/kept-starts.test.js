// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/host/kept-starts.js: a conversation a supervisor asked for while its agent is not installed is kept with its first
 * message; once the install from the notification finds the program it is started, given that message (tried again
 * while the new conversation does not take it yet), and the supervisor is told once. Nothing is started or said when the
 * notification is dismissed or the install does not find the program, and a kept request goes after a while.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createKeptStarts, askWords, startedWords } = require('../../src/host/kept-starts');

const SUP = { sourceId: 'claude-code', sessionId: '0b0e3c4c-1d1e-4f6a-9b1b-2b8f3c4d5e6f' };

/* `pick`: what the notification answers: 'install' runs `then`, as an install that found the program does; 'failed'
   is an install that did not; 'dismiss' closes it unanswered. */
function setUp({ pick = 'install', delivered = ['submitted'], keepMs = 1000, started = 'thr-1' } = {}) {
  const told = [], deliveries = [], notices = [], starts = [];
  const timers = [];
  const installs = { tell: async (engine, text, { then } = {}) => { told.push({ engine, text }); if (pick === 'install') { await then(); return true; } return false; } };
  const outcomes = delivered.slice();
  const kept = createKeptStarts({ installs, keepMs, retryMs: 1, readyMs: 1000, labelOf: (e) => ({ codex: 'Codex' }[e] || e), keyOf: (e, id) => `${e}:${id}`,
    deliver: async (id, text, engine) => { deliveries.push({ id, text, engine }); return { outcome: outcomes.length > 1 ? outcomes.shift() : outcomes[0], reason: 'not yet' }; },
    notify: async (s, text) => { notices.push({ s, text }); return { outcome: 'submitted' }; },
    setTimeout: (fn, ms) => { const t = { fn, ms, unref() {} }; timers.push(t); return ms <= 5 ? setTimeout(fn, 0) : t; }, clearTimeout: () => {} });
  const start = async () => { starts.push(1); return started; };
  return { kept, told, deliveries, notices, starts, start, timers };
}
const tick = () => new Promise((r) => setTimeout(r, 20));

test('installed from the notification: the conversation starts with the first message, and the supervisor is told once', async () => {
  const s = setUp();
  assert.equal(s.kept.keep('codex', { text: 'Fix the parser.', supervisor: SUP }, s.start), true);
  await tick();
  assert.deepEqual(s.told, [{ engine: 'codex', text: askWords('Codex') }]);
  assert.match(askWords('Codex'), /^Codex is not installed, so the conversation a supervisor asked for has not started\./);
  assert.equal(s.starts.length, 1);
  assert.deepEqual(s.deliveries, [{ id: 'thr-1', text: 'Fix the parser.', engine: 'codex' }]);
  assert.deepEqual(s.notices, [{ s: SUP, text: 'Codex was installed, and the conversation you asked for is open (codex:thr-1). Your first message was delivered to it.' }]);
  assert.equal(s.kept.size(), 0, 'and it is kept no more');
});

test('a conversation that does not take the message yet is asked again; one that never does is said so to the supervisor', async () => {
  const s = setUp({ delivered: ['notReceived', 'notReceived', 'submitted'] });
  s.kept.keep('codex', { text: 'Go.', supervisor: SUP }, s.start);
  await tick();
  await tick();
  assert.equal(s.deliveries.length, 3, 'delivered on the third try');
  assert.equal(s.notices.length, 1);
  assert.match(s.notices[0].text, /Your first message was delivered to it\.$/);
  assert.match(startedWords('Codex', 'codex:x', { outcome: 'refused', reason: 'it is busy' }), /, but your first message did not reach it: it is busy\.$/);
});

test('dismissed, or an install that did not find the program: nothing starts and the supervisor hears nothing; the request goes after a while', async () => {
  for (const pick of ['dismiss', 'failed']) {
    const s = setUp({ pick });
    s.kept.keep('codex', { text: 'Go.', supervisor: SUP }, s.start);
    await tick();
    assert.deepEqual([s.starts.length, s.deliveries.length, s.notices.length, s.kept.size()], [0, 0, 0, 1], String(pick));
    const drop = s.timers.find((t) => t.ms === 1000);
    drop.fn();
    assert.equal(s.kept.size(), 0, 'dropped once its time is up');
  }
});

test('a request with no supervisor is started and given its message, with no notice; one with no words, or too many, is not kept', async () => {
  const s = setUp();
  s.kept.keep('codex', { text: 'Go.', supervisor: null }, s.start);
  await tick();
  assert.deepEqual([s.deliveries.length, s.notices.length], [1, 0]);
  assert.equal(s.kept.keep('codex', { text: '  ' }, s.start), false);
  const many = setUp({ pick: 'dismiss' });
  for (let i = 0; i < 25; i++) many.kept.keep('codex', { text: `m${i}`, supervisor: SUP }, many.start);
  assert.equal(many.kept.size(), 20, 'no more than MAX kept, the oldest going first');
  many.kept.dispose();
  assert.equal(many.kept.size(), 0);
  const none = setUp({ started: '' });
  none.kept.keep('codex', { text: 'Go.', supervisor: SUP }, none.start);
  await tick();
  assert.deepEqual([none.deliveries.length, none.notices.length], [0, 0], 'none started: nothing delivered or said');
});
