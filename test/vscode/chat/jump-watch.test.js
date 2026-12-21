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

test('back: a row that goes up while a command runs for a moment and comes back down', () => {
  const got = watch(100, [[1, 'row.top', 500], [20, 'row.top', 480], [30, 'row.top', 500]], [[20, ['log']], [30, ['log']]]);
  const j = JW.jumps(got);
  assert.strictEqual(j.length, 1);
  assert.deepStrictEqual({ kind: j[0].kind, key: j[0].key, from: j[0].from, to: j[0].to, frames: j[0].frames }, { kind: 'back', key: 'row.top', from: 500, to: 480, frames: 10 });
  assert.match(JW.say(j[0]), /row\.top: 500 -> 480 and back in 10 frames/);
});

test('no jump: a part that comes back after more than a moment, and a move right after a change on the page', () => {
  const got = watch(200, [[1, 'row.top', 500], [20, 'row.top', 480], [90, 'row.top', 500]], [[20, ['log']], [90, ['log']]]);
  assert.deepStrictEqual(JW.jumps(got), []);
});

test('unasked: a part that moves while nothing on the page changed', () => {
  const got = watch(100, [[1, 'box.top', 600], [40, 'box.top', 590]], [[10, ['log']]]);
  const j = JW.jumps(got);
  assert.strictEqual(j.length, 1);
  assert.strictEqual(j[0].kind, 'unasked');
  assert.strictEqual(j[0].key, 'box.top');
});

test('turned() lists a part that went and came back, not one that moved one way to its new place', () => {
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

test('flicker: a pill that widens for a few frames and then narrows to less than it was', () => {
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

test('a frame drawn at a new width with the old width\'s layout differs in shape from the layout that width settles on', () => {
  const got = { ...watch(12, [[1, 'row.height', 33], [1, 'row.top', 700], [1, 'box.top', 680], [1, 'box.bottom', 760], [1, 'box.below', 40], [1, 'row>send-group.left', 300],
    [5, 'row.height', 63], [5, 'row.top', 670], [5, 'box.top', 650], [5, 'row>send-group.left', 200]], [[4, ['size']], [5, ['row']]]),
  sizes: [{ f: 1, w: 400, h: 800 }, { f: 4, w: 300, h: 800 }] };
  const d = JW.shapes(got);
  assert.deepStrictEqual(d.map((x) => [x.w, x.key, x.now, x.settled, x.frames, x.f]), [
    [300, 'box.height', 80, 110, 1, 4], [300, 'row.height', 33, 63, 1, 4], [300, 'row>send-group.left', 300, 200, 1, 4]]);
  assert.match(JW.sayShape(d[1]), /^at 300px row\.height: 33 for 1 frame from \d+ms while "start", 63 once laid out$/);
});

test('a page made shorter from the top keeps its shape as the box moves up with the bottom', () => {
  const got = { ...watch(12, [[1, 'row.height', 63], [1, 'row.top', 700], [1, 'row>send-group.top', 730], [1, 'box.top', 680], [1, 'box.bottom', 790], [1, 'box.below', 10],
    [6, 'row.top', 673], [6, 'row>send-group.top', 703], [6, 'box.top', 653], [6, 'box.bottom', 763]], [[6, ['size']]]),
  sizes: [{ f: 1, w: 393, h: 800 }, { f: 6, w: 393, h: 773 }] };
  assert.deepStrictEqual(JW.shapes(got), []);
});

test('what floats over the box is no part of the shape, while a bar over it in the page\'s flow is', () => {
  /* At 259px the context ring's box opens over the box after the width has settled, and a bar in the flow comes a
     frame late at 300px. */
  const got = { ...watch(30, [[1, 'row.height', 63], [1, 'over>cx-where.height', 30], [4, 'over>cx-where.height', null], [5, 'over>cx-where.height', 30],
    [12, 'over>ctxBox.top', 650], [12, 'over>ctxBox.height', 51]], [[4, ['size']], [10, ['size']], [12, ['over']]]),
  sizes: [{ f: 1, w: 343, h: 800 }, { f: 4, w: 300, h: 800 }, { f: 10, w: 259, h: 800 }], floats: ['over>ctxBox'] };
  assert.deepStrictEqual(JW.shapes(got).map((x) => [x.w, x.key, x.now, x.settled, x.frames]), [[300, 'over>cx-where.height', null, 30, 1]]);
  assert.deepStrictEqual(JW.shapes({ ...got, floats: undefined }).map((x) => [x.w, x.key]), [[300, 'over>cx-where.height'], [259, 'over>ctxBox.height']],
    'a watch that names no floating part reads every part over the box');
});

test('crossing a width and coming back gives one shape per width', () => {
  const got = { ...watch(12, [[1, 'row.height', 33], [3, 'row.height', 63], [8, 'row.height', 33]], [[3, ['size']], [8, ['size']]]),
    sizes: [{ f: 1, w: 262, h: 800 }, { f: 3, w: 236, h: 800 }, { f: 8, w: 262, h: 800 }] };
  assert.deepStrictEqual(JW.shapes(got), []);
  assert.deepStrictEqual(JW.shapes({ ...got, sizes: undefined }), [], 'a watch without the page\'s sizes reads none');
});

test('pixel(): in a zoomed-out window a move of one screen pixel does not count', () => {
  assert.strictEqual(JW.pixel({ px: 1 }), JW.EPS);
  assert.strictEqual(JW.pixel({ px: 0.5 }), JW.EPS, 'a screen pixel smaller than a page pixel leaves EPS as it is');
  assert.strictEqual(JW.pixel({}), JW.EPS, 'a watch with no pixel ratio');
  assert.strictEqual(JW.pixel(null), JW.EPS);
  /* A window zoomed out to 0.694 screen pixels per page pixel: the box's bottom edge rounds up one screen pixel and
     back, and the row moves two screen pixels and back. */
  const zoomed = { ...watch(100, [[1, 'box.bottom', 846.56], [20, 'box.bottom', 845.12], [30, 'box.bottom', 846.56],
    [1, 'row.top', 810.7], [40, 'row.top', 807.82], [50, 'row.top', 810.7]], [[20, ['log']], [30, ['log']], [40, ['log']], [50, ['log']]]), px: 1.44 };
  assert.strictEqual(JW.pixel(zoomed), 1.44);
  assert.deepStrictEqual(JW.jumps(zoomed).map((j) => j.key), ['box.bottom', 'row.top'], 'EPS takes both for jumps');
  assert.deepStrictEqual(JW.jumps(zoomed, { eps: JW.pixel(zoomed) }).map((j) => j.key), ['row.top']);
  assert.deepStrictEqual(JW.moved(zoomed, ['start'], ['box.bottom'], JW.pixel(zoomed)), []);
  assert.deepStrictEqual(JW.moved(zoomed, ['start'], ['row.top'], JW.pixel(zoomed)), [{ key: 'row.top', min: 807.82, max: 810.7 }]);
});

test('trace(): a line for each frame around a jump', () => {
  const got = { ...watch(40, [[1, 'log.lastGap', 7.5], [1, 'foot.top', 700], [10, 'log.lastGap', 0.8], [10, 'box.top', 650], [12, 'log.lastGap', 8.8], [12, 'foot.top', 699]],
    [[10, ['log', 'row']]], [[1, 'running'], [8, 'status']]), lasts: [{ f: 1, name: 'status' }, { f: 10, name: 'queued' }, { f: 12, name: 'status' }] };
  const [j] = JW.jumps(got, { only: ['log.lastGap'] });
  assert.deepStrictEqual({ kind: j.kind, f: j.f, till: j.till }, { kind: 'flicker', f: 10, till: 12 });
  const lines = JW.trace(got, j, { only: ['log.', 'foot.'], before: 2, after: 1 });
  assert.deepStrictEqual(lines, [
    'frame 8: last row status',
    '144ms f10 "status" heard log+row last row queued: log.lastGap=0.8',
    '176ms f12 "status" last row status: log.lastGap=8.8 foot.top=699',
  ]);
  assert.deepStrictEqual(JW.trace(got, { kind: 'back' }), [], 'a jump without its frame has no trace');
});
