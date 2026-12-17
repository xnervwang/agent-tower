// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code page follows the official Claude Code panel's design for MCP server form labels (mcpFieldOf in
 * media/claude-extras.js, media/claude-mcp-form-card.css). The labels use the primary ink at weight 500, with a font
 * size 1px smaller than the chat text. This overrides the small, grey, bold labels from claude-extras.css. Optional
 * field labels end with "(optional)" in the quiet ink at regular weight. The window test is
 * lib/claude-mcp-form-card.js.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-mcp-form-card.css'), 'utf8');
const EXTRAS = fs.readFileSync(path.join(ROOT, 'media', 'claude-extras.js'), 'utf8');
const CARD = 'body:not([data-agent="Codex"]) .permission.cl-mcp-form-card:not(.settled)';
function rule(sel) {
  const i = CSS.indexOf(`\n${sel} {\n`);
  assert.ok(i >= 0, sel);
  return CSS.slice(i, CSS.indexOf('\n}', i));
}

test('a field\'s name is in the primary text colour at weight 500, 1px smaller than the chat text', () => {
  const r = rule(`${CARD} .cl-mcp-label`);
  for (const d of ['font-size: calc(var(--vscode-chat-font-size, 13px) - 1px);', 'font-weight: 500;', 'color: var(--cc-primary);']) assert.ok(r.includes(d), d);
  assert.doesNotMatch(r, /--muted|--small/);
});

test('"(optional)" after a field\'s name is in the quiet text colour at regular weight', () => {
  const r = rule(`${CARD} .cl-mcp-label > span`);
  for (const d of ['font-weight: 400;', 'color: var(--at-ink-quiet);']) assert.ok(r.includes(d), d);
  assert.ok(EXTRAS.includes("const name = el('span', 'cl-mcp-label', f.label);"), 'a field\'s name is a span of class cl-mcp-label');
  assert.ok(EXTRAS.includes("if (!f.required) name.append(el('span', '', ' (optional)'));"), '"(optional)" is a span inside it');
});

test('the sheet loads after claude-extras.css, whose rules for the field name it replaces', () => {
  assert.ok(at('claude-mcp-form-card.css') > at('claude-extras.css'));
});
