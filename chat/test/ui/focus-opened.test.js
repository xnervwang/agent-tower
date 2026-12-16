// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * With Focus view on and tool calls opened from its lines, the Focus button's arrows point away and its click folds
 * those calls again while Focus view stays on, as Claude Code Plus's button does (chat.js paintFocus).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');

test('the button marks opened calls and says what a click does then', () => {
  assert.match(PAGE, /const opened = view\.focus && focusOpen\.size > 0;[\s\S]{0,200}focusBtn\.classList\.toggle\('opened', opened\);/);
  assert.match(PAGE, /const label = FV \? FV\.buttonLabel\(view\.focus, opened\) : 'Focus view';/, "in Claude Code Plus's words (media/focus-view.js)");
  assert.match(CSS, /#focusBtn\[aria-pressed="true"\]\.opened \.fold-in \{\s*display: none;\s*\}\s*#focusBtn\[aria-pressed="true"\]\.opened \.fold-out \{\s*display: block;\s*\}/);
});

test('a click then folds the opened calls and leaves Focus view on; opening or folding a line paints the button again', () => {
  assert.match(PAGE, /focusBtn\.addEventListener\('click', \(\) => \{\s*if \(view\.focus && focusOpen\.size\) \{\s*focusOpen\.clear\(\);\s*renderSide\(\);\s*paintFocus\(\);\s*return;\s*\}\s*view = \{ \.\.\.view, focus: !view\.focus \};/);
  assert.match(PAGE, /if \(focusOpen\.has\(turn\)\) focusOpen\.delete\(turn\); else focusOpen\.add\(turn\);\s*renderSide\(\);\s*paintFocus\(\);/);
});
