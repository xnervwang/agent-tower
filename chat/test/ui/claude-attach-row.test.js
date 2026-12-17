// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The cards over the message box of a Claude Code or OpenCode page stay on one row, as the Claude Code panel's row of
 * pills over its box (media/chat.css #attachments): the row does not wrap and scrolls sideways, a card may be
 * narrowed below its words, and only its name gives way. A Codex page keeps its own (media/codex-messages.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
const rule = (sel) => { const i = CSS.indexOf(`\n${sel} {`); assert.ok(i >= 0, `no rule ${sel}`); return CSS.slice(i, CSS.indexOf('}', i)); };

test('the row of cards does not wrap on a Claude Code or OpenCode page and scrolls sideways', () => {
  const row = rule('body:not([data-agent="Codex"]) #attachments');
  assert.match(row, /flex-wrap: nowrap;/);
  assert.match(row, /overflow-x: auto;/);
  assert.match(row, /scrollbar-width: thin;/);
});

test('a card can be narrowed below its words, its icon and its × keeping their size', () => {
  const card = rule('body:not([data-agent="Codex"]) #attachments > .att-chip');
  assert.match(card, /min-width: 0;/);
  assert.match(card, /overflow: hidden;/);
  assert.match(rule('body:not([data-agent="Codex"]) #attachments > .att-chip > :not(.att-name)'), /flex-shrink: 0;/);
  /* Its name is cut short with an ellipsis; hiding what overflows also lets it shrink below its words in the card. */
  assert.match(rule('.att-name'), /text-overflow: ellipsis;/);
  assert.match(rule('.att-name'), /overflow: hidden;/);
});

test('the rules come after the row\'s own, which wraps on every page', () => {
  assert.ok(CSS.indexOf('\nbody:not([data-agent="Codex"]) #attachments {') > CSS.indexOf('\n#attachments {\n  display: flex;\n  flex-wrap: wrap;'));
});
