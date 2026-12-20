// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply's image and its Copy and Bookmark on a Claude Code page (media/claude-reply-tail.css), as the Claude Code
 * panel's new look draws them:
 *   image        the panel's small corner, 4px
 *   Copy, Bookmark  24px buttons with a 16px icon in the quiet ink, the row 22px high as claude-reply-room.css
 *                measures it; Copy's icon two squares. A command's answer's row has no gap and reaches 5px left of
 *                the words; a reply's is where claude-reply-room.css puts it
 * The reply's time line sits in that row, and chat.css and claude-reply-room.css lay it out; this sheet has no rule
 * for it. A reply right after your message starts 4.5px lower than chat.css's room above a reply.
 * A Codex page keeps chat.css's.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const TAIL = fs.readFileSync(path.join(MEDIA, 'claude-reply-tail.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');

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

test('Copy and Bookmark are 24px buttons with a 16px icon in the quiet ink; a command\'s answer\'s row is 5px left of its words', () => {
  assert.equal(value(`${NOT_CX} .notice.said-note > .reply-acts`, 'gap'), '0');
  assert.equal(value(`${NOT_CX} .notice.said-note > .reply-acts`, 'margin-left'), '-5px');
  /* claude-reply-room.css sets the margin of a reply's row, which outweighs any rule here. */
  for (const [sel, body] of rules(TAIL)) {
    if (/\.msg\.reply[^,]*> \.reply-acts$/.test(sel)) assert.doesNotMatch(body, /margin-left:/, sel);
  }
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

test("the time line is a line of its own over the words, and Copy and Bookmark keep their row under them", () => {
  const text = TAIL.replace(/\/\*[\s\S]*?\*\//g, '');
  const PAGES = 'body:not([data-agent="Codex"])';
  const LINE = `${PAGES} .msg.reply.tl.tl:not(.remark) > .meta`;
  assert.equal(value(LINE, 'height'), '20px', 'one line 20px high, as chat.css has it');
  assert.equal(value(LINE, 'line-height'), '20px');
  assert.equal(value(LINE, 'margin'), '0 0 3px', '3px over the words, with no room at its end for the buttons');
  assert.equal(value(`${PAGES} .msg.reply.tl.tl:not(.remark) > .reply-acts`, 'margin'),
    'var(--acts-gap, 3px) 0 calc(var(--acts-below) + var(--line-room, 0px)) auto', 'the buttons at the right end of the row under the words, where the reply\'s room puts it');
  assert.match(PAGE, /\n {8}entry\.el\.append\(meta, entry\.body\);\n {8}break;/, 'chat.js puts the line before the words, on every page');
  assert.ok(!/--meta-drop/.test(text), 'nothing drops it onto a heading\'s baseline');
  assert.ok(!/@container/.test(text));
});

test("a reply right after your message starts 4.5px lower than chat.css's room above a reply, as on the panel", () => {
  assert.equal(value(`body[data-agent="Claude Code"] .msg.user + .msg.reply.tl`, 'padding-top'), 'calc(10px + 4.5px)');
  const css = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(css, /body \.msg\.reply\.tl \{\s*padding: 10px 0 8px;/, "chat.css's room above a reply is the 10px this adds to");
});
