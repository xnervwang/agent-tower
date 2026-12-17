// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Show more and Show less of a long message of yours on a Claude Code or OpenCode page (media/chat.js foldButton,
 * media/claude-own-message.css): the focus goes on to the button that takes the clicked one's place; after a click of
 * the pointer that button draws no focus ring until the focus leaves it, and from the keys it draws the ring 2px
 * inside its edge, as the Claude Code panel's fold button.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const JS = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-own-message.css'), 'utf8');
const rule = (sel) => { const i = CSS.indexOf(`\n${sel} {`); assert.ok(i >= 0, `no rule ${sel}`); return CSS.slice(i, CSS.indexOf('}', i)); };

test('a click of the pointer marks the button that takes the focus, until the focus leaves it', () => {
  const at = JS.indexOf('function foldButton(entry, cls, text) {');
  assert.ok(at > 0);
  const body = JS.slice(at, JS.indexOf('\n  }\n', at));
  assert.match(body, /const next = entry\.unfolded \? entry\.less : entry\.more;/);
  assert.match(body, /if \(e\.detail > 0\) \{\n\s+next\.dataset\.byPointer = '';\n\s+next\.addEventListener\('blur', \(\) => \{ delete next\.dataset\.byPointer; \}, \{ once: true \}\);\n\s+\}/);
  assert.match(body, /next\.focus\(\{ preventScroll: true \}\);/);
  assert.ok(body.indexOf('next.dataset.byPointer') < body.indexOf('next.focus('), 'marked before it takes the focus');
});

test('the ring is 2px inside the button, and none on the marked one', () => {
  assert.match(rule('body:not([data-agent="Codex"]) .msg.user :is(.fold-more, .fold-less):focus-visible'), /outline-offset: -2px;/);
  assert.match(rule('body:not([data-agent="Codex"]) .msg.user :is(.fold-more, .fold-less)[data-by-pointer]:focus-visible'), /outline: none;/);
});

test('opened, Show less fades out the words to its left under two shadows of its fill, cut 40px out', () => {
  const r = rule('body:not(.vscode-high-contrast):not([data-agent="Codex"]) .msg.user .fold-less');
  assert.match(r, /box-shadow: inset 0 0 0 1px transparent, -8px 0 6px var\(--own-fill\), -20px 0 12px var\(--own-fill\);/);
  assert.match(r, /clip-path: inset\(0 0 0 -40px\);/);
});
