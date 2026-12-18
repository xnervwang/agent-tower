// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * In media/claude-command-cap.js, areaFrom preserves the fractional bottom edge of the request card's visible interior
 * because clientHeight rounds to a whole pixel; rowHold uses that edge to decide how much of the button row under a
 * long command's box stays sticky over the answers while the card is raised over the conversation. A card 268.5px high
 * whose rounded height puts its bottom half a pixel lower would keep the whole row over a box that shows less than a
 * line and a half above it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const C = require('../../media/claude-command-cap.js');

/* A card laid out 268.5px inside its 1px edges, from 35.5 to 305.5 on the page, its clientHeight rounded up to 269. */
const CARD = Object.freeze({
  getBoundingClientRect: () => ({ top: 35.5, bottom: 305.5 }),
  clientTop: 1, clientHeight: 269, clientWidth: 330, scrollWidth: 330, offsetHeight: 271,
});
/* The row under the box is held 8px into the card's 8px padding, above answers 140px high with their top margin. */
const PAD = 8;
const STICK = 140 - 8;
const LINE = 19.305;
const BOX = Object.freeze({ top: 69, bottom: 136.5625 });

test('the visible part of a card ends at its laid-out bottom, inside its bottom border', () => {
  const a = C.areaFrom(CARD, 1);
  assert.equal(a.top, 36.5);
  assert.equal(a.bottom, 304.5, 'not 305.5, where the rounded clientHeight puts it');
});

test('a horizontal scroll bar is not counted in the visible part', () => {
  const a = C.areaFrom({ ...CARD, scrollWidth: 400, offsetHeight: 281 }, 1);
  assert.equal(a.bottom, 294.5, 'a 10px bar over the bottom edge');
});

test('held from that bottom, a 68px row keeps only its button line when keeping all of it would leave less than a line and a half of the box above it', () => {
  const floor = C.areaFrom(CARD, 1).bottom - PAD - STICK + 1;
  assert.equal(floor, 165.5, 'a pixel under the row\'s bottom, 4px above the answers at 168.5');
  const h = C.rowHold({ box: BOX, floor, top: 36.5, scroll: 0, row: 68, button: 23, line: LINE });
  assert.deepEqual([h.kept, h.sunk, h.covers, h.risen], [23, 45, false, 'part'], 'the button line kept, the rest sunk, and the box ending above the row');
  const rounded = C.rowHold({ box: BOX, floor: floor + 0.5, top: 36.5, scroll: 0, row: 68, button: 23, line: LINE });
  assert.equal(rounded.kept, 68, 'half a pixel lower, the whole row would cover the box\'s end');
});
