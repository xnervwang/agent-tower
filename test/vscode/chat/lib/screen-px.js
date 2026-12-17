// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Lengths read from a page as the screen draws them, for the window steps of test/vscode/chat/run.js. A window that is
 * zoomed out (window.zoomLevel below 0, as the macOS runners' window is, to give a 1440 by 900 page on a smaller
 * screen) has fewer screen pixels than page pixels: the page lays an edge on whole screen pixels, so a 1px edge reads
 * as one screen pixel (1.44px at level -2) and a box's sides and height can be off by up to one screen pixel. At level
 * 0 a screen pixel is a page pixel or less, and these give what the plain comparisons do.
 *
 *   screenPx(f)          one screen pixel in page f's pixels (1 / devicePixelRatio), read from the page
 *   near(a, b, px, d)    whether a and b differ by no more than d (0.5 by default), or by one screen pixel where that
 *                        is more than a page pixel
 *   edge(w, px)          the width an edge of w page pixels is drawn with: a whole number of screen pixels, one at least
 *   isEdge(v, w, px)     whether a computed width v (a number, or a length such as '1.44px') is an edge of w pixels
 */

async function screenPx(f) {
  const px = await f.evaluate(() => 1 / window.devicePixelRatio).catch(() => 1);
  return typeof px === 'number' && px > 0 ? px : 1;
}

function near(a, b, px = 1, d = 0.5) {
  return typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= (px > 1 ? Math.max(d, px) : d) + 1e-6;
}

function edge(w, px = 1) {
  const dots = Math.max(1, Math.floor(w / px + 1e-6));
  return px > 1 ? dots * px : w;
}

function isEdge(v, w, px = 1) {
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) && Math.abs(n - edge(w, px)) <= 0.02;
}

module.exports = { screenPx, near, edge, isEdge };
