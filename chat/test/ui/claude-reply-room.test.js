// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of Copy and Bookmark under a reply of a Claude Code page and the room it keeps, as the Claude Code panel's new
 * look keeps their row (media/chat.js replyRooms and markLines, media/claude-reply-room.css): a row 24px high 3px under
 * the words under the last reply (last; last-later with 5px under it when a row follows) and before your next message
 * (turn-end, its box 37px under the words, its date line 8px under the row on a new day); a row 20px high 3px into the
 * words' line when another row of its turn follows (in-turn, the switch line 22px under the words); its buttons 24px
 * wide, as high as the row up to 24px, their icons 16px.
 * The row keeps its place at rest, so that the pointer, the focus or a bookmark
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

test('replyRooms gives each reply with Copy and Bookmark the room of what follows it', () => {
  const user = { reply: false, ends: true, acts: false, user: true, row: true };
  const R = { reply: true, ends: true, acts: true, user: false, row: true };
  const bare = { reply: true, ends: true, acts: false, user: false, row: true };
  const tool = { reply: false, ends: true, acts: false, user: false, row: true };
  const line = { reply: false, ends: false, acts: false, user: false, row: true };
  const gone = { reply: false, ends: false, acts: false, user: false, row: false };
  const queued = { reply: false, ends: false, acts: false, user: false, row: false };
  assert.equal(typeof P.replyRooms, 'function', 'the page exports it');
  assert.deepEqual(P.replyRooms([user, R, user, R]), ['', 'turn-end', '', 'last'], 'your next message after it ends its turn; the last reply with nothing after it');
  assert.deepEqual(P.replyRooms([user, R, line, user, R]), ['', 'in-turn', '', '', 'last'], 'the model line of its turn comes first');
  assert.deepEqual(P.replyRooms([user, R, line]), ['', 'last-later', ''], 'the last reply with a line after it');
  assert.deepEqual(P.replyRooms([user, R, gone]), ['', 'last', ''], 'a row the log does not show is not one after it');
  assert.deepEqual(P.replyRooms([user, R, queued]), ['', 'last', ''], 'a message still queued does not end it, nor is it a row after it');
  assert.deepEqual(P.replyRooms([user, bare, tool, R, user, R]), ['', '', '', 'turn-end', '', 'last'], 'a reply without Copy and Bookmark has no room for them');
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
  assert.match(branch, /row: n !== earlierEl && n !== statusEl && n !== queuedEl && !c\.contains\('queued-msg'\) && shown\(n\)/, 'a row after it is one the log shows, not the working line nor the queue');
  assert.match(branch, /n\.dataset\.actsRoom = rooms\[i\]/);
  assert.match(branch, /delete n\.dataset\.actsRoom/, 'the mark goes when the reply becomes the last again or loses its row');
  assert.equal((PAGE.match(/actsRoom/g) || []).length, 4, 'nothing else in the page writes it');
});

test('claude-reply-room.css gives the rooms, on a Claude Code or OpenCode page only, after chat.css, with the panel\'s numbers', () => {
  assert.ok(at('claude-reply-room.css') > at('chat.css'), 'loaded after chat.css');
  const ROOMED = `${CC}[data-acts-room]`;
  /* The last reply has the buttons' room while it streams in, before the buttons are added. */
  const KEPT = `${CC}:is([data-acts-room], .last-reply)`;
  const v = (sel, prop) => value(ROOM, sel, prop);
  assert.equal(v(KEPT, 'padding-bottom'), '0', 'the room ends with the row and what is under it');
  assert.equal(v(KEPT, '--acts-height'), 'max(24px, 1.2em)', 'a row 24px high, as the panel\'s --actions-height');
  assert.equal(v(KEPT, '--acts-gap'), '3px');
  assert.equal(v(KEPT, '--acts-below'), '0px');
  assert.equal(v(KEPT, '--meta-start'), '49px', 'the time line 6px after the two buttons, which start 5px out of the words\' edge');
  assert.match(ROOM, /@property --acts-height \{\n  syntax: '<length>';\n  inherits: true;\n  initial-value: 24px;\n\}/,
    'a registered length, so that the reply resolves max(24px, 1.2em) and the time line in its smaller type inherits that height');
  assert.equal(v(`${CC}[data-acts-room="last-later"]`, '--acts-below'), '5px', 'the last reply with a row after it: 5px under the row');
  assert.equal(v(`${CC}[data-acts-room="in-turn"]`, '--acts-height'), 'max(20px, 1.2em)', 'in-turn: 20px high');
  assert.equal(v(`${CC}[data-acts-room="in-turn"]`, '--acts-gap'), '-3px', 'in-turn: 3px into the words\' line');
  assert.equal(v(`${CC}[data-acts-room="in-turn"]`, '--acts-below'), '3px');
  assert.equal(v(`${ROOMED} > .reply-acts`, 'height'), 'var(--acts-height)');
  assert.equal(v(`${KEPT} > .meta`, 'height'), 'var(--acts-height)', 'the time line is as high as the buttons\' row');
  assert.equal(v(`${KEPT} > .meta`, 'line-height'), 'var(--acts-height)');
  assert.equal(v(`${KEPT} > .meta`, 'margin'), 'var(--acts-gap) 0 calc(var(--acts-below) + var(--line-room, 0px))', 'in the row\'s place under the words, the room under it');
  assert.equal(v(`${KEPT} > .meta`, 'padding-left'), 'var(--meta-start)', 'after the buttons');
  assert.equal(v(`${ROOMED} > .reply-acts`, 'margin'), 'calc(-1 * var(--acts-height) - var(--acts-below) - var(--line-room, 0px)) 0 calc(var(--acts-below) + var(--line-room, 0px)) -5px',
    'the buttons drawn back up onto the time line, which comes before them, 5px out of the words\' left edge, the same room under them');
  assert.equal(v(`${ROOMED} > .reply-acts`, 'width'), 'max-content', 'no wider than the buttons, so they leave the time line next to them uncovered');
  assert.equal(v(`${ROOMED} > .reply-acts`, 'gap'), '0', 'the buttons next to each other');
  assert.ok(!ROOM.includes('[data-acts-room="in-turn"] > .reply-acts'), 'in-turn the buttons go up 3px into the words\' line with the time line, which nothing floats beside');
  assert.equal(v(`${ROOMED} > .reply-acts > .reply-act`, 'width'), '24px');
  assert.equal(v(`${ROOMED} > .reply-acts > .reply-act`, 'height'), 'min(var(--acts-height), 24px)', '24 by 24, or 24 by 20 in-turn');
  assert.equal(v(`${ROOMED} > .reply-acts > .reply-act .codicon`, 'font-size'), '16px');
  const user = px(v(`${CC}[data-acts-room="turn-end"] + .msg.user`, 'margin-top'));
  assert.equal(3 + 24 + user, 37, 'turn-end: your message\'s box 37px under the words, as on the panel');
  const dayUser = px(v(`${CC}[data-acts-room="turn-end"] + .msg.user:has(> .day-line:first-child)`, 'margin-top'));
  const dayTop = /margin: (\d+)px 0 \d+px;/.exec(rule(CSS, '.day-line'));
  assert.ok(dayTop, 'chat.css\'s room over the date line');
  assert.equal(dayUser + Number(dayTop[1]), 8, 'a new day: its date line 8px under the row, as the panel puts the date between the turns');
  const switchTop = px(v(`${ROOMED}[data-acts-line]`, '--line-room'));
  assert.match(PAGE, /const line = !!rooms\[i\] && !!n\.nextElementSibling && n\.nextElementSibling\.classList\.contains\('switch-line'\);/, 'marked where the switch line comes right after it');
  assert.equal(-3 + 20 + 3 + switchTop, 22, 'in-turn: the switch line 22px under the words, as on the panel');
  assert.equal(3 + 24 + 5 + switchTop, 34, 'last-later: the switch line 34px under the words, as on the panel');

  for (const [sel] of rules(ROOM)) {
    if (sel.startsWith('@property')) continue;
    for (const one of sel.replace(/:is\(\[data-acts-room\], \.last-reply\)/g, '[data-acts-room]').split(',')) {
      assert.ok(one.trim().startsWith(`${CC}[data-acts-room`), `${one.trim()}: a Claude Code or OpenCode reply's room`);
      assert.doesNotMatch(one, /:hover|:focus|\.on\b|reply-mark/, `${one.trim()}: the same room at rest, under the pointer, with the focus and bookmarked`);
    }
  }
});

test('the row under a reply keeps its place whether or not Copy and Bookmark show', () => {
  const shown = rule(CSS, 'body[data-agent] .msg.reply.last-reply > .reply-acts > .reply-act,\n'
    + 'body[data-agent] .msg.reply:is(:hover, :focus-within) > .reply-acts > .reply-act,\n'
    + 'body[data-agent] .msg.reply > .reply-acts:has(> .reply-mark.on) > .reply-act');
  assert.ok(shown, 'the rule that shows them under the pointer, with the focus and bookmarked');
  assert.deepEqual(shown.split(';').map((d) => d.trim()).filter(Boolean), ['opacity: 1'], 'it only shows them');
  assert.deepEqual(rule(CSS, 'body[data-agent] .msg.reply > .reply-acts > .reply-act').split(';').map((d) => d.trim()).filter(Boolean),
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

test('a turn you stopped keeps Copy and Bookmark under its reply, its Interrupted row not ending the replies before it', () => {
  const marks = PAGE.slice(PAGE.indexOf('  function markLines() {'));
  assert.match(marks, /const ends = \(c, n\) => \(c\.contains\('tl'\) && \(AGENT === 'Codex' \? shown\(n\) : !c\.contains\('interrupted-row'\)\)\) \|\| \(c\.contains\('msg'\) && c\.contains\('user'\) && !c\.contains\('queued-msg'\)\);/,
    'the Interrupted row is no step that ends the replies before it');
  assert.equal((marks.slice(0, marks.indexOf('\n  }\n')).match(/ends: ends\(c, n\)/g) || []).length, 2, 'the last-reply marks and the reply rooms use the same rule');
  assert.match(PAGE, /if \(NEW_LOOK && item\.reason === 'aborted'\) \{ const stopped = figuresHost\(item\); if \(stopped\) replyActions\(stopped\); \}/,
    'the stopped turn\'s reply gets its Copy and Bookmark row');
});
