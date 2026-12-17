// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for lib/step-rail.js, which the timeline window step judges the line down a reply's steps by: 7px short of
 * each dot's middle on either side, whether a step between two others draws it as one line with a gradient's gap or,
 * as a Claude Code or OpenCode call whose dot is placed by its name, in two parts, the row's own down to the dot and
 * its time line's from under the dot to the row's foot; and no row overlapping the one above.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { railClear } = require('./lib/step-rail');

/* Four calls each under a time line, their dots 30.75px into their rows. */
const calls = () => [
  { steps: 'first', dot: 30.75, top: 37.75, end: 111.625, clear: null, low: null, height: 111.625, over: 0 },
  { steps: 'mid', dot: 30.75, top: 0, end: 23.75, clear: null, low: { top: 37.75, end: 111.625 }, height: 111.625, over: 0 },
  { steps: 'mid', dot: 30.75, top: 0, end: 23.75, clear: null, low: { top: 37.75, end: 111.625 }, height: 111.625, over: 0 },
  { steps: 'last', dot: 30.75, top: 0, end: 23.75, clear: null, low: null, height: 111.625, over: 0 },
];
/* A thinking row, a call between two others, then a thinking row, the thinking rows' line in one piece. */
const mixed = () => [
  { steps: 'first', dot: 14.5, top: 21.5, end: 30, clear: null, low: null, height: 30, over: -7.8 },
  { steps: 'mid', dot: 30.75, top: 0, end: 23.75, clear: null, low: { top: 37.75, end: 74 }, height: 74, over: 0 },
  { steps: 'last', dot: 14.5, top: 0, end: 7.5, clear: null, low: null, height: 30, over: 0 },
];

test('a call between two others clears its dot by 7px with its line in two parts', () => {
  assert.equal(railClear(calls()), true);
  assert.equal(railClear(mixed()), true);
});

test('a step between two others that draws one line with a gradient clears its dot by 7px', () => {
  const rows = mixed();
  rows[1] = { steps: 'mid', dot: 14.5, top: 0, end: 60, clear: [7.5, 21.5], low: null, height: 60, over: 0 };
  assert.equal(railClear(rows), true);
  rows[1].clear = [10.5, 21.5];
  assert.equal(railClear(rows), false, 'a gap that starts 4px over the dot');
});

test('the line is not clear when a part is missing, runs into a dot or stops short of the row\'s foot', () => {
  const none = calls();
  none[1].low = null;
  assert.equal(railClear(none), false, 'nothing drawn under the dot of a step between two others');
  const into = calls();
  into[2].end = 29;
  assert.equal(railClear(into), false, 'the row\'s part running down to 1.75px over the dot');
  const under = calls();
  under[1].low.top = 32;
  assert.equal(railClear(under), false, 'the part under the dot starting 1.25px under its middle');
  const short = calls();
  short[2].low.end = 100;
  assert.equal(railClear(short), false, 'the part under the dot ending 11px over the row\'s foot');
  const first = calls();
  first[0].top = 33;
  assert.equal(railClear(first), false, 'the first row\'s line starting 2.25px under its dot');
  const last = calls();
  last[3].end = 27;
  assert.equal(railClear(last), false, 'the last row\'s line ending 3.75px over its dot');
});

test('no row overlaps the one above it', () => {
  const rows = mixed();
  rows[1].over = 2.4;
  assert.equal(railClear(rows), false);
  rows[1].over = 0.5;
  assert.equal(railClear(rows), true, 'half a pixel is rounding');
});

test('a single step or nothing read is not a run of steps', () => {
  assert.equal(railClear([]), false);
  assert.equal(railClear([calls()[0]]), false);
  assert.equal(railClear(null), false);
});

test('in a zoomed-out window a length may be off by a screen pixel, elsewhere by a page pixel', () => {
  const rows = calls();
  rows[1].low.top = 39.05;
  assert.equal(railClear(rows), false, '1.3px off in a window drawn at one screen pixel a page pixel');
  assert.equal(railClear(rows, 1.44), true, 'within one screen pixel of 1.44 page pixels');
});
