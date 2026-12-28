// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The picture Sketch attaches (media/sketch-view.js exportDrawing) is made as Codex's export makes it: cut to what is
 * drawn with 36 pixels round it, on the canvas's colour, at most 2048 pixels on a side and 4,000,000 pixels in all. The
 * drawing itself runs in the page, where the window steps read the PNG; this file tests the scale and the cut.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../../media/sketch-view.js');
const D = require('../../media/sketch-doc.js');

test('a drawing that fits is drawn at its own scale', () => {
  assert.equal(V.pictureScale(500, 400), 1);
  assert.equal(V.pictureScale(2048, 1000), 1);
});

test('a side longer than 2048 is scaled down to 2048, and the other side by the same factor', () => {
  const s = V.pictureScale(4096, 1000);
  assert.ok(Math.ceil(4096 * s) <= 2048 && Math.ceil(4096 * s) >= 2047, String(s));
  assert.ok(Math.abs(s - 0.5) < 0.001);
});

test('a picture of more than 4,000,000 pixels is scaled down until it has no more than that', () => {
  const s = V.pictureScale(2040, 2040);
  const side = Math.ceil(2040 * s);
  assert.ok(side * side <= 4e6, String(side));
  assert.ok((side + 2) * (side + 2) > 4e6, 'no smaller than it needs');
});

test('the cut is the bounding box of the drawn pixels, and an empty picture has none', () => {
  const w = 10, h = 8;
  const data = new Uint8ClampedArray(w * h * 4);
  assert.equal(V.inkedBox(data, w, h), null);
  data[(2 * w + 3) * 4 + 3] = 255;
  data[(5 * w + 7) * 4 + 3] = 1;
  assert.deepEqual(V.inkedBox(data, w, h), { x: 3, y: 2, width: 5, height: 4 });
});

test('an empty drawing exports nothing', async () => {
  assert.deepEqual(await V.exportDrawing(D.empty(), { page: null }), { kind: 'empty' });
});
