// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Like the pills above the Claude Code panel's message box (media/chat.css #attachments), the cards above the message
 * box on Claude Code and OpenCode pages form a single, horizontally scrollable row; each card can shrink below its text
 * width, and only its name is truncated. Codex pages use the card layout in media/codex-messages.css.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
const rule = (sel) => { const i = CSS.indexOf(`\n${sel} {`); assert.ok(i >= 0, `no rule ${sel}`); return CSS.slice(i, CSS.indexOf('}', i)); };

test('on a Claude Code or OpenCode page the row of cards scrolls sideways instead of wrapping', () => {
  const row = rule('body:not([data-agent="Codex"]) #attachments');
  assert.match(row, /flex-wrap: nowrap;/);
  assert.match(row, /overflow-x: auto;/);
  assert.match(row, /scrollbar-width: thin;/);
});

test('a card can shrink below its text width while its icon and × keep their size', () => {
  const card = rule('body:not([data-agent="Codex"]) #attachments > .att-chip');
  assert.match(card, /min-width: 0;/);
  assert.match(card, /overflow: hidden;/);
  assert.match(rule('body:not([data-agent="Codex"]) #attachments > .att-chip > :not(.att-name)'), /flex-shrink: 0;/);
  /* The name ends in an ellipsis when cut. overflow: hidden is also what lets it shrink below its text's width. */
  assert.match(rule('.att-name'), /text-overflow: ellipsis;/);
  assert.match(rule('.att-name'), /overflow: hidden;/);
});

test('these rules come after the row\'s base rule, which wraps the row on every page', () => {
  assert.ok(CSS.indexOf('\nbody:not([data-agent="Codex"]) #attachments {') > CSS.indexOf('\n#attachments {\n  display: flex;\n  flex-wrap: wrap;'));
});
