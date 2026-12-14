// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the share of the window that a Codex conversation's page writes beside its context ring, as Codex's own
 * page does, and for the handbook's line on the ring saying what a click on it does.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const DOCS = fs.readFileSync(path.join(ROOT, '..', 'docs', 'chat.md'), 'utf8');

test('a Codex page writes the share in use beside the ring; the other pages keep the ring alone', () => {
  assert.match(PAGE, /ringLabel\.textContent = pct == null \? '' : `\$\{pct\}%`;/);
  assert.match(CSS, /\.ring-label \{\n\s*display: none;\n\}/);
  assert.match(CSS, /body\[data-agent="Codex"\] \.ring-label:not\(:empty\) \{\n\s*display: inline;/);
});

test('the handbook says a click on a Codex conversation\'s ring compacts it, as the page does', () => {
  const row = DOCS.split('\n').find((l) => l.startsWith('| The context ring |'));
  assert.ok(row);
  assert.match(row, /click it to compact the conversation, as Codex's own meter does/);
  assert.doesNotMatch(row, /Compact now/);
  assert.match(PAGE, /A click on the ring does not compact by itself/, 'on the other pages');
  assert.match(PAGE, /if \(CH && CH\.ringClick\(e\)\) return;/, 'a Codex page hands its click to codex-chrome.js, which compacts');
});
