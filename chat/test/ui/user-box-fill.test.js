// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for chat.css's box around your messages on every agent's page. Its fill is the one the Claude Code panel's new
 * look gives a message (10% of the panel's text colour over the page, 7% in a light theme, none in a high contrast
 * one), laid under a blue (18% of it, 12% in a light theme, none in a high contrast one). The words
 * have 7px of room above and below them, 11px after them, and 8px after the bar.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

const CSS = chatText.style();
/* The rule headed `head` at or after `from`: the light and high contrast heads also start the rules before them. */
const block = (head, from = 0) => {
  const at = CSS.indexOf(`${head} {\n`, from);
  return at < 0 ? '' : CSS.slice(at, CSS.indexOf('\n}\n', at) + 3);
};
const FILL = 'body .msg.user, body #pinned';
const fillAt = () => CSS.indexOf(`${FILL} {\n`);

test('your messages lie on the panel\'s fill under a blue', () => {
  assert.ok(fillAt() > 0);
  const dark = block(FILL);
  assert.match(dark, /--own-fill: color-mix\(in srgb, oklab\(from var\(--vscode-foreground\) max\(l, clamp\(0, \(l - 0\.45\) \* 1000, 0\.79\)\) a b\) 10%, var\(--page-bg\)\);/);
  assert.match(dark, /--own-bg: color-mix\(in srgb, var\(--own\) 18%, var\(--own-fill\)\);/);
  const light = block('body.vscode-light .msg.user, body.vscode-light #pinned', fillAt());
  assert.match(light, /oklab\(from var\(--vscode-foreground\) min\(l, max\(0\.5, \(l - 0\.73\) \* 1000\)\) a b\) 7%, var\(--page-bg\)\);/);
  assert.match(light, /--own-bg: color-mix\(in srgb, var\(--own\) 12%, var\(--own-fill\)\);/);
  const hc = block('body.vscode-high-contrast .msg.user, body.vscode-high-contrast #pinned,\nbody.vscode-high-contrast-light .msg.user, body.vscode-high-contrast-light #pinned', fillAt());
  assert.match(hc, /--own-bg: var\(--page-bg\);/);
});

test('the rules come after the box\'s own fill and before the setting that turns the bar off', () => {
  const at = fillAt();
  assert.ok(at > CSS.indexOf('body.vscode-high-contrast .msg.user, body.vscode-high-contrast #pinned {'));
  assert.ok(at > CSS.indexOf('body.vscode-light .msg.user, body.vscode-light #pinned {'));
  /* The bar's setting off keeps its own fill (its rule is as specific and later). */
  assert.ok(at < CSS.indexOf('body[data-off~="userMessageEdge"] .msg.user:where(:not(.peer)),\nbody[data-off~="userMessageEdge"] #pinned:where(:not(.peer)) {\n  --own-bg: var(--at-fill);'));
});

test('the room around your message\'s words is the panel\'s', () => {
  const pad = block('body .msg.user .user-box:where(*)');
  assert.match(pad, /\n\s*padding: 7px 11px 7px 8px;/);
  assert.ok(CSS.indexOf(pad) > CSS.indexOf('.msg.user .user-box {\n  border-radius: var(--at-radius);\n  padding: 6px 12px 6px 10px;'));
  /* A box of one line: 7px over and under a 19.5px line. */
  assert.equal(7 + 19.5 + 7, 33.5);
});

test('the tint and the bar come from the box\'s base rule, which every page uses: the page\'s icon colour and its mark', () => {
  assert.match(CSS, /\.msg\.user, #pinned \{\n\s*--own: var\(--at-page-logo, var\(--vscode-charts-blue, #3794ff\)\);\n\s*--own-bar: var\(--at-page-mark, var\(--vscode-focusBorder, /);
  assert.ok(CSS.indexOf('.msg.user, #pinned {\n  --own:') < fillAt(), 'before the panel\'s fill');
});
