// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A high contrast theme's ring round a focused message box (chat.css): the Claude Code panel rings its box 2px in the
 * focus colour 1px inside its edge. The auto mode line is docked over the box, outside it (claude-mode-line-dock.css),
 * so the box keeps that ring with the line shown too; the line's top and sides are the contrast border, with no edge
 * under it (claude-permission-mode.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const css = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'media', name), 'utf8');
const MODE = css.rulesOf(read('claude-permission-mode.css'));
const CHAT = css.rulesOf(read('chat.css'));

const HC = 'body.vscode-high-contrast';
const BOX_RING = `${HC} #composer:focus-within`;

test("chat.css rings a focused box 2px in the mode's colour, 1px inside its edge, in a high contrast theme", () => {
  const r = css.of(CHAT, BOX_RING);
  assert.equal(r.outline, '2px solid var(--box-mode)');
  assert.equal(r['outline-offset'], '-1px');
});

test("the line's top and sides stay the contrast border, with no edge under it", () => {
  const r = css.of(MODE, `${HC} .cl-mode-line`);
  assert.equal(r.margin, '-1px -1px 1px', 'reaching 1px out at the top and sides');
  assert.match(r.border, /^1px solid /);
  assert.equal(r['border-bottom'], 'none');
});
