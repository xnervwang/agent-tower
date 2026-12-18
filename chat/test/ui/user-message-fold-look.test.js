// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for your messages' first line and fold, as the Claude Code panel draws them with Claude Code Plus. On every
 * agent's page the time is a box in its own type on the words' baseline, which makes the first line a little taller
 * than the others (chat.css puts a zero-width box in that type before the time and the words). A message folds only
 * when it is more than half a line taller than agentTower.chat.foldedMessageLines lines (chat.js folds, eight by
 * default), so one of exactly that many lines is still shown whole. A folded message fades out over its last 1.2em,
 * and Show more sits at the bottom right under its words: at least 24px high, overlapping them by 1px, and 3px out past
 * the right and bottom edges, as the panel's new look draws its fold. A message's runs of blank lines go in spans of
 * their own (chat.js blankRuns, blankLinesApart); a folded message hides them but still counts them in its lines, and
 * a folded message whose words all show without them does not fade out (chat.js applyFold, chat.css).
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
  /* Without a slack given: a pixel. */
  assert.equal(P.folds(8 * LINE, LINE, 8), false);
  assert.equal(P.folds(8 * LINE + 1, LINE, 8), false);
  assert.equal(P.folds(8 * LINE + 1.5, LINE, 8), true);
  /* With the page's half-line margin, eight lines (the first 2px taller) stay whole and nine fold. */
  assert.equal(P.folds(8 * LINE + 2, LINE, 8, LINE / 2), false);
  assert.equal(P.folds(9 * LINE + 2, LINE, 8, LINE / 2), true);
  assert.equal(P.folds(3 * LINE + 2, LINE, 3, LINE / 2), false);
  assert.equal(P.folds(4 * LINE + 2, LINE, 3, LINE / 2), true);
});

test('on every agent\'s page a message folds with half a line of slack, its first line made taller by the time', () => {
  assert.match(PAGE, /const long = P\.folds\(full, line, foldAt, line \/ 2\);/);
});

test('blankRuns finds the runs of blank lines a folded message hides the way the panel does', () => {
  assert.deepEqual(P.blankRuns('a\n\nb\n\n\n\nc'), [[2, 3], [5, 8]], 'one blank line, then three');
  assert.deepEqual(P.blankRuns('\n\nx'), [[0, 2]], 'blank lines that start the message');
  assert.deepEqual(P.blankRuns('\n\nx', false), [[1, 2]], 'when words come before it on its line, its first line break only ends that line');
  assert.deepEqual(P.blankRuns('a\n  \n\t\nb'), [[2, 7]], 'lines of spaces or a tab are blank');
  assert.deepEqual(P.blankRuns('a\n    x\nb'), [], 'a line with words is not');
  assert.deepEqual(P.blankRuns('a\n\u3000\u3000\u3000\u3000\nb'), [], 'a line of four wide spaces is not blank either');
  assert.equal(P.blankRuns('a\n\nb\n\nc\n\nd\n\ne\n\nf').length, 4, 'at most four');
  assert.deepEqual(P.blankRuns('a\n\nb\n\nc', true, 1), [[2, 3]], 'and no more than the number still allowed');
  assert.equal(P.BLANK_RUNS_MAX, 4);
});

test('on a Claude Code or OpenCode page the blank lines of your message go in spans that a fold hides but still counts in its lines', () => {
  assert.match(PAGE, /return AGENT === 'Codex' \? out : blankLinesApart\(out\);/, 'not on a Codex page');
  const apart = /function blankLinesApart\(nodes\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(apart, /let left = P\.BLANK_RUNS_MAX;/);
  assert.match(apart, /n\.nodeType !== 3 \|\| left <= 0/, 'only text outside a chip or code');
  assert.match(apart, /P\.blankRuns\(s, i === 0, left\)/, 'the first part starts the message');
  assert.match(apart, /run\.dataset\.emptyLines = '';/);
  const measure = /function measureFold\(entry\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(measure, /if \(getComputedStyle\(n\)\.display === 'none'\) hidden \+= k;/);
  assert.match(measure, /return \{ line: [^\n]*, height: entry\.clip\.scrollHeight, blank, hidden \};/);
  const apply = /function applyFold\(entry, \{ line, height, blank = 0, hidden = 0 \}\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(apply, /const full = height \+ hidden \* line;/, 'the hidden ones counted in');
  assert.match(apply, /entry\.clip\.classList\.toggle\('all-shown', folded && blank > 0 && !P\.folds\(full - blank \* line, line, foldAt, line \/ 2\)\);/);
  assert.ok(CSS.includes('.msg.user .fold-clip.folded [data-empty-lines]:not([data-copied]) {\n  display: none;\n}'));
  const shown = block('body .msg.user .fold-clip.folded.all-shown');
  assert.match(shown, /-webkit-mask-image: none;\n\s*mask-image: none;/);
  assert.ok(CSS.indexOf(shown) > CSS.indexOf('body .msg.user .fold-clip.folded {\n'), 'after the fade it takes away');
  assert.match(PAGE, /log\.querySelectorAll\('\.fold-clip\.folded \[data-empty-lines\]'\)\]\.filter\(\(n\) => range\.intersectsNode\(n\)\);\n\s*if \(!hit\.length\) return;\n\s*for \(const n of hit\) n\.dataset\.copied = '';\n\s*requestAnimationFrame/,
    'a copy that spans them includes them, for that copy only');
});

test('the first line has a box of no width in the time\'s type before the time and the words, with the times shown', () => {
  const strut = block('body:not([data-off~="timestamps"]) #log .msg.user :is(.meta, .bubble)::before');
  for (const decl of ['content: "\\200b";', 'display: inline-block;', 'width: 0;', 'font-family: var(--mono);', 'font-size: var(--at-stamp-size);',
    'line-height: 1.5;', 'vertical-align: baseline;']) {
    assert.ok(strut.includes(decl), decl);
  }
  /* The time's own type, which the box takes. */
  assert.match(CSS, /\.time, \.figures \{\n\s*font-family: var\(--mono\);\n\s*font-size: var\(--at-stamp-size\);/);
});

test('a folded message fades out over its last 1.2em and Show more is under its words, as the panel draws its fold', () => {
  const fade = block('body .msg.user .fold-clip.folded');
  assert.match(fade, /-webkit-mask-image: linear-gradient\(to bottom, #000 calc\(100% - 1\.2em\), transparent\);/);
  assert.match(fade, /\n\s*mask-image: linear-gradient\(to bottom, #000 calc\(100% - 1\.2em\), transparent\);/);
  const more = block('body .msg.user .fold-more');
  for (const decl of ['position: static;', 'box-sizing: border-box;', 'min-height: max(24px, calc(var(--vscode-chat-font-size, 13px) * 1.5 + 3px));',
    'margin: -1px -3px -3px auto;', 'padding: 0 4px 0 7px;']) {
    assert.ok(more.includes(decl), decl);
  }
  /* After the fold's own rules, which they override. */
  assert.ok(CSS.indexOf(more) > CSS.indexOf('.msg.user .fold-more {\n  position: absolute;'));
  assert.ok(CSS.indexOf(fade) > CSS.indexOf('.msg.user .fold-clip.folded {'));
});
