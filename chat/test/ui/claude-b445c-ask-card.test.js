// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code question's card and its declined row, as the Claude Code panel's new look sets them
 * (media/claude-look.css, media/claude-row-look.css): the question and the answers' descriptions wrapped so that no last
 * line is one word alone; in a high contrast theme the answers 1px further under the question, and the header shown
 * among several underlined 2px with a 1px line inside that; a declined row's pill at 12/13 of the chat's text, its name
 * and its questions in a medium weight, its arrow pointing right while its box shows, and nothing in its box but its
 * 8px by 10px round the questions and 8px between two. No rule reaches a Codex page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
const ROW = fs.readFileSync(path.join(ROOT, 'media', 'claude-row-look.css'), 'utf8');

/* The declarations of the rule whose selector list is `selector` in `sheet`, '' when there is none. */
function rule(sheet, selector) {
  const at = sheet.indexOf(`${selector} {`);
  if (at < 0) return '';
  return sheet.slice(at + selector.length + 2, sheet.indexOf('}', at));
}

const OPEN = 'body:not([data-agent="Codex"]) .question.cc-ask.cc-tabs:not(.settled) .q-field';

test('the question and the answers\' descriptions are wrapped pretty, as the panel\'s new look wraps them', () => {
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

test('a declined row\'s pill is at 12/13 of the chat\'s text, 6px of it either side at 13px', () => {
  assert.match(rule(ROW, 'body:not([data-agent="Codex"]) .question.settled.q-declined .q-state'), /font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* 12 \/ 13\);/);
  assert.match(rule(ROW, 'body:not([data-agent="Codex"]) .question.settled.q-declined .q-state > span:first-child'), /padding-inline: \.5em;/);
});

test('its name and its questions are in a medium weight', () => {
  assert.match(rule(ROW, 'body:not([data-agent="Codex"]) .question.settled.q-declined > .perm-title .perm-label'), /font-weight: 500;/);
  assert.match(rule(ROW, 'body:not([data-agent="Codex"]) .question.settled.q-declined .q-box legend'), /font-weight: 500;/);
});

test('its arrow points right while its box shows, down once the box is put away', () => {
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
