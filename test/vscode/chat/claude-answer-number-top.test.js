// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks how the window step claude-answer-number-top finds the rows an answer's number is drawn in, on pictures made
   here of a lit answer: its fill, the 1px ring inside its edge that follows its 6px corners, the figure "1" and a first
   letter on the same rows. In a window zoomed out to level -2 (a screen pixel is 1.44 page pixels) the answer is cut
   out of the window's picture starting at the screen pixel that holds its corner, for each position of the corner
   within a screen pixel; at level 0 the picture is of the answer alone. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { inkRows, cutAnswer, inkOfAnswer } = require('./lib/claude-answer-number-top');
const palette = require('../../../chat/test/ui/palette');

const CARD = [43, 43, 43], FILL = palette.rgb(palette.colour('claude-code', 'deep')), RING = [89, 125, 175], INK = [255, 255, 255];
/* A lit one-line answer as readAnswers gives it: 8px of padding at its left, 5px at its top, a 16px column for its
   number, a line 18px high, its words from 30.5px. */
const ANSWER = Object.freeze({ padLeft: 8, padTop: 5, borderTop: 0, number: { width: 16 }, lineHeight: 18, width: 168.5, height: 27.99,
  first: { left: 30.5, right: 38, top: 6.2, bottom: 21.8 } });
const RADIUS = 6;
/* Where the figure and the letter are drawn, in page pixels from the answer's top left. */
const FIGURE = { left: 14.5, right: 16, top: 8.8, bottom: 18.8 };
const LETTER = { left: 31, right: 37.5, top: 8.8, bottom: 18.8 };

/* How far point (x, y) is inside the rectangle from (l, t) to (r, b) with corners of radius `rad`: below 0 outside. */
function inside(x, y, l, t, r, b, rad) {
  const cx = Math.min(Math.max(x, l + rad), r - rad), cy = Math.min(Math.max(y, t + rad), b - rad);
  if (cx !== x && cy !== y) return rad - Math.hypot(x - cx, y - cy);
  return Math.min(x - l, r - x, y - t, b - y);
}

/* A picture `w` by `h` pixels, each `px` page pixels, of the answer whose box is `bb` (page pixels) on the card: its
   box, its ring and its corners on whole pixels, as the screen draws an edge, the ring one pixel wide, and each
   pixel the mean of 4 by 4 points in it. */
function picture(w, h, px, bb) {
  const L = Math.round(bb.x / px), T = Math.round(bb.y / px), R = Math.round((bb.x + bb.width) / px), B = Math.round((bb.y + bb.height) / px);
  const rad = RADIUS / px;
  const data = Buffer.alloc(w * h * 4);
  const within = (g, u, v) => u >= g.left && u < g.right && v >= g.top && v < g.bottom;
  for (let Y = 0; Y < h; Y++) {
    for (let X = 0; X < w; X++) {
      const sum = [0, 0, 0];
      for (let j = 0; j < 4; j++) {
        for (let i = 0; i < 4; i++) {
          const x = X + (i + 0.5) / 4, y = Y + (j + 0.5) / 4;
          const d = inside(x, y, L, T, R, B, rad);
          const u = x * px - bb.x, v = y * px - bb.y;
          const c = d < 0 ? CARD : d < 1 ? RING : within(FIGURE, u, v) || within(LETTER, u, v) ? INK : FILL;
          for (let k = 0; k < 3; k++) sum[k] += c[k] / 16;
        }
      }
      data.set([Math.round(sum[0]), Math.round(sum[1]), Math.round(sum[2]), 255], (Y * w + X) * 4);
    }
  }
  return { width: w, height: h, data };
}

/* `steps` by `steps` places of the answer's corner across the screen pixel at (20, 10). */
function places(px, steps) {
  const out = [];
  for (let i = 0; i < steps; i++) for (let j = 0; j < steps; j++) out.push({ x: 20 * px + (i / steps) * px, y: 10 * px + (j / steps) * px, width: ANSWER.width, height: ANSWER.height });
  return out;
}

const PX = 1.44;

test('in a zoomed-out window the number of a lit answer is read in the rows of the words\' first letter, wherever the answer falls in its screen pixels', () => {
  const lineTop = ANSWER.borderTop + ANSWER.padTop;
  const off = [];
  for (const bb of places(PX, 12)) {
    const all = picture(160, 40, PX, bb);
    const got = inkOfAnswer(cutAnswer(all, bb, PX), ANSWER, PX);
    const ok = !!got.number && !!got.letter && got.number.top >= lineTop - got.slack && got.number.bottom <= lineTop + ANSWER.lineHeight + got.slack
      && Math.abs(got.number.top - got.letter.top) <= PX + 1e-6 && Math.abs(got.number.bottom - got.letter.bottom) <= PX + 1e-6;
    if (!ok) off.push({ at: [bb.x, bb.y].map((v) => Math.round(v * 100) / 100), number: got.number, letter: got.letter });
  }
  assert.deepEqual(off.slice(0, 3), [], `${off.length} of 144 places read the number off its letter's rows`);
});

test('these pictures put the ring where a column 3px in from the cut\'s left reads the fill under it as ink', () => {
  /* A reading that takes the ground from the pixel 3px in from the left of the picture cut out instead of between the
     number and the words: rows of the number's column against that pixel. */
  const lineTop = ANSWER.borderTop + ANSWER.padTop;
  let off = 0;
  for (const bb of places(PX, 12)) {
    const { img, scale, shift } = cutAnswer(picture(160, 40, PX, bb), bb, PX);
    const r = inkRows(img, scale, ANSWER.padLeft + shift.x, ANSWER.padLeft + ANSWER.number.width + shift.x, Math.max(2, lineTop - PX) + shift.y,
      Math.min(ANSWER.height - 2, lineTop + ANSWER.lineHeight + PX) + shift.y);
    if (!r || r.top - shift.y < FIGURE.top - 2 * PX || r.bottom - shift.y > FIGURE.bottom + 2 * PX) off++;
  }
  assert.ok(off > 0, 'at some places of the answer the ring falls under that column');
});

test('at level 0 the number is read in the rows of the words\' first letter in a picture of the answer alone', () => {
  for (const scale of [1, 2]) {
    const bb = { x: 0, y: 0, width: ANSWER.width, height: ANSWER.height };
    const img = picture(Math.ceil(ANSWER.width * scale), Math.ceil(ANSWER.height * scale), 1 / scale, bb);
    const got = inkOfAnswer({ img, scale, shift: { x: 0, y: 0 } }, ANSWER, 1);
    assert.ok(got.number && got.letter, `scale ${scale}: both are found`);
    assert.ok(Math.abs(got.number.top - got.letter.top) <= 1 && Math.abs(got.number.bottom - got.letter.bottom) <= 1,
      `scale ${scale}: ${JSON.stringify(got)}`);
  }
});
