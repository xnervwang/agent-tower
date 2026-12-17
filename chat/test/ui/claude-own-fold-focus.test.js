// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Show more and Show less of a long message of yours on a Claude Code or OpenCode page (media/chat.js foldButton,
 * media/claude-own-message.css): the focus goes on to the button that takes the clicked one's place only when the keys
 * had it on the clicked one, so that after a click of the pointer no focus ring shows, and the keys' ring is 2px inside
 * the button's edge, as the Claude Code panel's fold button.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const JS = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-own-message.css'), 'utf8');
const rule = (sel) => { const i = CSS.indexOf(`\n${sel} {`); assert.ok(i >= 0, `no rule ${sel}`); return CSS.slice(i, CSS.indexOf('}', i)); };

test('the focus goes on to the other button only when the keys had it on the clicked one', () => {
  const at = JS.indexOf('function foldButton(entry, cls, text) {');
  assert.ok(at > 0);
  const body = JS.slice(at, JS.indexOf('\n  }\n', at));
  assert.match(body, /const keyed = b\.matches\(':focus-visible'\);/);
  assert.match(body, /if \(keyed\) \(entry\.unfolded \? entry\.less : entry\.more\)\.focus\(\{ preventScroll: true \}\);/);
  assert.ok(body.indexOf('const keyed') < body.indexOf('paintFold(entry)'), 'read before the button is hidden');
  assert.equal((body.match(/\.focus\(/g) || []).length, 1, 'no other focus() in the handler');
});

test('the ring is 2px inside the button', () => {
  assert.match(rule('body[data-agent] .msg.user .fold-less:focus-visible'), /outline-offset: -2px;/);
});

test('opened, Show less fades out the words to its left under two shadows of its fill, cut 40px out', () => {
  const r = rule('body:not(.vscode-high-contrast)[data-agent] .msg.user .fold-less');
  assert.match(r, /box-shadow: inset 0 0 0 1px transparent, -8px 0 6px var\(--own-fill\), -20px 0 12px var\(--own-fill\);/);
  assert.match(r, /clip-path: inset\(0 0 0 -40px\);/);
});

test('the arrow of Show more and Show less has a pixel at either side, as the panel\'s caret', () => {
  /* The arrow is the panel's caret drawn in lines (foldButton's fold-caret), whose rule gives it its sides. */
  assert.match(rule('body[data-agent] .msg.user .fold-less > .fold-caret'), /margin: 0 1px;/);
});
