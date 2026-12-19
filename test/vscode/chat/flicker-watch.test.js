// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * lib/flicker-watch.js judge(): the layout shifts it adds up are those a user sees. Left out are a shift under the
 * opening block or while the page is hidden, and one whose every source had no box in the frame before (a row the
 * browser skipped while out of sight, laid out as it comes into sight); a shift with a source that moved counts.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const FW = require('./lib/flicker-watch');

const rec = (shifts, seen) => ({ shifts, seen, muts: [], scroll: [], lsOk: true, frames: [], inks: [] });
const moved = { n: 'div.md@i3', p: [32, 99, 1005, 58], c: [16, 35, 1021, 95] };
const fresh = { n: 'div.md@i4', p: [0, 0, 0, 0], c: [16, 621, 1021, 20] };

test('a shift under the opening block or while the page is hidden is left out', () => {
  const seen = [{ t: 1000, vis: 0, hid: true, s: '', cover: true, bare: false }, { t: 2100, vis: 5, hid: false, s: 'idle', cover: false, bare: false }];
  const j = FW.judge(rec([{ t: 2053, v: 0.5, input: false, src: [moved, fresh] }, { t: 2101, v: 0.3, input: false, src: [moved] }], seen), 0, 5000);
  assert.equal(j.cls, 0, 'the first under the block, the second in the frame the block went');
  assert.deepEqual(j.shiftsLeftOut, { unseen: 2, appearing: 0 });
});

test('a shift whose every source had no box before is left out; one with a source that moved counts', () => {
  const seen = [{ t: 0, vis: 5, hid: false, s: 'idle', cover: false, bare: false }];
  const j = FW.judge(rec([{ t: 1300, v: 0.05, input: false, src: [fresh, { ...fresh, n: 'div.tool-head@i4' }] }, { t: 1500, v: 0.07, input: false, src: [fresh, moved] }], seen), 0, 5000);
  assert.equal(j.cls, 0.07);
  assert.deepEqual(j.shiftsLeftOut, { unseen: 0, appearing: 1 });
});
