// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Sketch editor's drawing as data (media/sketch-doc.js): how the pen's pressure is read and made up from the speed,
 * how a line's points are tidied and smoothed, and what an object covers.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../../media/sketch-doc.js');

/* The pressures along a mouse line drawn at `px` pixels a frame of 16 ms, for a line `width` wide. */
function run(px, width = 12, frames = 30) {
  let s = D.startPressure({ x: 0, y: 0, time: 0, pointerType: 'mouse' });
  const out = [s.pressure];
  for (let i = 1; i <= frames; i++) {
    s = D.nextPressure(s, { x: i * px, y: 0, time: i * 16, pointerType: 'mouse' }, width);
    out.push(s.pressure);
  }
  return out;
}

test('a mouse line starts at 0.58 and thins the faster it moves, as Codex\'s pressure from the speed does', () => {
  assert.equal(D.startPressure({ x: 0, y: 0, time: 0, pointerType: 'mouse' }).pressure, 0.58);
  const slow = run(1).at(-1), fast = run(20).at(-1);
  assert.ok(slow > 0.75, `slow ${slow}`);
  assert.ok(fast < 0.4, `fast ${fast}`);
  assert.ok(fast >= 0.08);
  /* A wide line does not thin as far: its floor is 0.35 from 32 pixels up. */
  assert.ok(run(40, 40).at(-1) >= 0.35 - 1e-9);
});

test('a step changes the pressure by no more than the distance moved allows', () => {
  let s = { x: 0, y: 0, time: 0, velocity: 0, pressure: 1, source: 'speed' };
  const n = D.nextPressure(s, { x: 4, y: 0, time: 16, pointerType: 'mouse' }, 12);
  assert.ok(s.pressure - n.pressure <= 4 / 40 + 1e-9, `${s.pressure} -> ${n.pressure}`);
  s = { x: 0, y: 0, time: 0, velocity: 2, pressure: 0.2, source: 'speed' };
  const up = D.nextPressure(s, { x: 4, y: 0, time: 16, pointerType: 'mouse' }, 12);
  assert.ok(up.pressure - 0.2 <= 4 / 48 + 1e-9, `${up.pressure}`);
  /* The same sample again changes nothing. */
  assert.equal(D.nextPressure(up, { x: 4, y: 0, time: 16, pointerType: 'mouse' }, 12), up);
});

test('a pen\'s own pressure is taken where it reports one: held in 0.08–1, and a first 0.5 is no pressure', () => {
  assert.equal(D.stylusPressure({ pointerType: 'pen', pressure: 0.7 }, false), 0.7);
  assert.equal(D.stylusPressure({ pointerType: 'pen', pressure: 0.01 }, false), 0.08);
  assert.equal(D.stylusPressure({ pointerType: 'pen', pressure: 0.5 }, false), null);
  assert.equal(D.stylusPressure({ pointerType: 'pen', pressure: 0.5 }, true), 0.5);
  assert.equal(D.stylusPressure({ pointerType: 'pen', pressure: 0 }, true), null);
  assert.equal(D.stylusPressure({ pointerType: 'mouse', pressure: 0.7 }, false), null);
  assert.equal(D.stylusPressure({ pointerType: 'touch', pressure: 0.7 }, false), null);
  const s = D.startPressure({ x: 0, y: 0, time: 0, pointerType: 'pen', pressure: 0.3 });
  assert.deepEqual([s.pressure, s.source], [0.3, 'stylus']);
  const n = D.nextPressure(s, { x: 5, y: 0, time: 16, pointerType: 'pen', pressure: 0.9 }, 12);
  assert.equal(n.source, 'stylus');
  assert.ok(n.pressure > 0.3 && n.pressure <= 0.9);
});

test('the width at a point is the whole width at pressure 1 and 42% of it at 0', () => {
  assert.equal(D.widthAt({ x: 0, y: 0 }, 10), 10);
  assert.equal(D.widthAt({ x: 0, y: 0, pressure: 1 }, 10), 10);
  assert.ok(Math.abs(D.widthAt({ x: 0, y: 0, pressure: 0 }, 10) - 4.2) < 1e-9);
});

test('tidy drops a point where the one before it is and a point on the straight run between its neighbours', () => {
  const pts = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }];
  assert.deepEqual(D.tidy(pts), [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }]);
  /* A point whose pressure is not on the run between its neighbours' stays. */
  const pressed = [{ x: 0, y: 0, pressure: 0.5 }, { x: 5, y: 0, pressure: 0.9 }, { x: 10, y: 0, pressure: 0.5 }];
  assert.equal(D.tidy(pressed).length, 3);
  /* A new piece's first point stays, though it is where the last one was. */
  assert.equal(D.tidy([{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 0, breakBefore: true }, { x: 9, y: 0 }]).length, 4);
});

test('a finished line of one point from the mouse is a dot at pressure 1', () => {
  const s = D.finishStroke({ points: [{ x: 3, y: 4, pressure: 0.58 }], style: { color: '#000000', width: 12 }, speed: true });
  assert.equal(s.points[0].pressure, 1);
  assert.ok(Object.isFrozen(s) && Object.isFrozen(s.points));
  const b = D.bounds(s);
  assert.deepEqual([b.x, b.y, b.width, b.height], [-3, -2, 12, 12]);
});

test('smoothing keeps a line\'s ends and its pieces, and is kept for the same points and width', () => {
  const pts = [{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 0 }, { x: 30, y: 0, breakBefore: true }, { x: 40, y: 0 }];
  const out = D.smooth(pts, 4);
  assert.deepEqual([out[0].x, out[0].y], [0, 0]);
  assert.deepEqual([out.at(-1).x, out.at(-1).y], [40, 0]);
  assert.equal(D.pieces(out).length, 2);
  assert.equal(D.smooth(pts, 4), out);
  assert.notEqual(D.smooth(pts, 6), out);
});

test('a point is held in the canvas; the document\'s bounds take in every object', () => {
  assert.deepEqual(D.inside({ x: -5, y: 50 }, { x: 0, y: 0, width: 40, height: 40 }), { x: 0, y: 40 });
  assert.equal(D.isIn({ x: 41, y: 1 }, { x: 0, y: 0, width: 40, height: 40 }), false);
  const a = D.finishStroke({ points: [{ x: 0, y: 0 }, { x: 10, y: 0 }], style: { color: '#000000', width: 2 } });
  const b = D.finishStroke({ points: [{ x: 50, y: 20 }, { x: 60, y: 20 }], style: { color: '#000000', width: 2 } });
  assert.deepEqual(D.documentBounds(D.withObjects([a, b])), { x: -1, y: -1, width: 62, height: 22 });
  assert.equal(D.documentBounds(D.empty()), null);
});
