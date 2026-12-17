// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where what shows of a request card ends, for the row under its command's box held over a risen card's answers
 * (media/claude-command-cap.js areaFrom and rowHold): at the card's foot as its layout puts it, to the fraction of a
 * pixel, rather than from its clientHeight, which rounds it. A card 268.5px high whose rounded height puts its foot half
 * a pixel lower would keep the whole row over a box that shows less than a line and a half above it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const C = require('../../media/claude-command-cap.js');

/* A card laid out 268.5px inside its 1px edges, from 35.5 to 305.5 on the page, its clientHeight rounded up to 269. */
const CARD = Object.freeze({
  getBoundingClientRect: () => ({ top: 35.5, bottom: 305.5 }),
  clientTop: 1, clientHeight: 269, clientWidth: 330, scrollWidth: 330, offsetHeight: 271,
});
/* The row under the box: held 8px into the card's 8px padding over answers 140px high with the margin over them. */
const PAD = 8;
const STICK = 140 - 8;
const LINE = 19.305;
const BOX = Object.freeze({ top: 69, bottom: 136.5625 });

test('what shows of a card ends at its foot as laid out, inside its bottom edge', () => {
  const a = C.areaFrom(CARD, 1);
  assert.equal(a.top, 36.5);
  assert.equal(a.bottom, 304.5, 'not 305.5, where the rounded clientHeight puts it');
});

test('a scrollbar across the card is left out of what shows', () => {
  const a = C.areaFrom({ ...CARD, scrollWidth: 400, offsetHeight: 281 }, 1);
  assert.equal(a.bottom, 294.5, 'a 10px bar over the bottom edge');
});

test('held from that foot, a row 68px high keeps its button line over a box with less than a line and a half above it', () => {
  const floor = C.areaFrom(CARD, 1).bottom - PAD - STICK + 1;
  assert.equal(floor, 165.5, 'a pixel under the row\'s foot, 4px over the answers at 168.5');
  const h = C.rowHold({ box: BOX, floor, top: 36.5, scroll: 0, row: 68, button: 23, line: LINE });
  assert.deepEqual([h.kept, h.sunk, h.covers, h.risen], [23, 45, false, 'part'], 'its button line kept, the rest sunk, the box ending over it');
  const rounded = C.rowHold({ box: BOX, floor: floor + 0.5, top: 36.5, scroll: 0, row: 68, button: 23, line: LINE });
  assert.equal(rounded.kept, 68, 'half a pixel lower, the whole row would cover the box\'s end');
});
