// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The time line of a reply other than the last on a Claude Code or OpenCode page (media/claude-reply-room.css): Copy and
 * Bookmark are hidden under it at rest, as on the Claude Code panel, so the line starts at the words' edge, as the
 * column's other time lines do, and the buttons come after it, on its line, 6px after its end, the line keeping the room
 * they take; the last reply keeps the buttons at the words' left and its line 49px in, after them.
 * test/vscode/chat/lib/claude-reply-line-start.js checks it as drawn.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const { at } = require('./page-order');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (name) => fs.readFileSync(path.join(MEDIA, name), 'utf8');
const ROOM = rulesOf(read('claude-reply-room.css'));
const BODY = read('claude-reply-body.css');
const CC = 'body:not([data-agent="Codex"]) .msg.reply.tl';
const EARLIER = `${CC}[data-acts-room]:not(.last-reply)`;

test("a reply other than the last has its time line from the words' edge, with no room kept before it", () => {
  const meta = of(ROOM, `${EARLIER} > .meta`);
  assert.equal(meta['padding-left'], '0', 'no room before the line');
  assert.equal(meta.display, 'inline-block', 'as wide as its words, so the buttons can come after them');
  assert.equal(meta['vertical-align'], 'top');
  assert.equal(meta['max-width'], 'calc(100% - 54px)', 'the room of two 24px buttons and the 6px before them kept at the end');
  const kept = of(ROOM, `${CC}:is([data-acts-room], .last-reply) > .meta`);
  assert.equal(kept['padding-left'], 'var(--meta-start)', "the last reply's line still starts after its buttons");
  assert.equal(of(ROOM, `${CC}:is([data-acts-room], .last-reply)`)['--meta-start'], '49px');
});

test('its Copy and Bookmark come after the line, on its line, and win over the narrow page\'s place for them', () => {
  const acts = of(ROOM, `${EARLIER} > .reply-acts`);
  assert.equal(acts.display, 'inline-flex');
  assert.equal(acts['vertical-align'], 'top');
  const meta = of(ROOM, `${CC}:is([data-acts-room], .last-reply) > .meta`);
  assert.equal(meta.margin, 'var(--acts-gap) 0 calc(var(--acts-below) + var(--line-room, 0px))', "the line's place under the words");
  assert.equal(acts.margin, 'var(--acts-gap) 0 calc(var(--acts-below) + var(--line-room, 0px)) 6px',
    "the line's top and the room under it, so the two are level, and 6px after the line");
  const narrow = /@media \(max-width: 380px\) \{([\s\S]*?)\n\}/.exec(BODY.replace(/\/\*[\s\S]*?\*\//g, ''));
  assert.ok(narrow, "claude-reply-body.css's narrow page");
  const theirs = rulesOf(narrow[1]).map((r) => r.selector).filter((s) => /> \.reply-acts$/.test(s));
  assert.ok(theirs.length > 0);
  for (const s of theirs) assert.ok(compare(specificity(`${EARLIER} > .reply-acts`), specificity(s)) > 0, `over ${s}, which comes later`);
  assert.ok(at('claude-reply-body.css') > at('claude-reply-room.css'));
});
