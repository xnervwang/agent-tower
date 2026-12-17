// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for chat.css's room between the lines of the row of buttons under a narrow message box, on a Claude Code or
 * OpenCode page: no room between the lines at the chat's usual type size and a 4px break before the buttons' line, as
 * the Claude Code panel's new look draws its footer at fit stage 2 (row-gap two thirds of what the pills' height,
 * 1.5 times the chat's type between 20px and 26px, has over 20px; a 4px line before the buttons' line, less that room
 * under it). A Codex page keeps its own row.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
const HEAD = '@container composer (max-width: 400px) or style(--fit-lines: 1) {';
const NARROW = (() => {
  const at = CSS.indexOf(HEAD);
  return at < 0 ? '' : CSS.slice(at, CSS.indexOf('\n}\n', at) + 2);
})();
const rule = (selector) => {
  const at = NARROW.indexOf(`  ${selector} {\n`);
  return at < 0 ? '' : NARROW.slice(at, NARROW.indexOf('\n  }\n', at) + 4);
};

/* The row's height with `lines` lines of 26px buttons, its 1px and 5px padding, `gap` between its lines and a break
   `brk` tall pulled up by `pull`. */
const height = (lines, gap, brk, pull) => 1 + 26 * lines + gap * lines + brk - pull + 5;
/* The panel's room between the lines for a chat type size. */
const panelGap = (font) => ((Math.min(26, Math.max(20, font * 1.5)) - 20) * 2) / 3;

test('a narrow box on a Claude Code or OpenCode page has the panel\'s room between its lines', () => {
  const tools = rule('body[data-agent]:not([data-agent="Codex"]) #tools');
  assert.match(tools, /--tools-row-gap: calc\(\(clamp\(20px, var\(--vscode-chat-font-size, 13px\) \* 1\.5, 26px\) - 20px\) \* 2 \/ 3\);/);
  assert.match(tools, /\n\s*row-gap: var\(--tools-row-gap\);/);
});

test('the break before the buttons\' line is 4px, less the room under it', () => {
  const brk = rule('body[data-agent]:not([data-agent="Codex"]) #tools::before');
  assert.match(brk, /\n\s*height: 4px;/);
  assert.match(brk, /\n\s*margin-bottom: calc\(-1 \* var\(--tools-row-gap\)\);/);
  /* After the row's own break rule, so that it takes the place of its height. */
  assert.ok(NARROW.indexOf(brk) > NARROW.indexOf(rule('body[data-agent] #tools::before')));
});

test('three lines at the usual type size are 88px tall, as the panel\'s footer at a 262px page', () => {
  const gap = panelGap(13);
  assert.equal(gap, 0);
  /* Three lines of buttons and the break make four lines, three gaps between them, one taken back by the break. */
  assert.equal(1 + 26 * 3 + gap * 3 + 4 - gap + 5, 88);
  assert.equal(height(2, gap, 4, gap) - 26 - gap, 36);
  /* A larger chat type gives the lines room, as the panel's pills grow. */
  assert.equal(Math.round(panelGap(16) * 100) / 100, 2.67);
  assert.equal(panelGap(20), 4);
});

test('a Codex page keeps its own row between lines', () => {
  assert.doesNotMatch(NARROW, /body\[data-agent="Codex"\] #tools[^{]*\{[^}]*row-gap/);
  assert.match(rule('body[data-agent] #tools::before'), /\n\s*height: 0;/);
});
