// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tab through the row under the message box of a Claude Code or OpenCode page in the order it is seen
 * (media/claude-footer-tab.js): with the model's name on a line over the buttons, Tab from the typing goes to it first,
 * as in the Claude Code panel's footer; with the row on one line in the page's order the browser's Tab is left alone.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { seenOrder, step } = require('../../media/claude-footer-tab');
const { SCRIPTS } = require('../../src/ui/page-files');

/* A narrow box's row: the add and commands buttons and the ring under the model's name, which comes later in the page. */
const NARROW = [
  { key: 0, top: 40, height: 26, left: 5 },    // +
  { key: 1, top: 40, height: 26, left: 33 },   // /
  { key: 2, top: 8, height: 20, left: 60 },    // ring, gone up after the model's name
  { key: 3, top: 6, height: 24, left: 5 },     // the model's name
  { key: 4, top: 40, height: 26, left: 200 },  // the mode
];
/* A wide box's row: everything on one line in the page's order. */
const WIDE = [
  { key: 0, top: 6, height: 26, left: 5 },
  { key: 1, top: 6, height: 26, left: 33 },
  { key: 2, top: 9, height: 20, left: 61 },
  { key: 3, top: 7, height: 24, left: 90 },
];

test('the row is gone through by line, top to bottom, each line from the left', () => {
  assert.deepEqual(seenOrder(NARROW), [3, 2, 0, 1, 4]);
  assert.deepEqual(seenOrder(WIDE), [0, 1, 2, 3]);
});

test("with the model's name over the buttons, Tab from the typing goes to it, then on by the row as seen", () => {
  const seen = seenOrder(NARROW);
  const dom = [0, 1, 2, 3, 4];
  assert.deepEqual(step(seen, dom, -1, false), { to: 0 });
  assert.equal(seen[0], 3);
  assert.deepEqual(step(seen, dom, 0, false), { to: 1 });
  assert.deepEqual(step(seen, dom, 1, false), { to: 2 });
  /* Shift+Tab on the first part back to the typing, and past the last part on from the row's last in the page. */
  assert.deepEqual(step(seen, dom, 0, true), { to: -1 });
  assert.deepEqual(step(seen, dom, 4, false), { last: true });
  /* Shift+Tab from the typing is the page's (the permission mode) or the browser's. */
  assert.equal(step(seen, dom, -1, true), null);
});

test("with the row seen in the page's order the browser's Tab is left alone", () => {
  assert.equal(step(seenOrder(WIDE), [0, 1, 2, 3], -1, false), null);
  assert.equal(step(seenOrder(WIDE), [0, 1, 2, 3], 2, true), null);
});

test('the page loads the script', () => {
  assert.ok(SCRIPTS.some((e) => e[1] === 'claude-footer-tab.js'));
});
