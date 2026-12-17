// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code page follows the panel's design for question cards and declined rows (media/claude-look.css,
 * media/claude-row-look.css). The question and each answer description wrap to avoid leaving a single word on the last
 * line. In a high contrast theme, the answers sit 1px farther below the question. When there are multiple headers, the
 * header for the displayed question has a 2px underline with a 1px line inside it. In a declined row, the pill's font
 * size is 12/13 of the chat's font size. The name and questions use medium weight. The arrow points right while the box
 * is open. The box contains only the questions, with 8px of vertical padding, 10px of horizontal padding and 8px
 * between questions. No rule reaches a Codex page. No rule reaches a Codex page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
const ROW = fs.readFileSync(path.join(ROOT, 'media', 'claude-row-look.css'), 'utf8');

/* The declarations of `selector`'s rule in `sheet`, or '' if the sheet has no such rule. */
function rule(sheet, selector) {
  const at = sheet.indexOf(`${selector} {`);
  if (at < 0) return '';
  return sheet.slice(at + selector.length + 2, sheet.indexOf('}', at));
}

const OPEN = 'body:not([data-agent="Codex"]) .question.cc-ask.cc-tabs:not(.settled) .q-field';

test('the question and the answers\' descriptions use text-wrap: pretty, as in the panel\'s new look', () => {
  const body = rule(LOOK, `${OPEN} legend,\n${OPEN} .q-option .q-hint`);
  assert.match(body, /text-wrap: pretty;/);
  assert.doesNotMatch(body, /balance/);
});

test('in a high contrast theme the answers stand 8px under the question, 1px more than in other themes', () => {
  assert.match(rule(LOOK, `${OPEN} legend`), /margin-bottom: 7px;/);
  assert.match(rule(LOOK, `body.vscode-high-contrast:not([data-agent="Codex"]) .question.cc-ask.cc-tabs:not(.settled) .q-field legend`), /margin-bottom: 8px;/);
});

test('in a high contrast theme the header shown keeps the 2px underline every header has, with a 1px line inside it', () => {
  const body = rule(LOOK, 'body.vscode-high-contrast:not([data-agent="Codex"]) .question.cc-ask.cc-tabs .q-tabs:has(.q-tab + .q-tab) .q-tab.active');
  assert.match(body, /box-shadow: inset 0 -1px currentColor;/);
  assert.doesNotMatch(body, /border-bottom:|border-bottom-width/);
  const CHAT = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
  assert.match(CHAT, /\.question\.cc-ask\.cc-tabs \.q-tab \{\n  min-width: 0;\n  padding: 7px 2px 5px;\n  border: none;\n  border-bottom: 2px solid transparent;/);
});

test('a declined row\'s pill text is 12/13 of the chat text size, with .5em (6px at a 13px chat font) of padding on each side', () => {
  assert.match(rule(ROW, 'body:not([data-agent="Codex"]) .question.settled.q-declined .q-state'), /font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* 12 \/ 13\);/);
  assert.match(rule(ROW, 'body:not([data-agent="Codex"]) .question.settled.q-declined .q-state > span:first-child'), /padding-inline: \.5em;/);
});

test('its name and its questions are in a medium weight', () => {
  assert.match(rule(ROW, 'body:not([data-agent="Codex"]) .question.settled.q-declined > .perm-title .perm-label'), /font-weight: 500;/);
  assert.match(rule(ROW, 'body:not([data-agent="Codex"]) .question.settled.q-declined .q-box legend'), /font-weight: 500;/);
});

test('its arrow points right while its box is shown, and down once the box is closed', () => {
  assert.match(rule(ROW, 'body:not([data-agent="Codex"]) .question.settled.q-declined:not(.q-shut) .q-state .chev::before'), /content: '\\eab6';/);
  assert.match(rule(ROW, 'body:not([data-agent="Codex"]) .question.settled.q-declined.q-shut .q-state .chev::before'), /content: '\\eab4';/);
});

test('opened, its box stays and shows every answer of each question, Other only where it was written in', () => {
  assert.match(rule(ROW, 'body:not([data-agent="Codex"]) .question.settled.q-declined.q-shut > .q-box'), /display: block;/);
  assert.match(rule(ROW, 'body:not([data-agent="Codex"]) .question.settled.q-declined.q-shut .q-box .q-option:not(.q-other-row):has(input:not(.q-other))'), /display: grid;/);
});

test('its box holds the questions with nothing over the first or under the last but its padding', () => {
  assert.match(rule(ROW, 'body:not([data-agent="Codex"]) .question.settled.q-declined .q-box > .q-form'), /margin: 0;/);
  assert.match(rule(ROW, 'body:not([data-agent="Codex"]) .question.settled.q-declined .q-box .q-field:last-of-type'), /margin-bottom: 0;/);
  const CHAT = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
  assert.match(CHAT, /\n\.q-field \{\n  margin: 0 0 8px;/, 'two questions stay 8px apart');
});

test('none of these rules reaches a Codex page', () => {
  for (const sheet of [LOOK, ROW]) {
    for (const line of sheet.split('\n').filter((l) => /q-declined|text-wrap: pretty/.test(l) && /\{\s*$|,\s*$/.test(l))) {
      assert.ok(/^body(\.vscode-high-contrast)?:not\(\[data-agent="Codex"\]\)/.test(line), line);
    }
  }
});
