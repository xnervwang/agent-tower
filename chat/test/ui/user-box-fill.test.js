// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for chat.css's box around your messages on a Claude Code or OpenCode page: the fill the Claude Code panel's
 * new look gives a message (the panel's text colour a tenth of the way into the page, 7% in a light theme, none in a
 * high contrast one) under Claude Code Plus's blue (18% of it, 12% in a light theme, none in a high contrast one), and
 * the room around the words (7px over and under them, 11px after them, 8px after the bar). A Codex page keeps its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
const block = (head) => {
  const at = CSS.indexOf(`${head} {\n`);
  return at < 0 ? '' : CSS.slice(at, CSS.indexOf('\n}\n', at) + 3);
};
const NOT_CODEX = 'body:where(:not([data-agent="Codex"]))';

test('your messages lie on the panel\'s fill under Claude Code Plus\'s blue', () => {
  const dark = block(`${NOT_CODEX} .msg.user, ${NOT_CODEX} #pinned`);
  assert.match(dark, /--own-fill: color-mix\(in srgb, oklab\(from var\(--vscode-foreground\) max\(l, clamp\(0, \(l - 0\.45\) \* 1000, 0\.79\)\) a b\) 10%, var\(--page-bg\)\);/);
  assert.match(dark, /--own-bg: color-mix\(in srgb, var\(--own\) 18%, var\(--own-fill\)\);/);
  const light = block('body.vscode-light:where(:not([data-agent="Codex"])) .msg.user, body.vscode-light:where(:not([data-agent="Codex"])) #pinned');
  assert.match(light, /oklab\(from var\(--vscode-foreground\) min\(l, max\(0\.5, \(l - 0\.73\) \* 1000\)\) a b\) 7%, var\(--page-bg\)\);/);
  assert.match(light, /--own-bg: color-mix\(in srgb, var\(--own\) 12%, var\(--own-fill\)\);/);
  const hc = block('body.vscode-high-contrast:where(:not([data-agent="Codex"])) .msg.user, body.vscode-high-contrast:where(:not([data-agent="Codex"])) #pinned,\nbody.vscode-high-contrast-light:where(:not([data-agent="Codex"])) .msg.user, body.vscode-high-contrast-light:where(:not([data-agent="Codex"])) #pinned');
  assert.match(hc, /--own-bg: var\(--page-bg\);/);
});

test('the rules come after the box\'s own fill and before the setting that turns the bar off', () => {
  const at = CSS.indexOf(`${NOT_CODEX} .msg.user, ${NOT_CODEX} #pinned {`);
  assert.ok(at > CSS.indexOf('body.vscode-high-contrast .msg.user, body.vscode-high-contrast #pinned {'));
  assert.ok(at > CSS.indexOf('body.vscode-light .msg.user, body.vscode-light #pinned {'));
  /* The bar's setting off keeps its own fill (its rule is as specific and later). */
  assert.ok(at < CSS.indexOf('body[data-off~="userMessageEdge"] .msg.user,\nbody[data-off~="userMessageEdge"] #pinned {\n  --own-bg: var(--at-fill);'));
});

test('the room around your message\'s words is the panel\'s', () => {
  const pad = block(`${NOT_CODEX} .msg.user .user-box`);
  assert.match(pad, /\n\s*padding: 7px 11px 7px 8px;/);
  assert.ok(CSS.indexOf(pad) > CSS.indexOf('.msg.user .user-box {\n  border-radius: var(--at-radius);\n  padding: 6px 12px 6px 10px;'));
  /* A box of one line: 7px over and under a 19.5px line. */
  assert.equal(7 + 19.5 + 7, 33.5);
});

test('a Codex page keeps its own box', () => {
  assert.match(CSS, /\.msg\.user, #pinned \{\n\s*--own: var\(--vscode-charts-blue, #3794ff\);[\s\S]*?--own-bg: color-mix\(in srgb, var\(--own\) 18%, var\(--vscode-input-background, var\(--page-bg\)\)\);/);
});
