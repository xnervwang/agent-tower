// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the arrow after a thinking row's words on a Claude Code or OpenCode page, drawn as the Claude Code panel's
 * new look draws it: a caret that turns down as the row opens, the words and the caret in the text's colour under the
 * pointer. A Codex page keeps its own arrow.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

/* The body of the CSS rule whose selector is exactly `selector`. */
function rule(selector) {
  const at = CSS.indexOf(`\n${selector} {\n`);
  assert.ok(at >= 0, `a rule for ${selector}`);
  const start = CSS.indexOf('{', at) + 1;
  return CSS.slice(start, CSS.indexOf('}', start));
}

test("the caret is the panel's: a right-pointing chevron in a 16-unit box, drawn with the text's colour", () => {
  const fn = PAGE.slice(PAGE.indexOf("function thoughtCaret(cls = 'thought-caret')"), PAGE.indexOf("function thoughtCaret(cls = 'thought-caret')") + 800);
  assert.ok(fn.startsWith("function thoughtCaret(cls = 'thought-caret')"), 'the page draws it');
  assert.match(fn, /svg\.setAttribute\('class', cls\);/, 'of class thought-caret unless another is asked for');
  assert.match(fn, /svg\.setAttribute\('viewBox', '0 0 16 16'\);/);
  assert.match(fn, /svg\.setAttribute\('aria-hidden', 'true'\);/);
  assert.match(fn, /line\.setAttribute\('d', 'M6 4l4 4-4 4'\);/, "the panel's caret's shape, through (6,4), (10,8) and (6,12)");
  assert.doesNotMatch(fn, /'M[-\d. ]+L[-\d. ]/, 'written in relative lines, as the page draws its other chevrons');
  const body = rule('details.reasoning > summary > .thought-caret');
  assert.match(body, /fill: none;/);
  assert.match(body, /stroke: currentColor;/);
  assert.match(body, /stroke-width: 1\.67;/, 'the line of a small icon of the new look');
  assert.match(body, /stroke-linecap: round;/);
  assert.match(body, /width: clamp\(10px, round\(down, var\(--vscode-chat-font-size, 13px\) - 1px, 2px\), 24px\);/, 'a small icon of the new look');
  assert.match(body, /margin-left: 5px;/, '4px after the words, and its own 1px');
});

test('only a Claude Code or OpenCode page draws it after the words; a Codex page keeps its own arrow', () => {
  assert.match(PAGE, /summary\.append\(entry\.time, entry\.label\);\n\s*if \(AGENT !== 'Codex'\) summary\.append\(thoughtCaret\(\)\);/);
  assert.match(rule('details.reasoning > summary:has(> .thought-caret) .label::after'), /content: none;/, 'not two arrows');
  assert.match(rule('details.reasoning > summary .label::after'), /content: ' \\eab6';/, "the Codex page's arrow is still drawn");
});

test('it turns down as the row opens, quickly and with the ease of the new look, at once where motion is reduced', () => {
  assert.match(rule('details.reasoning[open] > summary > .thought-caret'), /transform: rotate\(90deg\);/);
  assert.match(CSS, /@media \(prefers-reduced-motion: no-preference\) \{\n\s*body:not\(\.vscode-reduce-motion\) details\.reasoning > summary > \.thought-caret \{\n\s*transition: transform 0\.12s cubic-bezier\(0\.165, 0\.84, 0\.44, 1\);/);
});

test('under the pointer the words and the caret take the text colour, the time and the model in front staying grey', () => {
  assert.match(rule('details.reasoning > summary:has(> .thought-caret):hover > :is(.label, .thought-caret)'), /color: var\(--vscode-foreground\);/);
  assert.doesNotMatch(CSS, /details\.reasoning > summary:hover \{/, 'not the whole line');
});
