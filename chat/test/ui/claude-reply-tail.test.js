// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply's image, its Copy and Bookmark and its time line on a Claude Code page (media/claude-reply-tail.css), as the
 * Claude Code panel's new look draws them with Claude Code Plus's time line:
 *   image        the panel's small corner, 4px
 *   Copy, Bookmark  24px buttons with a 16px icon, no gap, the row 5px left of the words, in the quiet ink, the row
 *                22px high as claude-reply-room.css measures it; Copy's icon two squares
 *   time line    at the start of the first line at every width, its wrapped lines 1.5 of its type apart, the first
 *                line's baseline on the words'; on a reply starting with a heading in the strong ink with the
 *                heading's letter spacing
 * A Codex page keeps chat.css's.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const TAIL = fs.readFileSync(path.join(MEDIA, 'claude-reply-tail.css'), 'utf8');

/* Every rule of `css` as [selector list, declarations], comments left out. */
function rules(css) {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let m;
  while ((m = re.exec(text))) out.push([m[1].trim().replace(/\s+/g, ' '), m[2]]);
  return out;
}
/* The value of `prop` in the rule whose selector list is exactly `sel`, or null. */
function value(sel, prop) {
  const r = rules(TAIL).find(([s]) => s === sel);
  const m = r && new RegExp(`(?:^|;|\\n)\\s*${prop}: ([^;]+);`).exec(r[1]);
  return m ? m[1].trim() : null;
}
const NOT_CX = 'body:not([data-agent="Codex"])';
const CC = 'body[data-agent="Claude Code"] .msg.reply.tl';

test('the sheet loads after chat.css and claude-reply-room.css, whose rules it replaces', () => {
  assert.ok(at('claude-reply-tail.css') > at('chat.css'));
  assert.ok(at('claude-reply-tail.css') > at('claude-reply-room.css'));
});

test('every rule is for a Claude Code page, or for any page but a Codex one', () => {
  for (const [sel] of rules(TAIL)) {
    for (const one of sel.split(/,(?![^()]*\))/)) {
      assert.match(one.trim(), /^body(:not\(\[data-agent="Codex"\]\)|\[data-agent="Claude Code"\]) /, one);
    }
  }
});

test("a reply's image has the panel's 4px corner", () => {
  assert.equal(value(`${NOT_CX} .md img.reply-image`, 'border-radius'), '4px');
});

test('Copy and Bookmark are 24px buttons with a 16px icon, side by side, 5px left of the words, in the quiet ink', () => {
  assert.equal(value(`${NOT_CX} :is(.msg.reply, .notice.said-note) > .reply-acts`, 'gap'), '0');
  assert.equal(value(`${NOT_CX} :is(.msg.reply, .notice.said-note) > .reply-acts`, 'margin-left'), '-5px');
  const act = `${NOT_CX} :is(.msg.reply, .notice.said-note) > .reply-acts > .reply-act`;
  assert.equal(value(act, 'width'), '24px');
  assert.equal(value(act, 'height'), '24px');
  /* 24px less a pixel above and below: the row keeps the 22px the room under a reply is measured with. */
  assert.equal(value(act, 'margin-block'), '-1px');
  assert.equal(value(`${act}:not(:hover, :focus-visible, .on, .copied)`, 'color'), 'var(--at-ink-quiet)');
  assert.equal(value(`${act} > .codicon`, 'font-size'), '16px');
});

test("Copy's icon is the panel's two squares, drawn in the button's ink", () => {
  const sel = `${NOT_CX} :is(.msg.reply, .notice.said-note) > .reply-acts > .reply-copy > .codicon-copy::before`;
  assert.equal(value(sel, 'content'), '""');
  assert.equal(value(sel, 'background'), 'currentColor');
  const mask = value(sel, 'mask');
  assert.ok(mask && /%3Crect /.test(mask) && /%3Cpath /.test(mask), 'one square whole and the other behind it');
  assert.equal(value(sel, 'width'), '16px');
  assert.equal(value(sel, 'height'), '16px');
});

test("the time line starts the reply's first line at every width, its wrapped lines 1.5 of its type apart", () => {
  const sel = `${CC} > .meta:not(.with-figures), ${CC} > .meta.with-figures`;
  assert.equal(value(sel, 'float'), 'left');
  assert.equal(value(sel, 'height'), 'auto');
  assert.equal(value(sel, 'line-height'), 'calc(var(--at-stamp-size) * 1.5)');
  /* Half of what the shorter line leaves of the words' 19.5px above it keeps the first line on their baseline. */
  assert.equal(value(sel, 'margin'), 'calc(var(--meta-drop, 0px) + (19.5px - var(--at-stamp-size) * 1.5) / 2) calc(var(--at-stamp-size) * 0.7) 0 0');
  /* Not inside a container query: the narrow log's rule that put it on a line of its own is replaced. */
  const text = TAIL.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/@container/.test(text));
});

test('on a reply starting with a heading the time line has the strong ink and the heading letter spacing', () => {
  assert.equal(value(`${CC}:has(> .md > :is(h1, h2, h3):first-child) > .meta > :is(.time, .elapsed, .call-figures, .figures)`, 'color'),
    'var(--at-ink-strong)');
  assert.equal(value(`${CC}:has(> .md > h1:first-child) > .meta`, 'letter-spacing'), '-0.18px');
  assert.equal(value(`${CC}:has(> .md > h2:first-child) > .meta`, 'letter-spacing'), '-0.08px');
});

test("a reply right after your message starts 4.5px lower than chat.css's room above a reply, as on the panel", () => {
  assert.equal(value(`body[data-agent="Claude Code"] .msg.user + .msg.reply.tl`, 'padding-top'), 'calc(10px + 4.5px)');
  const css = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(css, /body \.msg\.reply\.tl \{\s*padding: 10px 0 8px;/, "chat.css's room above a reply is the 10px this adds to");
});
