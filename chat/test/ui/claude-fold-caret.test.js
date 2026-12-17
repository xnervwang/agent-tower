// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The caret after the words of the buttons under a call row's lines and in place of removed lines ("N more lines",
 * Show more, Show less, "N more removed lines"), on a Claude Code or OpenCode page, as the Claude Code panel's new look
 * draws it (media/claude-diff-fold.js, media/claude-diff-fold.css): the new look's small caret drawn in lines, the
 * one after a row's count (claude-ended-fold.js), 12px at the chat's 13px, 1.67 units wide with round ends in the
 * button's colour, pointing down, up on Show less; the icon font's chevron no more. A Codex page keeps its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const EF = require('../../media/claude-ended-fold.js');
const { rulesOf, of, specificity, compare } = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const SRC = read('claude-diff-fold.js');
const SHEET = rulesOf(read('claude-diff-fold.css'));
const ENDED = rulesOf(read('claude-ended-fold.css'));

const PG = 'body:not([data-agent="Codex"])';
const CARET = `${PG} .tool-diff.cc-row .diff-fold-more > .diff-fold-caret`;
const LESS = `${PG} .tool-diff.cc-row .diff-fold-more.less > .diff-fold-caret`;

test('a button\'s caret is an svg of the line the caret after a row\'s count is drawn with, hidden from a screen reader', () => {
  assert.ok(SRC.includes(`const CARET_LINE = '${EF.CARET_LINE}';`), 'the same line as claude-ended-fold.js');
  assert.ok(SRC.includes("const CARET = 'diff-fold-caret';"));
  assert.ok(SRC.includes("svg.setAttribute('viewBox', '0 0 16 16');"));
  assert.ok(SRC.includes("svg.setAttribute('aria-hidden', 'true');"));
  assert.ok(SRC.includes('b.append(doc.createTextNode(words), caret());'), 'after the button\'s words');
  assert.ok(!/codicon/.test(SRC), 'no icon font\'s chevron');
});

test('it is drawn as the caret after a count: its size, its line, its ink; turned down, and up on Show less', () => {
  const c = of(SHEET, CARET);
  const after = of(ENDED, `${PG} .tool-head > .tool-state.ended-fold`);
  assert.equal(c['--cc-fold-caret'], after['--cc-fold-icon'], "the new look's small icon size");
  assert.deepEqual([c.width, c.height], ['var(--cc-fold-caret)', 'var(--cc-fold-caret)']);
  const line = of(ENDED, `${PG} .tool-head > .tool-state.ended-fold > .ended-caret`);
  for (const k of ['fill', 'stroke-width', 'stroke-linecap', 'stroke-linejoin']) assert.equal(c[k], line[k], k);
  assert.equal(c.stroke, 'currentColor', "in the button's colour, the quiet ink, the text's pointed at");
  assert.equal(c.margin, '0 -2px 0 3px', '3px after the words, 2px into the button\'s padding');
  assert.equal(c['vertical-align'], 'round(.3em - var(--cc-fold-caret) / 2, 1px)');
  assert.equal(c.rotate, '90deg');
  assert.equal(of(SHEET, LESS).rotate, '-90deg');
  assert.ok(compare(specificity(LESS), specificity(CARET)) > 0, 'Show less over the rest');
});

test('the rules are for a Claude Code or OpenCode page only', () => {
  for (const r of SHEET) assert.ok(r.selector.startsWith(PG) || /^body[.:]/.test(r.selector), r.selector);
  assert.ok(!SHEET.some((r) => /\.codicon/.test(r.selector)), 'no rule left for the icon font');
});
