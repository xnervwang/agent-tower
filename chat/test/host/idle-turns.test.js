// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The gate a turn of Agent Tower's waits at in an OpenCode conversation (src/host/idle-turns.js): never into a running
   turn, never right after one, never to a conversation no page shows or to another one, one turn at a time. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createIdleTurns, SETTLE_MS } = require('../../src/host/idle-turns');

/* A clock and timers that only move when the test says. */
function clock(start = 1_800_000_000_000) {
  let t = start;
  let seq = 0;
  const due = new Map();
  const timers = {
    setTimeout: (fn, ms) => { const id = ++seq; due.set(id, { at: t + Math.max(0, ms), fn }); return id; },
    clearTimeout: (id) => { due.delete(id); },
  };
  const advance = async (ms) => {
    const end = t + ms;
    for (;;) {
      const next = [...due.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > end) break;
      due.delete(next[0]);
      t = next[1].at;
      next[1].fn();
      await new Promise((r) => setImmediate(r));
    }
    t = end;
    await new Promise((r) => setImmediate(r));
  };
  return { now: () => t, timers, advance, pending: () => due.size };
}

/* An OpenCode conversation as the gate sees it: `id`, `status`, on(), send(); a sent message runs a turn that ends when
   the test calls finish(). */
function conversation(id = 'ses_fakeGateConv0001') {
  const subs = new Set();
  const conv = {
    id, status: 'idle', sent: [], notices: [], finish: null,
    on(fn) { subs.add(fn); return () => subs.delete(fn); },
    emit(ev) { for (const fn of [...subs]) fn(ev); },
    listeners: () => subs.size,
    send(text) {
      conv.sent.push(text);
      conv.status = 'working';
      conv.emit({ type: 'turnStart' });
      conv.emit({ type: 'userMessage', text });
      return new Promise((resolve) => { conv.finish = (reason = 'endTurn') => { conv.status = 'idle'; const end = { type: 'turnEnd', reason }; conv.emit(end); resolve(end); }; });
    },
  };
  return conv;
}

test('a turn waits SETTLE_MS after the page opens, and then goes on the next tick', async () => {
  const c = clock();
  const turns = createIdleTurns({ now: c.now, timers: c.timers });
  const conv = conversation();
  const { gate } = turns.open(conv);
  let ran = 0;
  gate.whenReady(() => { ran++; });
  assert.equal(gate.ready(), false, 'not right as a page opens or a window restores its tabs');
  await c.advance(SETTLE_MS - 1);
  assert.equal(ran, 0);
  await c.advance(1);
  assert.equal(ran, 1);
  assert.equal(gate.ready(), true);
  assert.equal(c.pending(), 0, 'no timer once nothing waits');
});

test('a busy conversation is never cut into: the turn waits for its turnEnd and the settling time after it, with no timer meanwhile', async () => {
  const c = clock();
  const turns = createIdleTurns({ now: c.now, timers: c.timers });
  const conv = conversation();
  const { gate } = turns.open(conv);
  await c.advance(SETTLE_MS);
  conv.status = 'working';
  conv.emit({ type: 'turnStart' });
  let ran = 0;
  gate.whenReady(() => { ran++; });
  assert.equal(c.pending(), 0, 'a busy conversation waits for its turnEnd, not on a timer');
  await c.advance(10 * SETTLE_MS);
  assert.equal(ran, 0);
  conv.status = 'idle';
  conv.emit({ type: 'turnEnd', reason: 'endTurn' });
  await c.advance(SETTLE_MS - 1);
  assert.equal(ran, 0, 'not on the heels of the turn');
  await c.advance(1);
  assert.equal(ran, 1);
  /* A conversation waiting for an answer is not idle either. */
  conv.status = 'waiting';
  let again = 0;
  gate.whenReady(() => { again++; });
  await c.advance(5 * SETTLE_MS);
  assert.equal(again, 0);
});

test('send() goes only while ready; one turn at a time, so a second part waits for the first one\'s turn to end', async () => {
  const c = clock();
  const turns = createIdleTurns({ now: c.now, timers: c.timers });
  const conv = conversation();
  const { gate } = turns.open(conv);
  assert.equal(await gate.send('too soon'), null);
  assert.deepEqual(conv.sent, []);
  let second = 0;
  gate.whenReady(() => { gate.send('first'); });
  gate.whenReady(() => { second++; gate.send('second'); });
  await c.advance(SETTLE_MS);
  assert.deepEqual(conv.sent, ['first']);
  assert.equal(second, 0, 'the second waits while the first one\'s turn runs');
  await c.advance(5 * SETTLE_MS);
  assert.equal(second, 0);
  conv.finish();
  await c.advance(SETTLE_MS);
  assert.deepEqual(conv.sent, ['first', 'second']);
});

test('a notice goes through sendNotice() where the conversation has one', async () => {
  const c = clock();
  const turns = createIdleTurns({ now: c.now, timers: c.timers });
  const conv = conversation();
  conv.sendNotice = (text) => { conv.notices.push(text); return Promise.resolve({ type: 'turnEnd', reason: 'endTurn' }); };
  const { gate } = turns.open(conv);
  await c.advance(SETTLE_MS);
  await gate.send('told', { notice: true });
  assert.deepEqual([conv.notices, conv.sent], [['told'], []]);
});

test('a page held by an outside program sends nothing until kick() after it lets go', async () => {
  const c = clock();
  let held = true;
  const turns = createIdleTurns({ now: c.now, timers: c.timers, canSend: () => !held });
  const conv = conversation();
  const { gate } = turns.open(conv);
  let ran = 0;
  gate.whenReady(() => { ran++; });
  await c.advance(5 * SETTLE_MS);
  assert.equal(ran, 0);
  assert.equal(c.pending(), 0, 'and no timer looks again on its own');
  held = false;
  turns.kick(conv.id);
  await c.advance(0);
  assert.equal(ran, 1);
});

test('a conversation whose id changed under its page gets nothing: the turn would go to another conversation', async () => {
  const c = clock();
  const turns = createIdleTurns({ now: c.now, timers: c.timers });
  const conv = conversation();
  const { gate } = turns.open(conv);
  let ran = 0;
  gate.whenReady(() => { ran++; });
  conv.id = 'ses_anotherConversation1';
  await c.advance(5 * SETTLE_MS);
  assert.equal(ran, 0);
  assert.equal(await gate.send('x'), null);
  assert.deepEqual(conv.sent, []);
});

test('the gate is shared by the pages of one conversation and closes with the last; what waits is dropped and the listener goes', async () => {
  const c = clock();
  const turns = createIdleTurns({ now: c.now, timers: c.timers });
  const conv = conversation();
  const opened = [];
  turns.onOpen((g) => opened.push(g.id));
  const a = turns.open(conv);
  const b = turns.open(conv);
  assert.equal(a.gate, b.gate);
  assert.deepEqual(opened, [conv.id], 'each part hears of a conversation once');
  let closed = 0;
  a.gate.onClose(() => { closed++; });
  let ran = 0;
  a.gate.whenReady(() => { ran++; });
  a.release();
  a.release();
  assert.equal(a.gate.closed, false, 'another page still shows it');
  b.release();
  assert.equal(a.gate.closed, true);
  assert.equal(closed, 1);
  await c.advance(5 * SETTLE_MS);
  assert.equal(ran, 0);
  assert.equal(conv.listeners(), 0);
  assert.equal(turns.of(conv.id), null);
  /* Opened again, as a reopened tab: a new gate that waits SETTLE_MS again. */
  const again = turns.open(conv);
  assert.notEqual(again.gate, a.gate);
  assert.equal(again.gate.ready(), false);
});

test('dispose() closes every gate, as a window closing does before it stops the turns', async () => {
  const c = clock();
  const turns = createIdleTurns({ now: c.now, timers: c.timers });
  const conv = conversation();
  const { gate } = turns.open(conv);
  turns.open(conv);
  turns.dispose();
  assert.equal(gate.closed, true);
  assert.equal(conv.listeners(), 0);
});
