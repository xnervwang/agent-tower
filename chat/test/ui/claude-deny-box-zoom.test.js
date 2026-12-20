// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the window step of the box for other words on Claude Code's request card
 * (test/vscode/chat/lib/claude-deny-box-lit.js edgeVerdicts) expects of the box read at four widths around 35em of the
 * chat's font size: a pixel narrower, exactly 35em, half a pixel and a pixel wider. The page writes "Enter to send" once the box's own text
 * area is wider than 35em less the card's and the box's sides and edges (media/claude-look.css cc-deny). At level 0
 * that is exactly where the page's middle is wider than 35em. In a window zoomed out to level -2, where a screen pixel
 * is 1.44 page pixels, the four 1px edges are drawn a screen pixel each and the box is placed on whole screen pixels,
 * so the box's text area is up to a few page pixels narrower and the page goes on writing "Enter" a little past 35em.
 * There, within a screen pixel of 35em, either words are right, with the room kept for the words written.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const { edgeVerdicts } = require(path.join(__dirname, '..', '..', '..', 'test', 'vscode', 'chat', 'lib', 'claude-deny-box-lit.js'));

const ZOOMED = 1 / 0.6944443583488464;
const ENTER = '"Enter" / "Enter to send"';
const SEND = '"Enter to send" / "Enter to send"';

/* Readings of edges() at chat font size `size` with the page `viewport` wide: [px, middle, less, content, padRight] for
   each width. The width the key words take and their inset are the box's at that size. */
const readings = (size, viewport, rows) => rows.map(([px, middle, less, content, padRight]) => ({
  px, middle, size, viewport, rowSize: size, boxSize: size, less, content, width: 2 * size, right: 7, padRight, focused: true, wide: middle > 35 * size,
}));

/* As read on a macOS runner's window, zoomed out to level -2: at each size the box writes "Enter" at all four widths,
   and its text area is 1.4 to 2.4 page pixels narrower than 75px (67px on a page under 400px) less than the middle. */
const MAC = [
  readings(13, 1159, [[454, 453.9825439453125, 77.37, ENTER, 41.6], [455, 454.99505615234375, 76.38, ENTER, 41.6], [455.5, 455.49005126953125, 77.37, ENTER, 41.6], [456, 455.98504638671875, 76.38, ENTER, 41.6]]),
  readings(16, 1159, [[559, 558.9900512695312, 77.37, ENTER, 51.2], [560, 559.9800415039062, 76.38, ENTER, 51.2], [560.5, 560.49755859375, 77.37, ENTER, 51.2], [561, 560.9925537109375, 76.38, ENTER, 51.2]]),
  readings(20, 1159, [[699, 698.985107421875, 77.37, ENTER, 64], [700, 699.99755859375, 76.38, ENTER, 64], [700.5, 700.4926147460938, 77.37, ENTER, 64], [701, 700.9876098632812, 76.38, ENTER, 64]]),
  readings(10, 380, [[349, 348.9975280761719, 69.36, ENTER, 32], [350, 349.987548828125, 68.37, ENTER, 32], [350.5, 350.4825439453125, 69.36, ENTER, 32], [351, 350.9775390625, 68.37, ENTER, 32]]),
];

test('zoomed out to level -2, the box read at the four widths on the macOS window is as expected', () => {
  for (const xs of MAC) assert.deepEqual(edgeVerdicts(xs, ZOOMED), [true, true, true, true], `at a chat font size of ${xs[0].size}px`);
});

test('at level 0 the box writes "Enter to send" from just past 35em, with more room, and "Enter" up to it', () => {
  const exact = readings(13, 1159, [[454, 454, 75, ENTER, 41.6], [455, 455, 75, ENTER, 41.6], [455.5, 455.5, 75, SEND, 84.5], [456, 456, 75, SEND, 84.5]]);
  assert.deepEqual(edgeVerdicts(exact, 1), [true, true, true, true]);
  for (const xs of MAC) {
    const flat = xs.map((x) => ({ ...x, middle: x.px, less: 75 }));
    assert.deepEqual(edgeVerdicts(flat, 1), [true, true, false, false], `"Enter" past 35em at a chat font size of ${xs[0].size}px is wrong at level 0`);
  }
  const early = readings(13, 1159, [[454, 454, 75, ENTER, 41.6], [455, 455, 75, SEND, 84.5], [455.5, 455.5, 75, SEND, 84.5], [456, 456, 75, SEND, 84.5]]);
  assert.deepEqual(edgeVerdicts(early, 1), [true, false, true, true], '"Enter to send" at exactly 35em is wrong at level 0');
});

test('zoomed out, more than a screen pixel from 35em the box writes the words of that side', () => {
  const sides = readings(16, 1159, [[558, 557.98, 77.37, ENTER, 51.2], [562, 561.99, 76.38, SEND, 104]]);
  assert.deepEqual(edgeVerdicts(sides, ZOOMED), [true, true]);
  const swapped = readings(16, 1159, [[558, 557.98, 77.37, SEND, 104], [562, 561.99, 76.38, ENTER, 51.2]]);
  assert.deepEqual(edgeVerdicts(swapped, ZOOMED), [false, false]);
});

test('zoomed out, within a screen pixel of 35em, the box keeps the room of the words it writes', () => {
  const sides = readings(13, 1159, [[454, 453.98, 77.37, ENTER, 41.6], [455, 454.99, 76.38, SEND, 84.5], [455.5, 455.49, 77.37, SEND, 41.6], [456, 455.98, 76.38, SEND, 84.5]]);
  assert.deepEqual(edgeVerdicts(sides, ZOOMED), [true, true, false, true]);
});
