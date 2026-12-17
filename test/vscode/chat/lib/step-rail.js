// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line down a reply's steps judged as the Claude Code panel's new look draws its rail, for the window steps of
 * test/vscode/chat/run.js (lib/timeline-rows.js): the line stops 7px short of each dot's middle, above it and below it,
 * and no row on it overlaps the row above, so no stretch of it is drawn twice.
 *
 * A row is read as { steps, dot, top, end, clear, low, height, over }, lengths from the row's top: steps is its place
 * in its run (first, mid, last), dot its dot's middle, top and end the row's own line (its ::after), clear the stretch
 * a gradient on that line leaves around the dot, low the part under the dot drawn by the row's time line (its .meta
 * ::after, on a Claude Code or OpenCode call between two others, whose dot is placed by its name), height the row's
 * height and over how far it reaches up over the row shown above it.
 *
 *   railClear(rows, px)   whether every row's line stops 7px short of its dot and no row overlaps the one above,
 *                         to within a page pixel, or a screen pixel (px) where that is more
 */
const GAP = 7;

function railClear(rows, px = 1) {
  const d = Math.max(1, px) + 1e-6;
  const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
  /* A step between two others: one line through the row with a gradient's gap around the dot, or the row's line down
     to the dot and the time line's from under it to the row's foot. */
  const between = (r) => r.top === 0 && (r.clear
    ? near(r.clear[0], r.dot - GAP) && near(r.clear[1], r.dot + GAP)
    : !!r.low && near(r.end, r.dot - GAP) && near(r.low.top, r.dot + GAP) && near(r.low.end, r.height));
  return Array.isArray(rows) && rows.length > 1 && rows.every((r) => typeof r.over === 'number' && r.over <= 0.5 && (
    r.steps === 'first' ? near(r.top, r.dot + GAP)
      : r.steps === 'last' ? near(r.end, r.dot - GAP)
        : r.steps === 'mid' && between(r)));
}

module.exports = { railClear, GAP };
