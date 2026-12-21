// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks how the pin and fold step reads its dyed picture of #middle (lib/pin-and-fold.js middlePicture(),
   magentaAround()) in a window zoomed out to level -2, where a screen pixel is 1.44 page pixels, and at level 0. The
   pictures are made here the way such a window draws the pinned message over a dyed log: the page's background over the
   strip above the pin and beside it to the scrollbar, the pin with its round corners, in high contrast its frame along
   its top edge, and every edge on a whole screen pixel. The geometry is what a window of 1440 by 900 at level -2 gives
   with the tab about 300px wide: #middle's box in the window's page pixels, the pin's box, the scrollbar's width as the
   page gives it (9) and as it is drawn (7 screen pixels), and the frame on the screen row under the box's top. */
const test = require('node:test');
const assert = require('node:assert/strict');

const pixels = require('../lib/pixels');
const PF = require('./lib/pin-and-fold');

const ZOOMED = 1.44;
const BOX = { x: 353.4075, y: 146.205, width: 300.96, height: 1116.585 };
const PARTS = {
  middle: { width: 300.96, height: 1116.585 }, logTop: 0, logLeft: 0, logRight: 300.96, sb: 9,
  pin: { left: 15.9975, top: 9.99, right: 284.9625, bottom: 65.88 }, radii: [12, 12, 12, 12],
  topEdge: { width: 1.44, color: 'rgb(111, 195, 223)' },
};
const FRAME = [111, 195, 223];
const PAGE = [0, 0, 0], PIN = [47, 95, 151], DYED = [255, 0, 255], AROUND = [31, 31, 31];

/* A picture `width` by `height` whose pixel (x, y) is colour(x, y), as a PNG. */
function png(width, height, colour) {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = colour(x, y), i = (y * width + x) * 4;
      data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255;
    }
  }
  return pixels.encode({ width, height, data });
}

/* Whether point (x, y) is in the box l, t, r, b with round corners of radius `rad`. */
function inRound(x, y, [l, t, r, b], rad) {
  if (x < l || x >= r || y < t || y >= b) return false;
  const cx = Math.min(Math.max(x, l + rad), r - rad), cy = Math.min(Math.max(y, t + rad), b - rad);
  return Math.hypot(x - cx, y - cy) <= rad;
}

/* The window at level -2 in its screen pixels, with #middle at BOX: each edge of #middle's parts on the screen pixel at
   or after it, the scrollbar 7 screen pixels at the log's right, its track showing the dyed log. `gap` leaves the log's
   first screen row uncovered, as a strip one screen pixel short would; `frame` false draws no frame. */
function zoomedWindow({ gap = false, frame = true } = {}) {
  const X = (x) => Math.ceil((BOX.x + x) / ZOOMED), Y = (y) => Math.ceil((BOX.y + y) / ZOOMED);
  const p = PARTS.pin;
  const log = [X(PARTS.logLeft), Y(PARTS.logTop), Math.floor((BOX.x + PARTS.logRight) / ZOOMED), Y(PARTS.middle.height)];
  const bar = log[2] - 7;
  const box = [X(p.left), Y(p.top), X(p.right), Y(p.bottom)];
  return png(log[2] + 20, Y(120), (x, y) => {
    if (x < log[0] || x >= log[2] || y < log[1] || y >= log[3]) return AROUND;
    if (inRound(x + 0.5, y + 0.5, box, 12 / ZOOMED)) return frame && y === box[1] ? FRAME : PIN;
    if (x < bar && y < Y(p.bottom + 3) && !(gap && y === log[1])) return PAGE;
    return DYED;
  });
}

/* What a window zoomed out gives for a picture of #middle itself: the page from BOX read as screen pixels, a page pixel
   to each of its pixels, so that its top left is #middle's point (BOX.x, BOX.y) times 0.44, under the pin, and it is
   1.44 times #middle's size. */
function misplacedMiddle() {
  const p = PARTS.pin, ox = BOX.x * (ZOOMED - 1), oy = BOX.y * (ZOOMED - 1);
  return png(Math.round(PARTS.middle.width * ZOOMED), Math.round(160 * ZOOMED), (i, j) => {
    const x = ox + i + 0.5, y = oy + j + 0.5;
    if (x >= PARTS.logRight) return AROUND;
    if (inRound(x, y, [p.left, p.top, p.right, p.bottom], 12)) return PIN;
    if (x < PARTS.logRight - 10.08 && y < p.bottom + 3) return PAGE;
    return DYED;
  });
}

/* The page and the chat frame the step reads from: a screen pixel of `px` page pixels, #middle at BOX, `window` the
   window's picture and `middle` the picture of #middle; `took` lists which were taken. */
function stand({ px, window, middle }) {
  const took = [];
  const chat = { evaluate: async () => px, locator: () => ({ boundingBox: async () => ({ ...BOX }), screenshot: async () => { took.push('#middle'); return middle; } }) };
  const page = { screenshot: async () => { took.push('window'); return window; } };
  return { chat, page, took };
}

const read = (pic, edge = FRAME) => PF.magentaAround(pic, PARTS, { beside: true, edge });

test('level -2: the window is pictured, read in its screen pixels, and nothing is found round a pin that covers the log', async () => {
  const s = stand({ px: ZOOMED, window: zoomedWindow(), middle: misplacedMiddle() });
  const pic = await PF.middlePicture(s.page, s.chat, PARTS.middle.width);
  assert.deepEqual(s.took, ['window']);
  const seen = read(pic);
  assert.deepEqual([seen.strip, seen.corners, seen.beside], [0, 0, 0], JSON.stringify(seen));
  assert.ok(seen.edgeOf > 0 && seen.edgeIn === seen.edgeOf, `the frame on the screen row under the box's top is found: ${seen.edgeIn} of ${seen.edgeOf}`);
});

test('level -2: #middle\'s own picture, read as the page\'s pixels, shows the dyed log round the same pin', () => {
  const img = pixels.decode(misplacedMiddle());
  const k = img.width / PARTS.middle.width;
  const at = (x, y) => {
    const X = Math.floor(x * k), Y = Math.floor(y * k);
    if (X < 0 || Y < 0 || X >= img.width || Y >= img.height) return null;
    const i = (Y * img.width + X) * 4;
    return [img.data[i], img.data[i + 1], img.data[i + 2]];
  };
  const seen = read({ at, scale: k, px: ZOOMED });
  assert.ok(seen.strip > 0 && seen.beside > 0, JSON.stringify(seen));
});

test('level -2: a strip a screen row short, and a pin with no frame, are still found', async () => {
  const short = await PF.middlePicture(stand({ px: ZOOMED, window: zoomedWindow({ gap: true }) }).page, stand({ px: ZOOMED }).chat, PARTS.middle.width);
  const seen = read(short);
  assert.ok(seen.strip > 0 && seen.beside > 0, `the log's first screen row shows: ${JSON.stringify(seen)}`);
  const bare = await PF.middlePicture(stand({ px: ZOOMED, window: zoomedWindow({ frame: false }) }).page, stand({ px: ZOOMED }).chat, PARTS.middle.width);
  assert.equal(read(bare).edgeIn, 0);
});

/* #middle at level 0, a page pixel to each of its pixels, as at level -2 but with no rounding: the scrollbar 10px wide
   as the page gives it, the frame on the box's top row. `gap` leaves the log's first row uncovered. */
function flatMiddle({ gap = false } = {}) {
  const p = PARTS.pin, box = [16, 10, 285, 66];
  return png(301, 120, (x, y) => {
    if (x >= 301) return AROUND;
    if (inRound(x + 0.5, y + 0.5, box, 12)) return y === 10 ? FRAME : PIN;
    if (x < 291 && y < p.bottom + 3 && !(gap && y === 0)) return PAGE;
    return DYED;
  });
}

test('level 0: #middle\'s own picture is read as before, with a pixel of slack: clear round a covering pin, a row short found', async () => {
  const flat = { ...PARTS, logRight: 301, sb: 10, pin: { left: 16, top: 10, right: 285, bottom: 66 }, topEdge: { width: 1, color: 'rgb(111, 195, 223)' } };
  const s = stand({ px: 1, middle: flatMiddle() });
  const pic = await PF.middlePicture(s.page, s.chat, 301);
  assert.deepEqual(s.took, ['#middle']);
  const seen = PF.magentaAround(pic, flat, { beside: true, edge: FRAME });
  assert.deepEqual([seen.strip, seen.corners, seen.beside, seen.edgeIn === seen.edgeOf && seen.edgeOf > 0], [0, 0, 0, true], JSON.stringify(seen));
  const short = await PF.middlePicture(stand({ px: 1 }).page, stand({ px: 1, middle: flatMiddle({ gap: true }) }).chat, 301);
  const gap = PF.magentaAround(short, flat, { beside: true, edge: FRAME });
  assert.ok(gap.strip > 0 && gap.beside > 0, JSON.stringify(gap));
});
