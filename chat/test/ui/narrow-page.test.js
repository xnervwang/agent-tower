// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the page in a narrow side bar: nothing pushes it sideways (a reply's long word, a turn's figures, the
 * box's one-line placeholder), and the button that goes back to the end sits in the log's right margin, where it covers
 * no text.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
const rule = (sel) => { const i = CSS.indexOf(`\n${sel} {`); assert.ok(i >= 0, sel); return CSS.slice(i, CSS.indexOf('}', i)); };

test('a long word, a turn\'s figures and the placeholder do not make the narrow page scroll sideways', () => {
  assert.match(rule('.md'), /overflow-wrap: break-word;/);
  assert.match(CSS, /@container \(max-width: 480px\) \{\n\s*\.tl > \.meta\.with-figures \.figures,\n\s*\.figures-row \.figures \{\n\s*white-space: normal;\n\s*overflow-wrap: anywhere;/,
    'under the last reply, and on their own row after a turn that ended with a call or a stop');
  assert.match(CSS, /:where\(\.tl > \.meta\.with-figures, \.figures-row\) \.figures :is\(\.fig, \.dur\) \{\n\s*display: inline-block;\n\s*max-width: 100%;/,
    'each part of them stays whole, as Claude Code Plus keeps "opus-5-5", the line wrapping between the parts');
  assert.match(CSS, /\n#input \{\n\s*overflow-x: hidden;\n\}/);
});

test("a Claude Code or OpenCode page draws the box's placeholder on one line with an ellipsis, as Claude Code's panel does", () => {
  const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
  assert.match(PAGE, /if \(AGENT !== 'Codex'\) \{\n\s*const inputHint = el\('div', 'input-hint'\);\n\s*inputHint\.setAttribute\('aria-hidden', 'true'\);/, 'not on a Codex page');
  assert.match(PAGE, /new MutationObserver\(hintNow\)\.observe\(input, \{ attributes: true, attributeFilter: \['placeholder'\] \}\);/, 'it follows the textarea\'s placeholder');
  assert.match(CSS, /body:not\(\[data-agent="Codex"\]\) #input::placeholder \{\n\s*color: transparent;/, "the textarea's own, cut mid-letter in a narrow box, unseen");
  const hint = CSS.slice(CSS.indexOf('body:not([data-agent="Codex"]) #input:placeholder-shown + .input-hint {'));
  assert.match(hint.slice(0, hint.indexOf('}')), /top: 10px;\n\s*left: 14px;\n\s*right: 14px;[\s\S]*white-space: nowrap;\n\s*text-overflow: ellipsis;/, 'where the text starts, one line, an ellipsis');
});

test('the button back to the end is in the log\'s right margin, above the bottom bar', () => {
  const b = rule('#toBottom');
  assert.match(b, /position: fixed;/);
  assert.match(b, /right: calc\(var\(--sb, 0px\) \+ 2px\);/);
  assert.match(b, /bottom: calc\(var\(--float-h, 0px\) \+ 8px\);/);
  assert.match(b, /width: 30px;/, 'narrower than the log\'s 35px right margin');
  assert.match(rule('#log'), /padding: 12px 35px /);
});

test('the rail stays where it is when a bar over the message box is far from it, and never goes over the page\'s top', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
  const r = css.slice(css.indexOf('#rail {'), css.indexOf('}', css.indexOf('#rail {')));
  assert.match(r, /--rail-h: 166px;/);
  const btn = css.slice(css.indexOf('.rail-btn {'), css.indexOf('}', css.indexOf('.rail-btn {')));
  assert.match(btn, /height: 26px;/);
  assert.match(css, /#navBtn \{\n\s+height: 62px;/, '--rail-h is four buttons and the handle');
  /* The rule's top worked out for a #middle of `h` with a message box of `box`, a bottom bar of `float`, its fade 24px. */
  const top = (h, box, float) => Math.max(166 / 2 + 4, Math.min((h - box) / 2, h - float + 24 - 4 - 166 / 2));
  assert.match(r, /top: max\(calc\(var\(--rail-h\) \/ 2 \+ 4px\), min\(calc\(\(100% - var\(--box-h, calc\(var\(--float-h, var\(--fade\)\) - var\(--fade\)\)\)\) \/ 2\),\n\s+calc\(100% - var\(--float-h, var\(--fade\)\) \+ var\(--fade\) - 4px - var\(--rail-h\) \/ 2\)\)\);/);
  assert.equal(top(800, 120, 144), top(800, 120, 144 + 32), 'a plan bar far below it does not move it');
  const near = top(400, 120, 144 + 32);
  assert.ok(near + 83 <= 400 - 144 - 32 + 24 - 4, 'one that would come near it moves it up to 4px over the bar');
  assert.equal(top(200, 120, 176), 87, 'in a panel too short for both, it stays 4px under the log\'s top');
});

test('the jump button is named Jump to bottom on every agent\'s page; on Codex\'s it is 32px over the middle of the log, 24px above the bottom bar, with three dots while a turn runs', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
  const page = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
  const r = (sel) => { const i = css.indexOf(`${sel} {`); return i < 0 ? '' : css.slice(i, css.indexOf('}', i) + 1); };
  const b = r('body[data-agent="Codex"] #toBottom');
  for (const want of [/right: auto;/, /left: 50%;/, /bottom: calc\(var\(--float-h, 0px\) - var\(--fade, 0px\) \+ 24px\);/, /width: 32px;/, /height: 32px;/,
    /transform: translateX\(-50%\);/, /animation: to-bottom-in 120ms ease-out;/]) assert.match(b, want);
  assert.match(r('body[data-agent="Codex"][data-status]:not([data-status="idle"]) #toBottom'), /width: 40px;/, 'a pill while a turn runs');
  assert.ok(css.includes('body[data-agent="Codex"][data-status]:not([data-status="idle"]) #toBottom:not(:hover) .tb-dots {'), 'its dots, the arrow under the pointer');
  assert.match(page, /if \(toBottom\) \{ toBottom\.title = 'Jump to bottom'; toBottom\.setAttribute\('aria-label', 'Jump to bottom'\); \}/, 'as the Claude Code panel\'s new look names it');
  assert.ok(!page.includes("'Scroll to bottom'"));
  assert.match(page, /toBottom\.hidden = AGENT === 'Codex' \? log\.scrollHeight - log\.scrollTop - log\.clientHeight <= CX_TO_BOTTOM/, 'shown once the log is more than 112px from its end');
  assert.match(page, /const CX_TO_BOTTOM = 112;/);
});
