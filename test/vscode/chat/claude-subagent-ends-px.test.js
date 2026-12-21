// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks that the window step claude-subagent-ends (lib/claude-subagent-ends.js) reads the stopped command's dot, a
   1.5px ring (chat/media/claude-agent-steps.css), as each window draws it on whole screen pixels: 1px on a page laid
   out at level 0, 1.5px on a screen of two device pixels per page pixel, 1.44px in a window zoomed out to level -2;
   and that a filled dot, an edge of another style or of another width is no ring. */
const test = require('node:test');
const assert = require('node:assert/strict');

const { ring } = require('./lib/claude-subagent-ends');

/* One screen pixel in page pixels: level 0, a screen of two device pixels per page pixel, level -2. */
const FLAT = 1;
const SHARP = 0.5;
const ZOOMED = 1.44;
const NONE = 'rgba(0, 0, 0, 0)';
const RED = 'oklch(0.665125 0.204621 20)';

test('the stopped command\'s ring, as each window draws its 1.5px edge', () => {
  assert.ok(ring({ border: '1px solid', fill: NONE }, FLAT), 'level 0: one page pixel');
  assert.ok(ring({ border: '1.5px solid', fill: NONE }, SHARP), 'two device pixels per page pixel: three of them');
  assert.ok(ring({ border: '1.44px solid', fill: NONE }, ZOOMED), 'level -2: one screen pixel');
  assert.ok(ring({ border: '1px solid', fill: 'transparent' }, FLAT), 'transparent as some pages give it');
});

test('a filled dot, or an edge of another style or width, is no ring', () => {
  for (const px of [FLAT, SHARP, ZOOMED]) assert.ok(!ring({ border: '0px none', fill: RED }, px), `the failed command's filled dot at ${px}`);
  assert.ok(!ring({ border: '1px dashed', fill: NONE }, FLAT), 'a dashed edge');
  assert.ok(!ring({ border: '1px solid', fill: RED }, FLAT), 'a filled ring');
  assert.ok(!ring({ border: '2px solid', fill: NONE }, FLAT), 'a 2px edge at level 0');
  assert.ok(!ring({ border: '1.44px solid', fill: NONE }, FLAT), 'one screen pixel of level -2 read at level 0');
  assert.ok(!ring({ border: '1px solid', fill: NONE }, SHARP), 'a 1px edge where 1.5px is three device pixels');
  assert.ok(!ring(null, FLAT) && !ring({}, FLAT), 'no reading');
});
