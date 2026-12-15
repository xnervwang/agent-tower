// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply's table on Codex's page, as Codex's page draws it (media/chat.js wrapTables): in a box that scrolls sideways,
 * which the keys can scroll, faded at a side with more to show, under a Copy table button that copies the table as the
 * reply wrote it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

test('on Codex\'s page each table of a reply goes in a scrolling box named Scrollable table, with Copy table over it', () => {
  assert.match(PAGE, /if \(AGENT === 'Codex'\) wrapTables\(target, C\.driveSlashes\(text\)\);/, 'Codex\'s page alone');
  const fn = PAGE.slice(PAGE.indexOf('  function wrapTables(target, src) {'), PAGE.indexOf('  const TABLE_STEP = 40;'));
  assert.ok(fn.length > 0);
  assert.match(fn, /scroll\.tabIndex = 0;\n\s+scroll\.setAttribute\('role', 'region'\);\n\s+scroll\.setAttribute\('aria-label', 'Scrollable table'\);/);
  assert.match(fn, /copy\.setAttribute\('aria-label', 'Copy table'\);/);
  assert.match(fn, /if \(e\.key !== 'ArrowLeft' && e\.key !== 'ArrowRight'\) return;/, 'Left and Right scroll it');
  assert.match(fn, /scroll\.classList\.toggle\('more-right', scroll\.scrollLeft \+ scroll\.clientWidth < scroll\.scrollWidth - 1\);/);
  assert.match(PAGE, /api\.postMessage\(\{ type: 'copy', text: tableCopy\.parentElement\._md \|\| '', tag: 'table' \}\);/, 'Copy table copies what the reply wrote');
  assert.match(PAGE, /tableCopy\.setAttribute\('aria-label', 'Copied'\);\n\s+setTimeout\(\(\) => \{[^}]*\}, 2000\);/, 'Copied for two seconds');
  for (const sel of ['.md-table > .table-scroll {', '.md-table > .table-scroll.more-right {', '.md-table > .table-scroll.more-left {']) assert.ok(CSS.includes(sel), sel);
  assert.match(CSS, /\.md-table > \.table-scroll \{\n\s+overflow-x: auto;/);
});

test('the table as the reply wrote it is the lines markdown-it read it from', () => {
  let markdownit;
  try { markdownit = require('markdown-it'); } catch (_) { return; }
  const src = 'Here:\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\nAfter.';
  const lines = src.split('\n');
  const got = markdownit().parse(src, {}).filter((t) => t.type === 'table_open' && t.map).map((t) => lines.slice(t.map[0], t.map[1]).join('\n'));
  assert.deepEqual(got, ['| a | b |\n| - | - |\n| 1 | 2 |']);
  assert.match(PAGE, /written = md\.parse\(String\(src\), \{\}\)\.filter\(\(t\) => t\.type === 'table_open' && t\.map\)\.map\(\(t\) => lines\.slice\(t\.map\[0\], t\.map\[1\]\)\.join\('\\n'\)\);/);
});
