// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Checks where the window step claude-mode-line-look expects Learn more in the auto mode line (lib/claude-mode-line-place.js):
 * at the right end of the words' last line when that line has room for it, else on a line of its own under them, as the
 * panel floats it. The lines are what the step reads in a page 393px wide, its box 360px wide, the words from 9px down
 * on lines 19.8px high and Learn more 1px under the top of its line, with margins of 1px, 4px, -5.6px and 10px.
 */
const test = require('node:test');
const assert = require('node:assert');
const { learnPlace, learnTop } = require('./lib/claude-mode-line-place');

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

/* A line whose words end `fromRight` pixels from the box's right edge, Learn more `w` wide. */
const line = ({ fromRight, w = 86.4, lines = 2, space = 9.3 }) => ({
  box: { y: 100 }, text: { y: 109, right: 352 }, clauseRight: 360 - fromRight, space, lines,
  learn: { w, margins: [1, 4, -5.6, 10] },
});

test('words that end far from the right edge leave Learn more room on their last line', () => {
  const v = line({ fromRight: 163.5 });
  assert.deepStrictEqual(learnPlace(v), { place: 'last', room: 155.5, space: 9.3, need: 100.4 });
  close(learnTop(v, 'last', 19.8), 29.8);
});

test('words that end close to the right edge put Learn more on a line of its own under them', () => {
  const v = line({ fromRight: 54.5 });
  assert.deepStrictEqual(learnPlace(v), { place: 'own', room: 46.5, space: 9.3, need: 100.4 });
  close(learnTop(v, 'own', 19.8), 49.6);
});

test('a narrower Learn more, as a narrower font sets it, fits where a wider one does not', () => {
  assert.strictEqual(learnPlace(line({ fromRight: 116, w: 79.8 })).place, 'last');
  assert.strictEqual(learnPlace(line({ fromRight: 116, w: 98 })).place, 'own');
});

test('the space the words end with decides only between the two bounds, each within half a pixel', () => {
  /* Learn more needs 100.4px: the room without the space under that is a line of its own, the room after it over that
     is the last line, and in between either may be drawn. */
  assert.strictEqual(learnPlace(line({ fromRight: 8 + 100.4 - 0.6 })).place, 'own');
  assert.strictEqual(learnPlace(line({ fromRight: 8 + 100.4 - 0.4 })).place, 'either');
  assert.strictEqual(learnPlace(line({ fromRight: 8 + 100.4 + 5 })).place, 'either');
  assert.strictEqual(learnPlace(line({ fromRight: 8 + 100.4 + 9.3 + 0.4 })).place, 'either');
  assert.strictEqual(learnPlace(line({ fromRight: 8 + 100.4 + 9.3 + 0.6 })).place, 'last');
});

test('on a one-line page Learn more is 1px under the top of the words\' one line', () => {
  close(learnTop(line({ fromRight: 300, lines: 1 }), 'last', 19.8), 10);
});
