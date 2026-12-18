// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * For MCP server forms, the Claude Code page follows the current Claude Code panel design (media/claude-extras.js
 * fillMcp, media/claude-mcp-form-card.css). Server text uses --cc-ink-read instead of the grey used for request notes.
 * Send and Decline sit side by side on the left, 8px apart. Each button is at least 91px wide and 28px high. Send uses
 * the main button colours. Decline uses the quiet button's text and border colours with the control background colour.
 * The Claude Code page marks only form cards for this styling, so link request cards keep their own styling;
 * codex-timeline.css styles forms on Codex pages. The window test is lib/claude-mcp-form-card.js.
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

test('the sheet loads after the sheets whose request card note and answer rules it replaces', () => {
  assert.ok(at('claude-mcp-form-card.css') > at('chat.css'));
  assert.ok(at('claude-mcp-form-card.css') > at('claude-look.css'));
  assert.ok(at('claude-mcp-form-card.css') > at('claude-extras.css'));
});

test('the server\'s message is in the read text colour, not the grey of a request card\'s note', () => {
  assert.ok(rule(`${CARD} .cl-dialog-body > .cl-mcp-message`).includes('color: var(--cc-ink-read);'));
  assert.doesNotMatch(CSS, /--cc-quiet/);
});

test('Send and Decline sit side by side on the left, 8px apart, each at least 91px wide and 28px high', () => {
  const row = rule(`${CARD} > .perm-actions`);
  for (const d of ['flex-direction: row;', 'flex-wrap: wrap;', 'gap: 8px;']) assert.ok(row.includes(d), d);
  assert.doesNotMatch(row, /justify-content/, 'at the left, as the panel\'s row');
  const b = rule(`${CARD} > .perm-actions > button`);
  for (const d of ['width: auto;', 'min-width: 91px;', 'height: 28px;', 'justify-content: center;', 'border-radius: 4px;', 'font-weight: 400;',
    'border: 1px solid var(--at-quiet-button-border);', 'color: var(--at-quiet-button-text);', 'background: var(--at-fill-control);']) {
    assert.ok(b.includes(d), d);
  }
  const p = rule(`${CARD} > .perm-actions > button.primary`);
  /* The main button's colours (chat.css), the page's deeper orange with white words on a Claude Code page. */
  for (const d of ['color: var(--at-main-button-text);', 'background: var(--at-main-button-fill);']) assert.ok(p.includes(d), d);
});

test('only a form\'s card gets the class: fillMcp returns earlier for a request to open a link, and a settled card loses the rules', () => {
  const start = EXTRAS.indexOf('function fillMcp(entry, item) {');
  assert.ok(start >= 0);
  const body = EXTRAS.slice(start, EXTRAS.indexOf('\n    }\n', start));
  /* fillMcp's first line gives every MCP card cl-mcp-card; only a form's card also gets cl-mcp-form-card. */
  const mark = body.indexOf("entry.el.classList.add('cl-mcp-form-card');");
  assert.ok(mark > 0, 'the form\'s card is marked');
  const link = body.indexOf('if (item.link) {');
  assert.ok(link > 0 && link < mark && body.indexOf('return;\n      }', link) < mark, 'after the return for a link request');
  assert.ok(mark < body.indexOf("const send = el('button', 'primary', 'Send');"), 'before its Send button is created');
  for (const sel of CSS.match(/^body[^{]+(?= \{)/gm)) assert.ok(sel.startsWith(CARD), `${sel}: only an open form's card on a Claude Code page`);
});
