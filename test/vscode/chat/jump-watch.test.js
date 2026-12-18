// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* How lib/jump-watch.js reads what a watch kept: a part that moves and comes back, one that moves while nothing changed,
   and one that moves one way to its new place. */
const test = require('node:test');
const assert = require('node:assert');
const JW = require('./lib/jump-watch');

/* A watch of `n` frames 16ms apart, the moves given as [frame, key, value], the changes as [frame, kinds], the marks as
   [frame, name]. */
const watch = (n, moves, changes = [], marks = [[1, 'start']]) => ({
  frames: Array.from({ length: n }, (_, i) => i * 16),
  moves: moves.map(([f, k, v]) => ({ f, k, v })),
  changes: changes.map(([f, kinds]) => ({ f, kinds, status: '' })),
  marks: marks.map(([f, name]) => ({ f, name })),
  px: 1,
});

test('a row that goes up while a command runs for a moment and comes back down jumped back', () => {
  const got = watch(100, [[1, 'row.top', 500], [20, 'row.top', 480], [30, 'row.top', 500]], [[20, ['log']], [30, ['log']]]);
  const j = JW.jumps(got);
  assert.strictEqual(j.length, 1);
  assert.deepStrictEqual({ kind: j[0].kind, key: j[0].key, from: j[0].from, to: j[0].to, frames: j[0].frames }, { kind: 'back', key: 'row.top', from: 500, to: 480, frames: 10 });
  assert.match(JW.say(j[0]), /row\.top: 500 -> 480 and back in 10 frames/);
});

test('one that comes back after more than a moment did not jump back, and a move after a change was asked', () => {
  const got = watch(200, [[1, 'row.top', 500], [20, 'row.top', 480], [90, 'row.top', 500]], [[20, ['log']], [90, ['log']]]);
  assert.deepStrictEqual(JW.jumps(got), []);
});

test('a part that moves while nothing on the page changed moved unasked', () => {
  const got = watch(100, [[1, 'box.top', 600], [40, 'box.top', 590]], [[10, ['log']]]);
  const j = JW.jumps(got);
  assert.strictEqual(j.length, 1);
  assert.strictEqual(j[0].kind, 'unasked');
  assert.strictEqual(j[0].key, 'box.top');
});

test('a part that moves one way to its new place did not turn, and one that went and came back did', () => {
  const got = watch(100, [[1, 'box.top', 600], [10, 'box.top', 580], [11, 'box.top', 560], [50, 'text.height', 20], [55, 'text.height', 40], [60, 'text.height', 20]],
    [[10, ['text']], [55, ['text']], [60, ['text']]], [[1, 'start'], [40, 'later']]);
  assert.deepStrictEqual(JW.turned(got, ['start'], ['box.']), []);
  const t = JW.turned(got, ['later'], ['text.']);
  assert.strictEqual(t.length, 1);
  assert.strictEqual(t[0].key, 'text.height');
  assert.deepStrictEqual(JW.moved(got, ['start'], ['box.top']), [{ key: 'box.top', min: 560, max: 600 }]);
});

test('a part hidden for a moment and shown again in the same place did not jump', () => {
  const got = watch(100, [[1, 'over>card.top', 300], [20, 'over>card.top', null], [25, 'over>card.top', 300]], [[20, ['over']], [25, ['over']]]);
  assert.deepStrictEqual(JW.jumps(got), []);
});

test('only the marks asked for are read', () => {
  const got = watch(100, [[1, 'row.top', 500], [20, 'row.top', 480], [30, 'row.top', 500]], [[20, ['log']], [30, ['log']]], [[1, 'typing'], [50, 'after']]);
  assert.deepStrictEqual(JW.jumps(got, { marks: ['after'] }), []);
  assert.strictEqual(JW.jumps(got, { marks: ['typing'] }).length, 1);
});

test('a pill that widens for a few frames and then narrows to less than it was flickered', () => {
  const got = watch(100, [[1, 'row>model-pill.width', 110], [7, 'row>model-pill.width', 156], [9, 'row>model-pill.width', 107]], [[7, ['row']], [9, ['row']]]);
  const j = JW.jumps(got);
  assert.strictEqual(j.length, 1);
  assert.deepStrictEqual({ kind: j[0].kind, from: j[0].from, to: j[0].to, then: j[0].then, frames: j[0].frames }, { kind: 'flicker', from: 110, to: 156, then: 107, frames: 2 });
  assert.match(JW.say(j[0]), /110 -> 156 -> 107 within 2 frames/);
});

test('frames read before the page\'s frame was shown are left out as unseen', () => {
  const got = { ...watch(20, [[1, 'box.top', 116], [2, 'box.top', 700]], [], [[1, 'opening'], [10, 'shown']]), t0: 1000 };
  const seen = [{ at: 1000, n: 1, id: 'pending-frame', shown: false }, { at: 1020, n: 1, id: 'active-frame', shown: true }];
  const from = JW.seenFrom(got, seen);
  assert.strictEqual(from, 3, 'the first frame read at or after 20ms');
  const kept = JW.unseenBefore(got, from);
  assert.deepStrictEqual(kept.marks.map((m) => [m.f, m.name]), [[1, 'unseen'], [3, 'opening'], [10, 'shown']]);
  assert.deepStrictEqual(JW.jumps(kept, { marks: ['opening', 'shown'] }), []);
  assert.strictEqual(JW.seenFrom(got, [{ at: 900, n: 1, id: '', shown: true }]), 1, 'a frame shown from the start hides nothing');
});
