// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks what the window step of a change box's edge (lib/claude-diff-box-edge.js) expects of the picture and of the
   widths it sets, on a page laid out at level 0 and on one zoomed out to level -2, where a screen pixel is 1.44 page
   pixels: the focus ring 2px inside the box is the pixel after the edge's at level 0 (and covers the edge too when it
   is 2px wide), and falls on the edge's pixel at level -2, where the page computes its width and offset as one screen
   pixel each; the picture's pixels are read where the screen draws them, also on a screen of two pixels a page pixel;
   the rooms the step sets straddle the panel's limit wherever, within a screen pixel, the page lands. */
const test = require('node:test');
const assert = require('node:assert/strict');
const SP = require('./lib/screen-px');
const { underRing, acrossAt, cutRooms } = require('./lib/claude-diff-box-edge');

const ZOOMED = 1 / 0.6944443583488464;
const across = (ring, px) => [0, 1, 2].map((k) => underRing(ring, k, px));

test('at level 0 the ring is the pixel after the edge, and a 2px ring covers the edge as well', () => {
  assert.deepEqual(across({ width: 1, offset: -2 }, 1), [false, true, false]);
  assert.deepEqual(across({ width: 2, offset: -2 }, 1), [true, true, false]);
  assert.deepEqual(across({ width: 1, offset: -2 }, 0.8), [false, true, false], 'a screen pixel smaller than a page pixel counts as one');
});

test('zoomed out to level -2 the ring, 1px or 2px, is the edge\'s screen pixel', () => {
  for (const wide of [1, 2]) {
    const ring = { width: SP.edge(wide, ZOOMED), offset: -SP.edge(2, ZOOMED) };
    assert.ok(Math.abs(ring.width - 1.44) < 0.01 && Math.abs(ring.offset + 1.44) < 0.01, `a ${wide}px ring 2px in is drawn as ${JSON.stringify(ring)}`);
    assert.deepEqual(across(ring, ZOOMED), [true, false, false]);
  }
  assert.equal(underRing(null, 0, ZOOMED), false);
});

test('the rooms set for the cut are a pixel short of the limit and the limit itself at level 0', () => {
  assert.deepEqual(cutRooms(266, 1), [[265, true], [266, false]]);
});

test('zoomed out, the rooms set stay on their side of the limit wherever they land', () => {
  const [[short, cut], [past, whole]] = cutRooms(266, ZOOMED);
  assert.equal(cut, true);
  assert.equal(whole, false);
  /* The panel's limit is the least whole room in which the lines are whole, so the room at which they turn whole is
     past limit - 1 and at most the limit. A room lands within a screen pixel of the one asked for, and the page's width
     is read in whole page pixels, half a page pixel off at most. */
  const off = ZOOMED + 0.5;
  assert.ok(short + off <= 265 + 1e-9, `the short room lands at most ${short + off}, not past 265`);
  assert.ok(past - off >= 266 - 1e-9, `the room past the limit lands at least ${past - off}, not short of 266`);
});

test('the pixels across the box\'s left side are read in the picture\'s own pixels', () => {
  assert.deepEqual(acrossAt(36, 200.5, 1), [[36, 200], [37, 200], [38, 200]], 'at level 0, a picture pixel a page pixel');
  assert.deepEqual(acrossAt(36, 200.5, 0.5), [[73, 401], [75, 401], [77, 401]], 'on a screen of two pixels a page pixel: the second of each page pixel\'s two');
  assert.deepEqual(acrossAt(35.98, 200, ZOOMED), [[25, 138], [26, 138], [27, 138]], 'zoomed out: the screen pixel the edge is on and the two after it');
});
