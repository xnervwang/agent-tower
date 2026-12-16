// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply's table on Codex's page, as the Claude Code panel's new look draws it (media/chat.js wrapTables): in a box
 * named Table that scrolls sideways, which the keys can scroll, faded at a side with more to show, with no Copy table.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

test('on Codex\'s page each table of a reply goes in a scrolling box named Table, as the Claude Code panel\'s, with no Copy table', () => {
  assert.match(PAGE, /if \(AGENT === 'Codex' \|\| AGENT === 'Claude Code'\) wrapTables\(target\);/, 'Codex\'s page, and Claude Code\'s (claude-panel-cc4.test.js)');
  const fn = PAGE.slice(PAGE.indexOf('  function wrapTables(target) {'), PAGE.indexOf('  const TABLE_STEP = 40;'));
  assert.ok(fn.length > 0);
  assert.match(fn, /scroll\.tabIndex = 0;\n\s+scroll\.setAttribute\('role', 'group'\);\n\s+scroll\.setAttribute\('aria-label', 'Table'\);/);
  assert.match(fn, /box\.append\(scroll\);/, 'the box holds the scrolling table alone');
  assert.match(fn, /if \(e\.key !== 'ArrowLeft' && e\.key !== 'ArrowRight'\) return;/, 'Left and Right scroll it');
  assert.match(fn, /scroll\.classList\.toggle\('more-right', scroll\.scrollLeft \+ scroll\.clientWidth < scroll\.scrollWidth - 1\);/);
  assert.doesNotMatch(PAGE, /Copy table|table-copy|Scrollable table/, 'no Copy table');
  assert.doesNotMatch(CSS, /table-copy/);
  for (const sel of ['.md-table > .table-scroll {', '.md-table > .table-scroll.more-right {', '.md-table > .table-scroll.more-left {']) assert.ok(CSS.includes(sel), sel);
  assert.match(CSS, /\.md-table > \.table-scroll \{\n\s+overflow-x: auto;/);
});
