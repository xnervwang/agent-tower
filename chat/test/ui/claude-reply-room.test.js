// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The room Copy and Bookmark keep under a reply of a Claude Code page that is not the last one, as the Claude Code
 * panel's new look keeps their row there (media/chat.js replyRooms and markLines, media/claude-reply-room.css):
 *   turn-end   your next message right after the reply: the row 3px under the words, the reply's room ending with
 *              the row, your message 12px under it, so its box 37px under the words
 *   in-turn    another row of the reply's turn after it (the line saying the model switched): the row right under the
 *              words, the reply's room ending with it, 22px under the words
 * The last reply keeps chat.css's room. The row keeps its place at rest, so that the pointer, the focus or a bookmark
 * shows Copy and Bookmark without moving anything; Codex and OpenCode pages keep chat.css's room.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const MEDIA = path.join(ROOT, 'media');
const read = (name) => fs.readFileSync(path.join(MEDIA, name), 'utf8');
const PAGE = read('chat.js');
const CSS = read('chat.css');
const ROOM = read('claude-reply-room.css');
const SHEETS = fs.readdirSync(MEDIA).filter((n) => n.endsWith('.css')).map((n) => [n, read(n)]);

/* Every rule of `css` outside at-rules as [selector list, declarations], comments left out. */
function rules(css) {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let m;
  while ((m = re.exec(text))) out.push([m[1].trim(), m[2]]);
  return out;
}
/* The declarations of the rule for exactly `sel` in `css`, or null. */
function rule(css, sel) {
  const r = rules(css).find(([s]) => s === sel);
  return r ? r[1] : null;
}
/* The value of `prop` in the rule for exactly `sel` in `css`, or null. */
function value(css, sel, prop) {
  const body = rule(css, sel);
  const m = body && new RegExp(`(?:^|;|\\n)\\s*${prop}: ([^;]+);`).exec(body);
  return m ? m[1].trim() : null;
}
const px = (v) => { assert.match(String(v), /^-?\d+(\.\d+)?px$|^0$/, `a length in px: ${v}`); return parseFloat(v); };
const CC = 'body:not([data-agent="Codex"]) .msg.reply.tl';

test('replyRooms gives each reply with Copy and Bookmark but the last ones the room of what follows it', () => {
  const user = { reply: false, ends: true, acts: false, user: true };
  const R = { reply: true, ends: true, acts: true, user: false };
  const bare = { reply: true, ends: true, acts: false, user: false };
  const tool = { reply: false, ends: true, acts: false, user: false };
  const line = { reply: false, ends: false, acts: false, user: false };
  const queued = { reply: false, ends: false, acts: false, user: false };
  assert.equal(typeof P.replyRooms, 'function', 'the page exports it');
  assert.deepEqual(P.replyRooms([user, R, user, R]), ['', 'turn-end', '', ''], 'your next message after it ends its turn; the last reply keeps chat.css\'s room');
  assert.deepEqual(P.replyRooms([user, R, line, user, R]), ['', 'in-turn', '', '', ''], 'the model line of its turn comes first');
  assert.deepEqual(P.replyRooms([user, R, line]), ['', '', ''], 'the last reply with a line after it keeps chat.css\'s room');
  assert.deepEqual(P.replyRooms([user, R, queued]), ['', '', ''], 'a message still queued does not end it');
  assert.deepEqual(P.replyRooms([user, bare, tool, R, user, R]), ['', '', '', 'turn-end', '', ''], 'a reply without Copy and Bookmark has no room for them');
  assert.deepEqual(P.replyRooms([user, R, line, line, user]), ['', 'in-turn', '', '', ''], 'what counts is the row right after it');
  assert.deepEqual(P.replyRooms([]), []);
});

test('a Claude Code or OpenCode page marks that room as it marks the last replies, only on replies whose own row holds Copy and Bookmark', () => {
  const from = PAGE.indexOf('  function markLines() {');
  const body = PAGE.slice(from, PAGE.indexOf('\n  function showStaged(', from));
  const at = body.indexOf("if (AGENT !== 'Codex') {");
  assert.ok(at >= 0, 'the Claude Code and OpenCode branch of markLines');
  const branch = body.slice(at);
  assert.match(branch, /const rooms = P\.replyRooms\(kids\.map\(/);
  assert.match(branch, /acts: reply && !!n\.querySelector\(':scope > \.reply-acts'\)/);
  assert.match(branch, /user: c\.contains\('msg'\) && c\.contains\('user'\) && !c\.contains\('queued-msg'\)/);
  assert.match(branch, /n\.dataset\.actsRoom = rooms\[i\]/);
  assert.match(branch, /delete n\.dataset\.actsRoom/, 'the mark goes when the reply becomes the last again or loses its row');
  assert.equal((PAGE.match(/actsRoom/g) || []).length, 4, 'nothing else in the page writes it');
});

test('claude-reply-room.css gives the two rooms, on a Claude Code or OpenCode page only, after chat.css', () => {
  assert.ok(at('claude-reply-room.css') > at('chat.css'), 'loaded after chat.css');
  const pad = value(CSS, 'body .msg.reply.tl', 'padding');
  assert.equal(pad, '10px 0 8px', 'chat.css\'s room under a reply');
  assert.equal(value(CSS, 'body .msg.reply.tl > .reply-acts', 'margin-top'), '4px', 'chat.css\'s place of the row under the last reply');
  const rowHeight = px(value(CSS, '.reply-act', 'height'));
  assert.equal(rowHeight, 22, 'the row is its buttons\' height');
  const userTop = /margin: (\d+)px 0 8px;/.exec(rule(CSS, 'body .msg.user,\nbody .msg.user[data-next="reply"],\nbody .msg.user[data-next="row"]'));
  assert.ok(userTop, 'chat.css\'s room over your message');
  assert.equal(Number(userTop[1]), 16);

  assert.equal(value(ROOM, `${CC}[data-acts-room]`, 'padding-bottom'), '0', 'the room ends with the row');
  const endTop = px(value(ROOM, `${CC}[data-acts-room="turn-end"] > .reply-acts`, 'margin-top'));
  const endUser = px(value(ROOM, `${CC}[data-acts-room="turn-end"] + .msg.user`, 'margin-top'));
  const inTop = px(value(ROOM, `${CC}[data-acts-room="in-turn"] > .reply-acts`, 'margin-top'));
  assert.equal(endTop + rowHeight + endUser, 37, 'turn-end: your message\'s box 37px under the words, as on the panel');
  assert.equal(endTop, 3, 'turn-end: the row 3px under the words');
  assert.equal(inTop + rowHeight, 22, 'in-turn: the next row 22px under the words, as on the panel');
  assert.equal(inTop, 0, 'in-turn: the row right under the words');
  assert.ok(4 + rowHeight + 8 > endTop + rowHeight && 4 + rowHeight + 8 > inTop + rowHeight, 'the last reply keeps the larger room, 34px');

  for (const [sel] of rules(ROOM)) {
    for (const one of sel.split(',')) {
      assert.ok(one.trim().startsWith(`${CC}[data-acts-room`), `${one.trim()}: a Claude Code or OpenCode reply's room`);
      assert.doesNotMatch(one, /:hover|:focus|\.on\b|reply-mark/, `${one.trim()}: the same room at rest, under the pointer, with the focus and bookmarked`);
    }
  }
});

test('the row under a reply keeps its place whether or not Copy and Bookmark show', () => {
  const shown = rule(CSS, 'body:not([data-agent="Codex"]) .msg.reply.last-reply > .reply-acts > .reply-act,\n'
    + 'body:not([data-agent="Codex"]) .msg.reply:is(:hover, :focus-within) > .reply-acts > .reply-act,\n'
    + 'body:not([data-agent="Codex"]) .msg.reply > .reply-acts:has(> .reply-mark.on) > .reply-act');
  assert.ok(shown, 'the rule that shows them under the pointer, with the focus and bookmarked');
  assert.deepEqual(shown.split(';').map((d) => d.trim()).filter(Boolean), ['opacity: 1'], 'it only shows them');
  assert.deepEqual(rule(CSS, 'body:not([data-agent="Codex"]) .msg.reply > .reply-acts > .reply-act').split(';').map((d) => d.trim()).filter(Boolean),
    ['opacity: 0'], 'at rest they are only hidden');
  /* No sheet changes the row's or its buttons' size, place or display on the pointer, the focus or a bookmark. */
  const LAYOUT = /(?:^|;)\s*(display|visibility|height|min-height|max-height|width|margin[\w-]*|padding[\w-]*|position|top|bottom|inset[\w-]*|flex[\w-]*|line-height|font-size|border-width|border)\s*:/;
  for (const [name, text] of SHEETS) {
    for (const [sel, decls] of rules(text)) {
      for (const one of sel.split(',')) {
        if (!/\.reply-acts?\b/.test(one) || !/:hover|:focus|\.on\b|\.copied\b/.test(one)) continue;
        assert.doesNotMatch(decls, LAYOUT, `${name}: ${one.trim()} does not move the row`);
      }
    }
  }
});

test('the Codex page keeps chat.css\'s room under a reply', () => {
  for (const [name, text] of SHEETS) {
    assert.ok(!/data-acts-room/.test(text) || name === 'claude-reply-room.css', `${name} does not read the mark`);
  }
  assert.doesNotMatch(ROOM, /body\[data-agent=/, 'each rule leaves a Codex page out, an OpenCode page in');
  assert.match(PAGE.slice(PAGE.indexOf('  function markLines() {')), /if \(AGENT !== 'Codex'\) \{[\s\S]*?P\.replyRooms\(/, 'marked on a Claude Code or OpenCode page, not a Codex one');
});
