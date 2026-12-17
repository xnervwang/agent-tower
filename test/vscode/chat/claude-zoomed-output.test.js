// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks that the window steps of a Claude Code page's command boxes and call rows (lib/claude-shell-frame.js,
   claude-out-fold.js, claude-out-more.js, claude-out-less.js, claude-find-rest.js, claude-long-words.js) read a page
   laid out at level 0 as strictly as before, and accept what a window zoomed out to level -2 draws, where a screen
   pixel is 1.44 page pixels: a 1px edge read as 1.44px, a box that holds such edges as many fractions of a pixel
   higher, a scroll position held to whole screen pixels. The readings at level -2 are those such a window gives. */
const test = require('node:test');
const assert = require('node:assert/strict');

const SP = require('./lib/screen-px');
const FRAME = require('./lib/claude-shell-frame');
const FOLD = require('./lib/claude-out-fold');
const MORE = require('./lib/claude-out-more');
const REST = require('./lib/claude-find-rest');
const WORDS = require('./lib/claude-long-words');

/* One screen pixel at level 0 and at level -2. */
const FLAT = 1;
const ZOOMED = 1.44;
/* The steps' slack: half a pixel, or a screen pixel where that is more. */
const near = (a, b, px) => SP.near(a, b, px, 0.5);

test('a shell call\'s count of more lines and its folded box: their old heights at level 0, the edges as drawn at level -2', () => {
  const line = 16.575;
  assert.equal(FRAME.moreHigh(line, FLAT), line + 8);
  assert.equal(FRAME.foldedHigh(line, false, FLAT), 7 * line + 23);
  assert.equal(FRAME.foldedHigh(line, true, FLAT), 7 * line + 30);
  for (const [what, got, want] of [
    ['the count\'s button', 25.43, FRAME.moreHigh(line, ZOOMED)],
    ['the folded box', 140.65, FRAME.foldedHigh(line, false, ZOOMED)],
    ['the folded box in high contrast', 148.07, FRAME.foldedHigh(line, true, ZOOMED)],
  ]) {
    assert.ok(near(got, want, ZOOMED), `level -2: ${what} ${got} is within a screen pixel of ${want}`);
    assert.ok(!near(got, want - 2, ZOOMED), `level -2: ${what} ${got} is not within a screen pixel of ${want - 2}`);
  }
  /* Counted as page pixels, the edges leave the folded box more than a screen pixel higher than the plain sum. */
  assert.ok(!near(140.65, 7 * line + 23, ZOOMED) && !near(148.07, 7 * line + 30, ZOOMED), 'level -2: seven lines and 23px (30px) counted in page pixels is too short');
  assert.ok(!near(7 * line + 24, FRAME.foldedHigh(line, false, FLAT), FLAT), 'level 0: a folded box a pixel higher than seven lines and 23px fails');
  assert.ok(!near(line + 9, FRAME.moreHigh(line, FLAT), FLAT), 'level 0: a count a pixel higher than its line and 8px fails');
});

test('the row of a fold and the count under a box: a row and a half at level 0, their buttons\' edges as drawn at level -2', () => {
  const size = 11.05;
  assert.equal(FOLD.foldRowHigh(size, FLAT), 1.5 * size);
  assert.equal(MORE.footMoreHigh(size, FLAT), 1.5 * size + 8);
  assert.ok(near(17.46, FOLD.foldRowHigh(size, ZOOMED), ZOOMED), 'level -2: the row of a fold, 17.46px');
  assert.ok(near(25.43, MORE.footMoreHigh(size, ZOOMED), ZOOMED), 'level -2: the count under a box, 25.43px');
  assert.ok(!near(17.46, FOLD.foldRowHigh(size, FLAT), FLAT), 'level 0: a row of a fold 17.46px high fails');
  assert.ok(!near(25.43, MORE.footMoreHigh(size, FLAT), FLAT), 'level 0: a count under a box 25.43px high fails');
});

test('hairlines and outlines: 1px at level 0, one screen pixel at level -2, nothing else', () => {
  const ink = 'color(srgb 0.8 0.8 0.8 / 0.14)';
  const edges = (w) => [w, 'solid', ink, w, ink, '0px', '0px'];
  assert.ok(REST.hairlines(edges('1px'), ink, FLAT), 'level 0: two 1px hairlines');
  assert.ok(!REST.hairlines(edges('1.44px'), ink, FLAT), 'level 0: 1.44px is not a hairline');
  assert.ok(!REST.hairlines(edges('2px'), ink, FLAT), 'level 0: 2px is not a hairline');
  assert.ok(REST.hairlines(edges('1.44px'), ink, ZOOMED), 'level -2: two hairlines of one screen pixel');
  assert.ok(!REST.hairlines(edges('2.88px'), ink, ZOOMED), 'level -2: two screen pixels are not a hairline');
  assert.ok(!REST.hairlines(['1.44px', 'solid', ink, '1.44px', ink, '1.44px', '0px'], ink, ZOOMED), 'level -2: an edge at the left too fails');
  assert.ok(!REST.hairlines(edges('1.44px'), 'rgb(0, 0, 0)', ZOOMED), 'level -2: another ink fails');
  assert.ok(MORE.dashedHairline('dashed 1px', FLAT) && !MORE.dashedHairline('dashed 1.44px', FLAT) && !MORE.dashedHairline('solid 1px', FLAT),
    'level 0: a dashed outline of 1px only');
  assert.ok(MORE.dashedHairline('dashed 1.44px', ZOOMED) && !MORE.dashedHairline('dashed 2.88px', ZOOMED), 'level -2: a dashed outline of one screen pixel only');
  assert.ok(SP.isEdge(1.44, 1, ZOOMED) && !SP.isEdge(1.44, 1, FLAT) && SP.isEdge(-parseFloat('-1px'), 1, FLAT), 'a focus ring 1px inside its edge, as each window draws it');
});

test('a scroll position and a scrollbar held to whole screen pixels at level -2 only', () => {
  assert.ok(near(531.27, 531.99, ZOOMED), 'level -2: Show less folded moves its button by less than a screen pixel');
  assert.ok(!near(531.27, 531.99, FLAT), 'level 0: the same move of 0.72px fails');
  assert.ok(SP.near(7, 8, ZOOMED, 0), 'level -2: an 8px scrollbar read as 7px');
  assert.ok(!SP.near(7, 8, FLAT, 0) && SP.near(8, 8, FLAT, 0), 'level 0: the scrollbar is 8px exactly');
});

test('the long words step sets the editor\'s size for its wide box only where a wide box would not draw at it', () => {
  assert.equal(WORDS.smallEditor(14, 13), false, 'VS Code\'s own 14px off a Mac draws a wide box\'s lines');
  assert.equal(WORDS.smallEditor(12, 13), true, 'a Mac\'s own 12px is 12/13 of the chat\'s 13px, no more');
  assert.equal(WORDS.smallEditor(12, 14), true, 'a chat of 14px with the editor at 12px');
  assert.equal(WORDS.smallEditor(13, 14), false, 'a chat of 14px with the editor at 13px, over 12/13 of it');
  assert.equal(WORDS.smallEditor(WORDS.WIDE_SIZE, 13), false, 'the size the step sets draws them');
  assert.ok(WORDS.PANEL_ROWS[68], 'the panel\'s rows for that box are there');
});
