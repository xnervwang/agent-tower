// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How far the page keeps its log and its message box from its sides (media/chat.css), as the Claude Code panel's new
 * look keeps its chat: 16px, or more to centre the column once the page is wider than the column (the panel's
 * `--chat-margin: max(16px, (100% - var(--app-column)) / 2)` on its transcript, and its message box 16px from both
 * sides). Everything that lines up with the column follows it: the header's title and buttons, the pinned message, the
 * box of a program that quit, and an open request, which is exactly as wide as the message box. The three agents'
 * pages share these rules; a Codex page has none of its own for them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const CSS = chatText.style();
const rule = (sel) => { const at = CSS.indexOf(`\n${sel} {\n`); assert.ok(at >= 0, sel); return CSS.slice(at, CSS.indexOf('\n}', at)); };
const COLUMN = 'max(var(--page-side), calc((100% - var(--dock)) / 2))';

test('the page keeps 16px at its sides, as the Claude Code panel\'s new look keeps its chat', () => {
  assert.match(rule(':root'), /\n {2}--page-side: 16px;/);
  assert.equal((CSS.match(/--page-side:/g) || []).length, 1, 'set once, for every agent\'s page');
});

test('the log and the message box start at the page\'s side, the column centred once the page is wider', () => {
  assert.match(rule('#log'), /\n {2}padding: 12px 35px var\(--float-h, var\(--fade\)\) var\(--page-side\);/);
  assert.ok(rule('body #log').includes(`padding-left: ${COLUMN};`));
  assert.match(rule('#bottom'), /\n {2}padding: var\(--fade\) var\(--page-side\) 16px;/, 'the message box 16px from both sides');
});

test('what lines up with the column follows it', () => {
  assert.ok(rule('#pageHead').includes(`padding: 0 ${COLUMN};`), 'the header\'s title and buttons');
  assert.match(rule('#pinned'), /\n {2}left: var\(--page-side\);/);
  assert.ok(rule('body #pinned').includes(`left: ${COLUMN};`));
  assert.ok(rule('.exit-box').includes(`margin: 8px ${COLUMN} 0;`), 'as the panel\'s error banner, max(16px, (100% - column) / 2) at its sides');
});

test('an open request is as wide as the message box: the log\'s right padding less its left, and the scrollbar, past the log', () => {
  assert.match(CSS, /\nbody \{\n {2}--dock: 1280px;\n {2}--ask-w: min\(var\(--box-dock, var\(--dock\)\), calc\(100% \+ 35px - var\(--page-side\) \+ var\(--sb, 0px\)\)\);/);
  assert.match(CSS, /\n\.permission:not\(\.settled\), \.question:not\(\.settled\) \{[^}]*\n {2}margin: auto calc\(var\(--page-side\) - 35px - var\(--sb, 0px\)\) 0 0;/);
});

test('no rule keeps the page\'s side at 20px, and no Codex page rule moves it but the log\'s right padding, which keeps room for the rail by the scrollbar', () => {
  assert.doesNotMatch(CSS, /max\(20px, calc\(\(100% - var\(--dock/, 'no column left at 20px');
  assert.doesNotMatch(CSS, /padding: var\(--fade\) 20px/);
  assert.doesNotMatch(CSS, /calc\(-15px - var\(--sb|100% \+ 15px \+ var\(--sb/, 'no request width worked out from a 20px side');
  for (const f of fs.readdirSync(MEDIA).filter((x) => /^codex-.*\.css$/.test(x))) {
    const css = fs.readFileSync(path.join(MEDIA, f), 'utf8')
      .replace(/\nbody\[data-look="codex"\] #log \{\n {2}padding-right: var\(--cx-rail-room\);\n\}/, '');
    assert.doesNotMatch(css, /(^|[\s,}])(#bottom|#log|#pageHead)\s*\{[^}]*\bpadding/m, `${f} keeps the shared sides`);
  }
});
