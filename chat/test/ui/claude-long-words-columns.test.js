// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The columns a call row's line holds in the claude-long-words window step (test/vscode/chat/lib/
 * claude-long-words-columns.js): read off the line's width, which claude-line-cut.css makes a whole number of columns
 * and half a column more, and the page width that gives the columns the panel's rows were measured at on a machine
 * whose monospace font gives the line other columns at the step's width.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const COL = require('../../../test/vscode/chat/lib/claude-long-words-columns');

const STEP = path.join(__dirname, '..', '..', '..', 'test', 'vscode', 'chat', 'lib', 'claude-long-words.js');

test('the columns a line holds, read off its width of whole columns and half a column more', () => {
  assert.equal(COL.columnsOf(41.5 * 6.63, 6.63), 41);
  assert.equal(COL.columnsOf(40.5 * 6.65, 6.65), 40);
  assert.equal(COL.columnsOf(68.5 * 8.4, 8.4), 68);
  assert.equal(COL.columnsOf(100, 0), 0, 'no column width, no columns');
});

test('the page width to try: the pixels of the missing or extra columns away, at least one', () => {
  assert.equal(COL.widthFor(393, 40, 41, 6.65), 400, 'a column short: 6.65px more, rounded up');
  assert.equal(COL.widthFor(346, 33, 34, 6.63), 353);
  assert.equal(COL.widthFor(700, 67, 68, 8.4), 709);
  assert.equal(COL.widthFor(393, 42, 41, 6.63), 386, 'a column over: that much less');
  assert.equal(COL.widthFor(393, 41, 41, 6.63), 393, 'already there');
  assert.equal(COL.widthFor(393, 40, 41, 0), 393, 'no column width read: left as it is');
  assert.equal(COL.widthFor(393, 40, 41, 0.2), 394, 'at least a pixel');
});

test('the page moves a little at a time until the new file\'s line holds the columns and the Edit\'s one fewer', () => {
  assert.ok(COL.STEP * 2 < 6.63, 'a step is less than half a column');
  assert.equal(COL.nextWidth(398, 41, 40, 41), 398, 'both hold theirs: left as it is');
  assert.equal(COL.nextWidth(398, 41, 39, 41), 400, 'the Edit\'s line a column short: wider');
  assert.equal(COL.nextWidth(392, 40, 38, 41), 394, 'both short: wider');
  assert.equal(COL.nextWidth(405, 42, 41, 41), 403, 'the new file\'s line a column over: narrower');
  assert.equal(COL.nextWidth(402, 41, 41, 41), 400, 'the Edit\'s line a column over: narrower');
});

test('each width the step sizes the page to names columns the panel\'s rows were measured at', () => {
  const src = fs.readFileSync(STEP, 'utf8');
  const widths = src.match(/const WIDTHS = Object\.freeze\(\[([\s\S]*?)\]\);/);
  assert.ok(widths, 'WIDTHS is in the step');
  const wants = [...widths[1].matchAll(/\[(\d+), '[^']+', '(?:dark|light)', (\d+)\]/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.deepEqual(wants, [[393, 41], [346, 34], [346, 34], [700, 68]]);
  const PANEL_ROWS = Object.fromEntries([...src.matchAll(/^ {2}(\d+): \[$/gm)].map((m) => [m[1], true]));
  for (const [, want] of wants) assert.ok(PANEL_ROWS[want], `the panel's rows at ${want} columns are in PANEL_ROWS`);
  assert.match(src, /COL\.nextWidth\(page, held, edit, want\)/, 'the page is moved toward those columns');
  assert.match(src, /const cols = COL\.columnsOf\(fetchRow\.lines\[0\]\.width, fetchRow\.lines\[0\]\.ch\);/, 'the rows are compared at the columns read off the line');
});
