// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The × on an image's or a file's chip in the message box, on every agent's page, as Claude Code's panel's new look has
 * it: its tooltip is Remove attachment, its name for a screen reader adds the chip's name, and it shows whether or not
 * the pointer is on the chip.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const body = (() => {
  const at = PAGE.indexOf('function renderAttachments() {');
  assert.ok(at >= 0, 'renderAttachments is on the page');
  return PAGE.slice(at, PAGE.indexOf('\n  }\n', at));
})();

test("an image's and a file's × say Remove attachment, and name the chip for a screen reader", () => {
  assert.match(body, /const chip = el\('span', 'att-chip att-image'\);[\s\S]*?x\.title = 'Remove attachment';\n\s*x\.setAttribute\('aria-label', `Remove attachment \$\{imageLabel\(img\)\}`\);\n\s*x\.dataset\.remove = `img:\$\{img\.id\}`;/);
  assert.match(body, /const chip = el\('span', 'att-chip att-document'\);[\s\S]*?x\.title = 'Remove attachment';\n\s*x\.setAttribute\('aria-label', `Remove attachment \$\{doc\.name\}`\);\n\s*x\.dataset\.remove = `doc:\$\{doc\.id\}`;/);
  assert.doesNotMatch(PAGE, /Remove this image|Remove this file/);
});

test('the × shows with the pointer away from the chip, as in the new look of Claude Code\'s panel', () => {
  const rules = [...CSS.matchAll(/([^{}]*\.att-remove[^{}]*)\{([^}]*)\}/g)];
  assert.ok(rules.length > 0, 'the × has rules');
  for (const [, selector, decl] of rules) {
    if (/:hover|:focus/.test(selector)) continue;
    assert.doesNotMatch(decl, /opacity:\s*0|visibility:\s*hidden|display:\s*none/, `${selector.trim()} leaves the × showing`);
  }
});
