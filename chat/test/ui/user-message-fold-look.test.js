// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for your messages' first line and fold on a Claude Code or OpenCode page, as the Claude Code panel draws them
 * with Claude Code Plus: the time is a box of its type on the words' baseline, which makes the first line a little
 * taller than the others (chat.css, a box of no width in that type before the time and the words); a message folds
 * only when it is more than half a line taller than agentTower.chat.foldedMessageLines lines (chat.js folds), so one
 * of exactly that many lines is still shown whole; a folded one fades out over its last 1.2em, and Show more is under
 * its words at the right, at least 24px high, a pixel over them and 3px out at the right and the bottom, as the
 * panel's new look draws its fold. A Codex page keeps Codex Plus's fold.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const block = (head) => {
  const at = CSS.indexOf(`${head} {\n`);
  return at < 0 ? '' : CSS.slice(at, CSS.indexOf('\n}\n', at) + 3);
};
const LINE = 19.5;

test('a message folds when it is more than its slack taller than its lines', () => {
  /* A Codex page: a pixel, as before. */
  assert.equal(P.folds(8 * LINE, LINE, 8), false);
  assert.equal(P.folds(8 * LINE + 1, LINE, 8), false);
  assert.equal(P.folds(8 * LINE + 1.5, LINE, 8), true);
  /* A Claude Code or OpenCode page: eight lines with the first 2px taller stay whole, nine fold. */
  assert.equal(P.folds(8 * LINE + 2, LINE, 8, LINE / 2), false);
  assert.equal(P.folds(9 * LINE + 2, LINE, 8, LINE / 2), true);
  assert.equal(P.folds(3 * LINE + 2, LINE, 3, LINE / 2), false);
  assert.equal(P.folds(4 * LINE + 2, LINE, 3, LINE / 2), true);
});

test('the page folds with half a line of slack on a Claude Code or OpenCode page, a pixel on a Codex page', () => {
  assert.match(PAGE, /const long = P\.folds\(height, line, foldAt, AGENT === 'Codex' \? 1 : line \/ 2\);/);
});

test('the first line has a box of no width in the time\'s type before the time and the words, with the times shown', () => {
  const strut = block('body:not([data-agent="Codex"]):not([data-off~="timestamps"]) #log .msg.user :is(.meta, .bubble)::before');
  for (const decl of ['content: "\\200b";', 'display: inline-block;', 'width: 0;', 'font-family: var(--mono);', 'font-size: var(--at-stamp-size);',
    'line-height: 1.5;', 'vertical-align: baseline;']) {
    assert.ok(strut.includes(decl), decl);
  }
  /* The time's own type, which the box takes. */
  assert.match(CSS, /\.time, \.figures \{\n\s*font-family: var\(--mono\);\n\s*font-size: var\(--at-stamp-size\);/);
});

test('a folded message fades out over its last 1.2em and Show more is under its words, as the panel draws its fold', () => {
  const fade = block('body:not([data-agent="Codex"]) .msg.user .fold-clip.folded');
  assert.match(fade, /-webkit-mask-image: linear-gradient\(to bottom, #000 calc\(100% - 1\.2em\), transparent\);/);
  assert.match(fade, /\n\s*mask-image: linear-gradient\(to bottom, #000 calc\(100% - 1\.2em\), transparent\);/);
  const more = block('body:not([data-agent="Codex"]) .msg.user .fold-more');
  for (const decl of ['position: static;', 'box-sizing: border-box;', 'min-height: max(24px, calc(var(--vscode-chat-font-size, 13px) * 1.5 + 3px));',
    'margin: -1px -3px -3px auto;', 'padding: 0 4px 0 7px;']) {
    assert.ok(more.includes(decl), decl);
  }
  /* After the fold's own rules, which a Codex page keeps. */
  assert.ok(CSS.indexOf(more) > CSS.indexOf('.msg.user .fold-more {\n  position: absolute;'));
  assert.ok(CSS.indexOf(fade) > CSS.indexOf('.msg.user .fold-clip.folded {'));
});
