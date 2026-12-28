// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the window step of the key caps on a new Claude Code conversation's empty page
 * (test/vscode/chat/lib/claude-empty-tips.js capsFramed) expects of the caps' frames. The page frames a cap 1px at its
 * top and sides and 2px at its foot, as the Claude Code panel does (media/claude-empty-page.css .empty-key::before).
 * At level 0 the foot reads thicker than the top. In a window zoomed out to level -2, where a screen pixel is 1.44 page
 * pixels, an edge is drawn on whole screen pixels, one at least, so the 1px top and the 2px foot are both drawn one
 * screen pixel thick and read 1.44px each: there a foot as thick as the top is right while both are one screen pixel.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const { capsFramed } = require(path.join(__dirname, '..', '..', '..', 'test', 'vscode', 'chat', 'lib', 'claude-empty-tips.js'));

const ZOOMED = 1 / 0.6944443583488464;

/* A cap as readTip reads it: its words, its left and right, its width and its words' width, its frame's top and foot. */
const cap = (text, left, width, textWidth, top, bottom) => ({ text, left, right: left + width, width, textWidth, size: 11, weight: '500', top, bottom, radius: 2, inset: 1 });

/* As read on a macOS runner's window, zoomed out to level -2. */
const MAC = [cap('Shift', 513.6075439453125, 33.2550048828125, 25.28997802734375, 1.44, 1.44), cap('Tab', 552.8475952148438, 27.225004196166992, 19.260009765625, 1.44, 1.44)];
/* The same caps at level 0. */
const FLAT = [cap('Shift', 513.5, 33.25, 25.29, 1, 2), cap('Tab', 552.75, 27.23, 19.26, 1, 2)];
const frames = (caps, top, bottom) => caps.map((x) => ({ ...x, top, bottom }));

test('a zoomed-out window draws the 1px top and the 2px foot a screen pixel each, and that passes', () => {
  assert.equal(capsFramed(MAC, ZOOMED), true);
});

test('at level 0 a foot thicker than the top passes, and one as thick as the top fails', () => {
  assert.equal(capsFramed(FLAT, 1), true);
  assert.equal(capsFramed(frames(FLAT, 1, 1), 1), false);
  assert.equal(capsFramed(frames(FLAT, 2, 1), 1), false);
});

test('in a zoomed-out window a foot as thick as the top passes only while both are one screen pixel', () => {
  assert.equal(capsFramed(frames(MAC, 1.44, 2.88), ZOOMED), true);
  assert.equal(capsFramed(frames(MAC, 2.88, 2.88), ZOOMED), false);
  assert.equal(capsFramed(frames(MAC, 1.44, 0), ZOOMED), false);
  assert.equal(capsFramed(frames(MAC, 0, 0), ZOOMED), false);
});

test('a cap narrower than its words by more than a screen pixel fails, zoomed out or not', () => {
  assert.equal(capsFramed([{ ...MAC[0], width: MAC[0].textWidth - 1 }, MAC[1]], ZOOMED), true);
  assert.equal(capsFramed([{ ...MAC[0], width: MAC[0].textWidth - 2 }, MAC[1]], ZOOMED), false);
  assert.equal(capsFramed([{ ...FLAT[0], width: FLAT[0].textWidth - 1 }, FLAT[1]], 1), false);
});
