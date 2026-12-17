// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An MCP server's form on a Claude Code page (media/claude-extras.js fillMcp, media/claude-mcp-form-card.css), as the
 * Claude Code panel's new look draws it: the server's words in the read ink rather than a request note's grey, and Send
 * and Decline side by side at the left, 8px apart, at least 91px wide and 28px high, Send in the main button's colours
 * and Decline in the quiet button's words on a control's fill inside the quiet button's edge. Only a form's card is marked for it: a request to open a link keeps its card
 * as it is, and a Codex page's form is codex-timeline.css's. The window test is lib/claude-mcp-form-card.js.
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

test('the sheet loads after the sheets whose rules for a request card\'s note and answers it replaces', () => {
  assert.ok(at('claude-mcp-form-card.css') > at('chat.css'));
  assert.ok(at('claude-mcp-form-card.css') > at('claude-look.css'));
  assert.ok(at('claude-mcp-form-card.css') > at('claude-extras.css'));
});

test('the server\'s words are in the read ink, not the grey of a request card\'s note', () => {
  assert.ok(rule(`${CARD} .cl-dialog-body > .cl-mcp-message`).includes('color: var(--cc-ink-read);'));
  assert.doesNotMatch(CSS, /--cc-quiet/);
});

test('Send and Decline stand side by side at the left, 8px apart, each at least 91px wide and 28px high', () => {
  const row = rule(`${CARD} > .perm-actions`);
  for (const d of ['flex-direction: row;', 'flex-wrap: wrap;', 'gap: 8px;']) assert.ok(row.includes(d), d);
  assert.doesNotMatch(row, /justify-content/, 'at the left, as the panel\'s row');
  const b = rule(`${CARD} > .perm-actions > button`);
  for (const d of ['width: auto;', 'min-width: 91px;', 'height: 28px;', 'justify-content: center;', 'border-radius: 4px;', 'font-weight: 400;',
    'border: 1px solid var(--at-quiet-button-border);', 'color: var(--at-quiet-button-text);', 'background: var(--at-fill-control);']) {
    assert.ok(b.includes(d), d);
  }
  const p = rule(`${CARD} > .perm-actions > button.primary`);
  for (const d of ['color: var(--vscode-button-foreground);', 'background: var(--vscode-button-background);']) assert.ok(p.includes(d), d);
});

test('only a form\'s card is marked: a request to open a link returns before it, and a settled card loses the rules', () => {
  const start = EXTRAS.indexOf('function fillMcp(entry, item) {');
  assert.ok(start >= 0);
  const body = EXTRAS.slice(start, EXTRAS.indexOf('\n    }\n', start));
  /* Every MCP card is cl-mcp-card from its first line (b407); a form's alone is cl-mcp-form-card. */
  const mark = body.indexOf("entry.el.classList.add('cl-mcp-form-card');");
  assert.ok(mark > 0, 'the form\'s card is marked');
  const link = body.indexOf('if (item.link) {');
  assert.ok(link > 0 && link < mark && body.indexOf('return;\n      }', link) < mark, 'after a link\'s card has returned');
  assert.ok(mark < body.indexOf("const send = el('button', 'primary', 'Send');"), 'before its Send is made');
  for (const sel of CSS.match(/^body[^{]+(?= \{)/gm)) assert.ok(sel.startsWith(CARD), `${sel}: only an open form's card on a Claude Code page`);
});
