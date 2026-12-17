// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for how a long message you sent looks folded and opened on Claude Code and OpenCode pages, as the Claude Code
 * panel's new look draws it (media/claude-own-message.css), and for the plus of the message box
 * (media/claude-footer-marks.css). The arrow on Show more and Show less is the panel's 12px caret drawn in lines, not a
 * character. A high contrast theme does not fade the folded lines. Opened, the words get two fifths of the window, the
 * box adds its padding and edge to that, and it scrolls with an 8px bar and a 4px rounded thumb. When the log's first
 * row is a message you sent, its box sits 30px under the log's top. On a one-to-one screen the plus is moved half a
 * pixel.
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
/* Your message looks the same on every agent's page (claude-own-message.css), apart from the room above the first
   message and the plus. */
const A = 'body[data-agent]';
const HC = 'body.vscode-high-contrast[data-agent]';
const OPEN = `${A} .msg.user .user-box:has(> .fold-less:not([hidden]))`;

test('the arrow is the panel\'s small caret drawn in lines 1.67 wide, 12px at a 13px font, with no character', () => {
  const a = css.of(RULES, `${A} .msg.user .fold-more > .fold-caret`);
  assert.equal(a.width, 'clamp(10px, round(down, var(--vscode-chat-font-size, 13px) - 1px, 2px), 24px)');
  assert.equal(a['stroke-width'], '1.67');
  assert.equal(a.fill, 'none');
  assert.equal(a.stroke, 'currentColor');
  assert.equal(a.rotate, '90deg', 'turned to point down on Show more');
  assert.equal(css.of(RULES, `${A} .msg.user .fold-less > .fold-caret`, true).rotate, '-90deg', 'and up on Show less');
  assert.ok(!/\.fold-(?:more|less) \.codicon/.test(OWN), 'no arrow of the icon font');
});

test('a high contrast theme shows the folded lines whole and underlines the words of Show more', () => {
  const r = css.of(RULES, `${HC} .msg.user .fold-clip.folded`);
  assert.equal(r['mask-image'], 'none');
  assert.equal(r['-webkit-mask-image'], 'none');
  assert.equal(css.of(RULES, `${HC} .msg.user .fold-more`)['text-decoration'], 'underline');
});

test('opened, the words get two fifths of the window and the box adds its 16px of padding and edge', () => {
  const r = css.of(RULES, OPEN);
  assert.equal(r['box-sizing'], 'border-box');
  assert.equal(r['max-height'], 'calc(max(40vh, 224px) + 16px)');
  assert.equal(r['overflow-y'], 'auto');
  assert.equal(r['scrollbar-color'], 'auto', 'so that the page\'s own bar rules apply');
  /* 7px of room above and below the words, and a 1px edge at the top and bottom. */
  assert.equal(css.of(RULES, `${A} .msg.user .user-box`).padding, '7px 11px 7px 9px');
  assert.match(css.of(RULES, `body:not(.vscode-high-contrast)[data-agent] .msg.user .user-box`)['border-width'], /^1px 1px 1px /);
});

test('opened, it scrolls with an 8px bar whose rounded 4px thumb sits between clear edges, away from the corners', () => {
  assert.equal(css.of(RULES, `${OPEN}::-webkit-scrollbar`).width, '8px');
  assert.equal(css.of(RULES, `${OPEN}::-webkit-scrollbar-track`)['margin-block'], '30px 8px');
  const t = css.of(RULES, `${OPEN}::-webkit-scrollbar-thumb`);
  assert.equal(t.border, '2px solid transparent');
  assert.equal(t['border-radius'], '4px');
  assert.equal(t['background-clip'], 'padding-box');
  assert.equal(t['min-height'], '24px');
});

test('the plus of the message box moves half a pixel right and down on a one-to-one screen, but not on a denser one', () => {
  const at = MARKS.indexOf('@media (max-resolution: 1.1dppx) {');
  assert.ok(at > 0, 'a block for one-to-one screens');
  const block = MARKS.slice(at, MARKS.indexOf('\n}\n', at));
  assert.match(block, /body:not\(\[data-agent="Codex"\]\) #attach > \.codicon \{\s*translate: 0\.5px 0\.5px;\s*\}/);
  assert.equal(css.of(css.rulesOf(MARKS), `${P} #attach > .codicon`).translate, undefined, 'not outside it');
});

test('when the log\'s first row is a message you sent, it adds 18px to the log\'s 12px above it, so its box is 30px down', () => {
  assert.equal(css.of(RULES, `${P} #log > .msg.user:first-child`)['margin-top'], '18px');
  const chat = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
  assert.match(chat, /\n#log \{[^}]*padding: 12px /, 'the log has 12px of padding above its rows');
});
