// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window step claude-call-cost checks that the Edit's time line wraps where it is wider than its row and stays on
 * one line where it fits, rather than that it wraps at a width at which a machine's narrower monospace font (Windows'
 * Consolas) fits it on one line. The line keeps no height of its own, so how it wraps is read off its parts' boxes, and
 * its width on one line off its stamp in a line as wide as it needs.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CC = require('./lib/claude-call-cost');

test('the time line wraps where it does not fit its row, and only there', () => {
  const v = (oneLine, width) => ({ oneLine, width });
  assert.equal(CC.wrapsRight(v(318, 330), 1, false), true, 'it fits: one line');
  assert.equal(CC.wrapsRight(v(318, 330), 2, false), false, 'it fits but wraps');
  assert.equal(CC.wrapsRight(v(344, 330), 2, false), true, 'it does not fit: it wraps');
  assert.equal(CC.wrapsRight(v(344, 330), 1, false), false, 'it does not fit and runs on one line');
  assert.equal(CC.wrapsRight(v(330.4, 330), 1, false), true, 'half a pixel of rounding fits');
  assert.equal(CC.wrapsRight(v(318, 330), 1, true), false, 'where it must wrap, a line that fits is a wrong width');
  assert.equal(CC.wrapsRight(v(344, 330), 2, true), true);
  assert.equal(CC.wrapsRight(null, 2, false), false, 'no line read');
});

test('the step reads the width of the line on one line and must see it wrap at the narrower width alone', () => {
  const src = fs.readFileSync(path.join(__dirname, 'lib', 'claude-call-cost.js'), 'utf8');
  assert.match(src, /meta\.style\.width = '100000px';\n\s*const oneLine = stamp \? stamp\.getBoundingClientRect\(\)\.width/);
  assert.match(src, /const oneLine = [^\n]+\n\s*meta\.style\.width = was;/, 'the line is put back as it was');
  assert.match(src, /checkLine\(`\$\{label\}, \$\{px\} wide`, await lineOf\('Edit', editName\), px === WIDTHS\[0\]\);/);
  assert.doesNotMatch(src, /check\(!!v && lines\.length >= 2,/, 'not that it wraps whatever its width on one line');
});
