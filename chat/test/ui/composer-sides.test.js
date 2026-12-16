// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The sides of the message box's text on a Claude Code or OpenCode page (media/claude-composer-rows.css), as the Claude
 * Code panel's new look lays out its own box (its text box 11px in at the left and 3px at the right, a stable 8px
 * scroll bar's room after that): the words start 12px from the box's outer edge and end 12px from its right one, with
 * the box's 1px edge; the layer that marks the files picked with @ keeps the same room, the scroll bar's width given to
 * it by chat.js; the placeholder drawn over the empty box is 11px in from either side, as the panel's. The scroll bar is
 * the panel's 8px one, the page's standard scrollbar-color undone so that it shows. A Codex page keeps chat.css's 14px.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const css = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const ROWS = css.rulesOf(fs.readFileSync(path.join(ROOT, 'media', 'claude-composer-rows.css'), 'utf8'));
const CHAT = css.rulesOf(fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8'));
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

const P = 'body:not([data-agent="Codex"])';
const INPUT = `${P} #input`;
const MARKS = `${P} .input-marks`;
const HINT = `${P} #input:placeholder-shown + .input-hint`;
const px = (v) => parseFloat(v);

test("the words start 12px from the box's outer edge and end 12px from its right one, an 8px scroll bar's room kept", () => {
  const i = css.of(ROWS, INPUT);
  assert.equal(i['padding-left'], '11px');
  assert.equal(i['padding-right'], '3px');
  assert.equal(i['scrollbar-gutter'], 'stable', "the scroll bar's room whether or not the words scroll");
  assert.equal(i['scrollbar-color'], 'auto', 'the page-wide standard scroll bar colour undone, so the 8px bar below is drawn');
  assert.equal(css.of(ROWS, `${INPUT}::-webkit-scrollbar`).width, '8px');
  const edge = px(css.of(CHAT, '#composer').border);
  assert.equal(edge, 1, "the box's 1px edge");
  assert.equal(edge + px(i['padding-left']), 12);
  assert.equal(edge + px(i['padding-right']) + 8, 12);
});

test("the scroll bar is the panel's: 10px from the text's ends, its thumb inset 2px with corners of 4px", () => {
  assert.equal(css.of(ROWS, `${INPUT}::-webkit-scrollbar-track`)['margin-block'], '10px');
  const thumb = css.of(ROWS, `${INPUT}::-webkit-scrollbar-thumb`);
  assert.equal(thumb.border, '2px solid transparent');
  assert.equal(thumb['border-radius'], '4px');
  assert.equal(thumb['background-clip'], 'padding-box');
  assert.equal(thumb['min-height'], 'clamp(16px, 7vh, 24px)');
});

test("the @ marks keep the words' room, the scroll bar's width given to them as --bar", () => {
  const m = css.of(ROWS, MARKS);
  assert.equal(m['padding-left'], '11px');
  assert.equal(m['padding-right'], 'calc(3px + var(--bar, 0px))');
  assert.match(PAGE, /inputMarks\.style\.setProperty\('--bar', `\$\{Math\.max\(0, input\.offsetWidth - input\.clientWidth\)\}px`\);/,
    "chat.js gives the layer the text box's scroll bar room, which the stable gutter keeps 8px");
});

test('the placeholder is 11px in from either side, as the panel draws its own', () => {
  const h = css.of(ROWS, HINT);
  assert.equal(h.left, '11px');
  assert.equal(h.right, '11px');
});

test("the rules win over chat.css's, and a Codex page keeps chat.css's 14px", () => {
  for (const [mine, theirs] of [[INPUT, '#input'], [MARKS, '.input-marks'], [HINT, HINT]]) {
    assert.ok(CHAT.some((r) => r.selector === theirs), `chat.css has ${theirs}`);
    assert.ok(css.compare(css.specificity(mine), css.specificity(theirs)) >= 0, `${mine} as specific as ${theirs} at least, and later`);
  }
  assert.equal(css.of(CHAT, '#input').padding, '10px 14px');
  assert.equal(css.of(CHAT, '.input-marks').padding, '10px calc(14px + var(--bar, 0px)) 10px 14px');
  assert.ok(ROWS.every((r) => r.selector.startsWith(P)), 'no rule of the sheet reaches a Codex page');
});
