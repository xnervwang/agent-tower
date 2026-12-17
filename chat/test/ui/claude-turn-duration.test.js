// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a turn's duration counts from: the duration the reply's line ends with, as Claude Code Plus writes it under the
 * Claude Code panel's last reply, counts from the turn's latest message at its time as the message's row shows it,
 * the time each of the turn's rows counts its delay from (chat.js delayIn), as Claude Code Plus times a reply from the
 * latest prompt before it (view-model turnFrom). A Claude Code message shows the time the program recorded it at once
 * the program says so (userMessageTime), which a slow start puts seconds after the moment the engine began the turn;
 * drawn again from the same events the duration is the same. A turn no message began counts from its start, and so
 * does a Codex turn; a duration the engine measured itself stands.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');

const VIEW = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'ui', 'view-model.js'), 'utf8');
const TEXT = 'Read the README first.';
const figures = (s) => s.items.filter((i) => i.kind === 'figures').map((f) => [f.turn, f.durationMs, f.text.split(' · ')[0]]);

/* A turn the engine began at 1100 as the page sent its message, whose program, slow to start, recorded the message at
   6000 and ended the turn at 12000. */
const SLOW = [
  { type: 'turnStart', turnId: 't1', at: 1100 },
  { type: 'userMessage', text: TEXT, messageId: 'm-1', at: 1100 },
  { type: 'text', delta: 'Reading it.', at: 8000 },
  { type: 'userMessageTime', messageId: 'm-1', at: 6000 },
  { type: 'text', delta: ' Done.', at: 11000 },
  { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 12000 },
];

test("a Claude Code turn's duration counts from the time its message was recorded at, the time its rows' delays count from", () => {
  let live = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'ui.sending', text: TEXT }], vm.initialState(), 1000);
  live = vm.reduceAll(SLOW, live, 12000);
  const user = live.items.find((i) => i.kind === 'user');
  assert.equal(user.at, 6000, 'the message row shows the time the program recorded it at');
  assert.deepEqual(figures(live), [['t1', 6000, '6s']], 'from 6000 to the end at 12000, not from 1100 when the engine began the turn');
  const again = vm.reduceAll(SLOW, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' }), 12000);
  assert.deepEqual(figures(again), figures(live), 'drawn again from the same events, the duration is the same');
  /* Drawn from the transcript, the turn begins at the time the message was recorded at. */
  const record = [{ type: 'turnStart', turnId: 't1', at: 6000 }, { type: 'userMessage', text: TEXT, messageId: 'm-1', at: 6000 },
    { type: 'text', delta: 'Reading it. Done.', at: 11000 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 12000 }];
  assert.deepEqual(figures(vm.reduceAll(record, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' }), 12000)), figures(live),
    'and the same as from the transcript');
});

test("each turn counts from its own message, and a turn no message began from its start", () => {
  const evs = [{ type: 'ui.agent', engine: 'claude' },
    ...SLOW,
    { type: 'turnStart', turnId: 't2', at: 20000, unsolicited: true },
    { type: 'text', delta: 'The build finished.', at: 23000 },
    { type: 'turnEnd', turnId: 't2', reason: 'endTurn', at: 24000 },
    { type: 'turnStart', turnId: 't3', at: 30000 },
    { type: 'userMessage', text: 'And now?', messageId: 'm-3', at: 30000 },
    { type: 'userMessageTime', messageId: 'm-3', at: 33000 },
    { type: 'text', delta: 'Now the tests.', at: 34000 },
    { type: 'turnEnd', turnId: 't3', reason: 'endTurn', at: 35000 }];
  assert.deepEqual(figures(vm.reduceAll(evs, vm.initialState(), 35000)), [['t1', 6000, '6s'], ['t2', 4000, '4s'], ['t3', 2000, '2s']],
    "the second turn's from 20000, not from the first turn's message; the third's from its own message at 33000");
});

test('an OpenCode turn counts from its message as its rows do, a Codex turn from its start, and a measured duration stands', () => {
  const plain = (engine, extra = {}) => [{ type: 'ui.agent', engine },
    { type: 'turnStart', turnId: 't1', at: 1000 }, { type: 'userMessage', text: TEXT, messageId: 'm-1', at: 4000 },
    { type: 'text', delta: 'Done.', at: 8000 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 9000, ...extra }];
  assert.deepEqual(figures(vm.reduceAll(plain('opencode'), vm.initialState(), 9000)), [['t1', 5000, '5s']], 'OpenCode: from its message at 4000');
  assert.equal(figures(vm.reduceAll(plain('codex'), vm.initialState(), 9000))[0][1], 8000, 'Codex: from its start at 1000');
  assert.equal(figures(vm.reduceAll(plain('codex', { durationMs: 7300 }), vm.initialState(), 9000))[0][1], 7300, "Codex's own measure");
  assert.equal(figures(vm.reduceAll(plain('claude', { durationMs: 2500 }), vm.initialState(), 9000))[0][1], 2500, 'any engine that measured it');
});

test('the duration falls back to the start when the message has no time before the end', () => {
  const evs = [{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't1', at: 1000 },
    { type: 'userMessage', text: TEXT, messageId: 'm-1', at: 1000 }, { type: 'userMessageTime', messageId: 'm-1', at: 9500 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 9000 }];
  assert.equal(figures(vm.reduceAll(evs, vm.initialState(), 9500))[0][1], 8000, 'a message recorded after the end is not counted from');
  assert.match(VIEW, /durationMs: Number\.isFinite\(ev\.durationMs\) && ev\.durationMs >= 0 \? ev\.durationMs : Math\.max\(0, at - turnFrom\(s, turn, at\)\)/,
    "endTurn counts the turn's duration from turnFrom()");
});
