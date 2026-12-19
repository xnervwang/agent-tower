// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The columns a call row's line holds in the claude-long-words window step, and the page width to try next when they
 * are not the columns the panel's rows were measured at. A line's text is a whole number of columns wide and half a
 * column more (chat/media/claude-line-cut.css), so the columns it holds are read off its width; how many a page of a
 * given width gives depends on the monospace font the machine has, so the step moves the page by the pixels the
 * missing columns take until the line holds the measured ones, and compares the rows there; and the widths the box's
 * lines may still be drawn for after those moves.
 */

/* The whole columns a line `width` pixels wide holds at a column `ch` pixels wide. */
function columnsOf(width, ch) {
  return ch > 0 ? Math.round((width - ch / 2) / ch) : 0;
}

/* The page width to try for a line to hold `want` columns where a page `page` pixels wide gives it `cols` columns
   `ch` pixels wide: the pixels of the missing or extra columns, at least one, away from `page`. */
function widthFor(page, cols, want, ch) {
  if (cols === want || !(ch > 0)) return page;
  const step = Math.max(1, Math.ceil(Math.abs(want - cols) * ch));
  return want > cols ? page + step : page - step;
}

/* The page width to try next for the new file's line to hold `want` columns and the Edit's added line, whose text the
   panel draws a column narrower, `want` - 1, where a page `page` pixels wide gives them `file` and `edit`: `page` once
   both do, else STEP pixels toward them, less than half a column, so that the step does not jump past the widths where
   both hold theirs. */
const STEP = 2;
function nextWidth(page, file, edit, want) {
  if (file === want && edit === want - 1) return page;
  return file > want || (file === want && edit > want - 1) ? page - STEP : page + STEP;
}

/* The range [low, high] of widths a box's lines may be drawn for, when the box is now `box` pixels wide and its lines
   were last drawn for a width within `drawn` ([0, 0] before the box has been read). A box redraws its lines for a new
   width only when the width changes by more than `step` pixels (chat/media/claude-diff-fold.js FOLLOW_STEP): if `box`
   is more than `step` outside `drawn`, the lines are drawn for `box`; otherwise for some width between `drawn` and
   `box`. */
function drawnFor(drawn, box, step) {
  const [low, high] = drawn;
  if (!(box > 0)) return [low, high];
  if (!high || box < low - step || box > high + step) return [box, box];
  return [Math.min(low, box), Math.max(high, box)];
}

module.exports = { columnsOf, widthFor, nextWidth, drawnFor, STEP };
