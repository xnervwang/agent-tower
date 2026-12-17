// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The look of a long message of yours folded and opened on a Claude Code or OpenCode page, as the Claude Code panel's
 * new look draws it (media/claude-own-message.css), and the plus of the message box (media/claude-footer-marks.css):
 * Show more's and Show less's arrow is the panel's 12px chevron cut out of the button's ink; a high contrast theme does
 * not fade the folded lines; opened, the words get two fifths of the window and the box its padding and edge on top,
 * scrolling by an 8px bar with a 4px rounded thumb; the log's first row, when it is a message of yours, has its box
 * 30px under the log's top; on a one-to-one screen the plus is moved half a pixel.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const css = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const OWN = fs.readFileSync(path.join(ROOT, 'media', 'claude-own-message.css'), 'utf8');
const MARKS = fs.readFileSync(path.join(ROOT, 'media', 'claude-footer-marks.css'), 'utf8');
const RULES = css.rulesOf(OWN);
const P = 'body:not([data-agent="Codex"])';
const HC = 'body.vscode-high-contrast:not([data-agent="Codex"])';
const OPEN = `${P} .msg.user .user-box:has(> .fold-less:not([hidden]))`;
const decoded = (v) => decodeURIComponent(String(v || '').replace(/^url\("data:image\/svg\+xml,/, '').replace(/"\)(.*)$/, ''));

test('the arrow is the panel\'s small chevron, 12px, lines of 1.67 on a 16px grid, cut out of the ink with no character', () => {
  const a = css.of(RULES, `${P} .msg.user .fold-more .codicon`);
  assert.equal(a.width, '12px');
  assert.equal(a.height, '12px');
  assert.equal(a['font-size'], '0');
  assert.equal(a.background, 'currentColor');
  const svg = decoded(a.mask);
  assert.match(svg, /viewBox='0 0 16 16'/);
  assert.match(svg, /stroke-width='1.67'/);
  assert.match(svg, /stroke-linecap='round' stroke-linejoin='round'/);
  assert.match(svg, /<path d='M4 6L8 10L12 6'\/>/);
  assert.equal(decoded(a['-webkit-mask']), svg, 'the same mask for both engines');
  const { transform, ...less } = css.of(RULES, `${P} .msg.user .fold-less .codicon`);
  assert.deepEqual(less, a, 'Show less has the same arrow');
  assert.equal(transform, 'rotate(180deg)', 'turned up on Show less');
  assert.equal(css.of(RULES, `${P} .msg.user :is(.fold-more, .fold-less) .codicon::before`).content, 'none');
});

test('a high contrast theme shows the folded lines whole and underlines the words of Show more', () => {
  const r = css.of(RULES, `${HC} .msg.user .fold-clip.folded`);
  assert.equal(r['mask-image'], 'none');
  assert.equal(r['-webkit-mask-image'], 'none');
  assert.equal(css.of(RULES, `${HC} .msg.user .fold-more`)['text-decoration'], 'underline');
});

test('opened, the words get two fifths of the window, the box\'s 16px of padding and edge on top', () => {
  const r = css.of(RULES, OPEN);
  assert.equal(r['box-sizing'], 'border-box');
  assert.equal(r['max-height'], 'calc(max(40vh, 224px) + 16px)');
  assert.equal(r['overflow-y'], 'auto');
  assert.equal(r['scrollbar-color'], 'auto', 'so that the page\'s own bar rules apply');
  /* 7px above and below the words and a 1px edge at the top and the foot. */
  assert.equal(css.of(RULES, `${P} .msg.user .user-box`).padding, '7px 11px 7px 9px');
  assert.match(css.of(RULES, `body:not(.vscode-high-contrast)${P.slice(4)} .msg.user .user-box`)['border-width'], /^1px 1px 1px /);
});

test('opened, it scrolls by a bar 8px wide, the thumb 4px between clear edges, rounded, clear of the corners', () => {
  assert.equal(css.of(RULES, `${OPEN}::-webkit-scrollbar`).width, '8px');
  assert.equal(css.of(RULES, `${OPEN}::-webkit-scrollbar-track`)['margin-block'], '30px 8px');
  const t = css.of(RULES, `${OPEN}::-webkit-scrollbar-thumb`);
  assert.equal(t.border, '2px solid transparent');
  assert.equal(t['border-radius'], '4px');
  assert.equal(t['background-clip'], 'padding-box');
  assert.equal(t['min-height'], '24px');
});

test('on a one-to-one screen the plus of the message box is moved half a pixel right and down, on a denser one not', () => {
  const at = MARKS.indexOf('@media (max-resolution: 1.1dppx) {');
  assert.ok(at > 0, 'a block for one-to-one screens');
  const block = MARKS.slice(at, MARKS.indexOf('\n}\n', at));
  assert.match(block, /body:not\(\[data-agent="Codex"\]\) #attach > \.codicon \{\s*translate: 0\.5px 0\.5px;\s*\}/);
  assert.equal(css.of(css.rulesOf(MARKS), `${P} #attach > .codicon`).translate, undefined, 'not outside it');
});

test('the log\'s first row, when it is a message of yours, has 18px of its own over the log\'s 12px, its box 30px down', () => {
  assert.equal(css.of(RULES, `${P} #log > .msg.user:first-child`)['margin-top'], '18px');
  const chat = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
  assert.match(chat, /\n#log \{[^}]*padding: 12px /, 'the log\'s room over its rows is 12px');
});
