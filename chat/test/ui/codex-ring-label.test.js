// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the context ring of a Codex conversation's page, drawn alone as on the Claude Code panel, and for the
 * handbook's line on the ring saying what a click on it does.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const DOCS = fs.readFileSync(path.join(ROOT, '..', 'docs', 'chat.md'), 'utf8');

test('every agent\'s page draws the ring alone, with no share written beside it, as on the Claude Code panel', () => {
  assert.ok(!PAGE.includes('ringLabel'), 'no words made for it');
  assert.ok(!CSS.includes('ring-label'));
  assert.ok(!CSS.includes('body[data-agent="Codex"] .ring {'), 'nor a ring of its own on a Codex page');
});

test('the handbook says a click on a Codex conversation\'s ring compacts it, as the page does', () => {
  const row = DOCS.split('\n').find((l) => l.startsWith('| The context ring |'));
  assert.ok(row);
  assert.match(row, /click it to compact the conversation, as Codex's own meter does/);
  assert.doesNotMatch(row, /Compact now/);
  assert.match(PAGE, /A click on the ring does not compact by itself/, 'on the other pages');
  assert.match(PAGE, /if \(CH && CH\.ringClick\(e\)\) return;/, 'a Codex page hands its click to codex-chrome.js, which compacts');
});
