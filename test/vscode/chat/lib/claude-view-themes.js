// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a request card read in a second theme keeps the view it had in the first, for the window steps that read a
 * card's view in Dark Modern and then in Light Modern (lib/claude-command-view.js, lib/claude-request-view.js).
 *
 * As the Claude Code panel's new look works it out, a card's view is a sum of whole pixels read from the page: the
 * log's height, the page's and those of the blocks under the card, each a box's clientHeight. Chromium gives
 * clientHeight in whole pixels from the box's height as laid out, which can be fractional (on a page 346 pixels wide
 * the page's message box is laid out 105.5px high, the panel's 75.5px), and which whole pixel it gives depends on where
 * the box sits. Two reads of one layout can therefore give views a pixel apart, and so can a page that is a pixel
 * higher at the second read. The two views are not compared with each other: each read is held to its own page (the
 * step compares its view with the page's sum), and the theme is held to change no block under the card, each block as
 * high as laid out in the other theme within half a pixel.
 */

const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;

/* The blocks under the card that differ between read `first` and read `second`, each list one { name, laid } per block
   in the order of the page: a block missing from either, one of another name, or one whose height as laid out differs
   by more than half a pixel. Empty when the theme moved nothing under the card. */
function movedBlocks(first, second) {
  const a = Array.isArray(first) ? first : [];
  const b = Array.isArray(second) ? second : [];
  const out = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || null;
    const y = b[i] || null;
    if (!x || !y || x.name !== y.name || !near(x.laid, y.laid)) out.push({ first: x, second: y });
  }
  return out;
}

module.exports = { movedBlocks, near };
