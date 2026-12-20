// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of Copy and Bookmark under a reply of a Claude Code or OpenCode page (media/chat.js replyActions, replyRooms
 * and markLines, media/claude-reply-room.css): each block of a reply has them, at the right end of its time line's row,
 * the line starting at the words' edge and ending 6px before the buttons. A reply that ends its turn keeps the room the
 * Claude Code panel's new look keeps for their row: under the last reply, a row 24px high 3px below the words (last;
 * last-later with 5px under the row when a row follows) and before your next message (turn-end, its box 37px under the
 * words, its date line 8px under the row on a new day); a row 20px high 3px into the words' line when another row of
 * its turn follows (in-turn, the model switch line 22px under the words); the buttons 24px wide, as high as the row up
 * to 24px, their icons 16px. The row keeps its place at rest, so that the pointer, the focus or a bookmark shows Copy
 * and Bookmark without moving anything; a Codex page keeps chat.css's room.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const { at } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const MEDIA = path.join(ROOT, 'media');
const read = (name) => fs.readFileSync(path.join(MEDIA, name), 'utf8');
const PAGE = chatText.script();
const CSS = chatText.style();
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
const CC = 'body[data-look="panel"] .msg.reply.tl';

test('replyRooms sizes the Copy and Bookmark row of each reply that ends its turn by what follows the reply', () => {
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

test('a Claude Code or OpenCode page gives each block of a reply Copy and Bookmark, and marks the room only on a reply that ends its turn', () => {
  assert.match(PAGE, /const blockActions = hook\('blockActions'\);\n\s*if \(blockActions\) blockActions\(entry, item\);/, 'each block of a reply, as it is filled');
  assert.match(PAGE, /function blockActions\(entry, item\) \{\n\s*if \(item\.kind === 'text'\) replyActions\(entry\);/, "the panel look's hook");
  assert.match(PAGE, /function replyActions\(host, tail\) \{\n\s*if \(tail\) host\.el\.classList\.add\('turn-tail'\);/, 'a reply that ends its turn gets the turn-tail class');
  assert.match(PAGE, /if \(entry\.row\) \{ entry\.row\.remove\(\); entry\.row = null; \}\n\s*replyActions\(host, true\);/, 'the reply with the turn\'s figures ends its turn');
  const from = PAGE.indexOf('  function markLines() {');
  const body = PAGE.slice(from, PAGE.indexOf('\n  function showStaged(', from));
  const at = body.indexOf("if (LOOK === 'panel') {");
  assert.ok(at >= 0, 'the Claude Code and OpenCode branch of markLines');
  const branch = body.slice(at);
  assert.match(branch, /const rooms = P\.replyRooms\(kids\.map\(/);
  assert.match(branch, /acts: reply && c\.contains\('turn-tail'\) && !!n\.querySelector\(':scope > \.reply-acts'\)/, 'the other blocks keep their time line\'s row');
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
  /* Every block of a reply, its time line's row. */
  const ROW = `${CC}:not(.remark)`;
  const v = (sel, prop) => value(ROOM, sel, prop);
  assert.equal(v(ROW, '--acts-height'), '20px', 'a block\'s row as high as chat.css\'s time line under it');
  assert.equal(v(ROW, '--acts-below'), '0px');
  assert.equal(v(ROW, '--meta-end'), '54px', 'the time line ends 6px before the two 24px buttons at the row\'s right end');
  assert.equal(v(`${ROW} > .meta`, 'margin-right'), 'var(--meta-end)', 'the time line is not under the buttons');
  assert.ok(ROOM.indexOf(`\n${ROW} {`) < ROOM.indexOf(`\n${KEPT} {`), 'the rule for a reply that ends its turn, as specific, comes later and so sets that reply\'s row');
  assert.equal(v(KEPT, 'padding-bottom'), '0', 'the room ends with the row and what is under it');
  assert.equal(v(KEPT, '--acts-height'), 'max(24px, 1.2em)', 'a row 24px high, as the panel\'s --actions-height');
  assert.equal(v(KEPT, '--acts-gap'), '3px');
  assert.equal(v(KEPT, '--acts-below'), '0px');
  assert.match(ROOM, /@property --acts-height \{\n  syntax: '<length>';\n  inherits: true;\n  initial-value: 24px;\n\}/,
    'a registered length, so that the reply resolves max(24px, 1.2em) and the time line in its smaller type inherits that height');
  assert.equal(v(`${CC}[data-acts-room="last-later"]`, '--acts-below'), '5px', 'the last reply with a row after it: 5px under the row');
  assert.equal(v(`${CC}[data-acts-room="in-turn"]`, '--acts-height'), 'max(20px, 1.2em)', 'in-turn: 20px high');
  assert.equal(v(`${CC}[data-acts-room="in-turn"]`, '--acts-gap'), '-3px', 'in-turn: 3px into the words\' line');
  assert.equal(v(`${CC}[data-acts-room="in-turn"]`, '--acts-below'), '3px');
  assert.equal(v(`${ROW} > .reply-acts`, 'height'), 'var(--acts-height)');
  assert.equal(v(`${KEPT} > .meta`, 'height'), 'var(--acts-height)', 'the time line is the row: as high as it');
  assert.equal(v(`${KEPT} > .meta`, 'line-height'), 'var(--acts-height)');
  assert.equal(v(`${KEPT} > .meta`, 'margin'), 'var(--acts-gap) var(--meta-end) calc(var(--acts-below) + var(--line-room, 0px)) 0',
    'the time line sits in the row\'s place under the words, with the room under it, and stops short of the buttons');
  assert.ok(!rules(ROOM).some(([sel, d]) => /> \.meta$/.test(sel) && /padding-left/.test(d)), 'the time line starts at the words\' edge, as every other row\'s time');
  assert.equal(v(`${ROW} > .reply-acts`, 'margin'), 'calc(-1 * var(--acts-height) - var(--acts-below) - var(--line-room, 0px)) 0 calc(var(--acts-below) + var(--line-room, 0px)) auto',
    'the buttons pulled up onto the time line\'s row, at its right end, with the same room under them');
  assert.equal(v(`${ROW} > .reply-acts`, 'width'), 'max-content', 'no wider than the buttons');
  assert.equal(v(`${ROW} > .reply-acts`, 'gap'), '0', 'the buttons next to each other');
  assert.equal(v(`${CC}.remark > .reply-acts`, 'display'), 'none', 'a remark, whose line is before its words, has none');
  assert.ok(!ROOM.includes('[data-acts-room="in-turn"] > .reply-acts'), 'in-turn the buttons go up 3px into the words\' line with the time line, which nothing floats beside');
  assert.equal(v(`${ROW} > .reply-acts > .reply-act`, 'width'), '24px');
  assert.equal(v(`${ROW} > .reply-acts > .reply-act`, 'height'), 'min(var(--acts-height), 24px)', '24 by 24, or 24 by 20 in-turn and on a block\'s row');
  assert.equal(v(`${ROW} > .reply-acts > .reply-act .codicon`, 'font-size'), '16px');
  const user = px(v(`${CC}[data-acts-room="turn-end"] + .msg.user`, 'margin-top'));
  assert.equal(3 + 24 + user, 37, 'turn-end: your message\'s box 37px under the words, as on the panel');
  const dayUser = px(v(`${CC}[data-acts-room="turn-end"] + .msg.user:has(> .day-line:first-child)`, 'margin-top'));
  const dayTop = /margin: (\d+)px 0 \d+px;/.exec(rule(CSS, '.day-line'));
  assert.ok(dayTop, 'chat.css\'s room over the date line');
  assert.equal(dayUser + Number(dayTop[1]), 8, 'a new day: its date line 8px under the row, as the panel puts the date between the turns');
  const switchTop = px(v(`${ROOMED}[data-acts-line]`, '--line-room'));
  assert.match(PAGE, /const line = !!rooms\[i\] && !!kids\[i \+ 1\] && kids\[i \+ 1\]\.classList\.contains\('switch-line'\);/, 'marked where the switch line comes right after it, in a block or not');
  assert.equal(-3 + 20 + 3 + switchTop, 22, 'in-turn: the switch line 22px under the words, as on the panel');
  assert.equal(3 + 24 + 5 + switchTop, 34, 'last-later: the switch line 34px under the words, as on the panel');

  for (const [sel] of rules(ROOM)) {
    if (sel.startsWith('@property')) continue;
    for (const one of sel.replace(/:is\(\[data-acts-room\], \.last-reply\)/g, '[data-acts-room]').split(',')) {
      assert.ok([`${CC}[data-acts-room`, `${CC}:not(.remark)`, `${CC}.remark`, `${CC}.tl:not(.remark)`].some((x) => one.trim().startsWith(x)), `${one.trim()}: a Claude Code or OpenCode reply's row`);
      assert.doesNotMatch(one, /:hover|:focus|\.on\b|reply-mark/, `${one.trim()}: the same room at rest, under the pointer, with the focus and bookmarked`);
    }
  }
});

test('in a log under 230px the buttons take a row of their own under the line, which has the whole width', () => {
  const m = /\n@container \(max-width: 229px\) \{\n([\s\S]*?)\n\}\n/.exec(ROOM);
  assert.ok(m, 'a rule for a narrow log');
  const inner = m[1];
  const NARROW = `${CC}.tl:not(.remark)`;
  assert.equal(value(inner, NARROW, '--meta-end'), '0px', 'the line has the whole row');
  assert.equal(value(inner, `${NARROW} > .meta`, 'margin-bottom'), '0', 'the room under the reply moves below the buttons');
  assert.equal(value(inner, `${NARROW} > .reply-acts`, 'margin-top'), '0', 'the buttons not drawn back up onto the line');
  assert.equal(value(inner, `${NARROW} > .reply-acts > .reply-act`, 'margin-block'), '0', 'nor a pixel into its box');
  assert.ok(ROOM.indexOf('@container (max-width: 229px)') > ROOM.lastIndexOf('--line-room: 2px;'), 'after the other rules of the sheet');
  assert.match(chatText.style(), /#log \{\n  scrollbar-color: auto;\n  container-type: inline-size;\n\}/, 'the log is the container the query measures');
});

test('the row under a reply keeps its place whether or not Copy and Bookmark show', () => {
  const shown = rule(CSS, 'body[data-look="codex"] .msg.reply.last-reply > .reply-acts > .reply-act,\n'
    + 'body[data-agent][data-look="panel"] .msg.reply.last-reply.turn-tail > .reply-acts > .reply-act,\n'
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
  assert.match(PAGE.slice(PAGE.indexOf('  function markLines() {')), /if \(LOOK === 'panel'\) \{[\s\S]*?P\.replyRooms\(/, 'marked on a Claude Code or OpenCode page, not a Codex one');
});

test('a turn you stopped keeps Copy and Bookmark under its reply, its Interrupted row not ending the replies before it', () => {
  const marks = PAGE.slice(PAGE.indexOf('  function markLines() {'));
  assert.match(marks, /const ends = \(c, n\) => \(c\.contains\('tl'\) && \(LOOK === 'codex' \? shown\(n\) : !c\.contains\('interrupted-row'\)\)\) \|\| \(c\.contains\('msg'\) && c\.contains\('user'\) && !c\.contains\('queued-msg'\)\);/,
    'the Interrupted row is no step that ends the replies before it');
  assert.equal((marks.slice(0, marks.indexOf('\n  }\n')).match(/ends: ends\(c, n\)/g) || []).length, 2, 'the last-reply marks and the reply rooms use the same rule');
  assert.match(PAGE, /if \(NEW_LOOK && item\.reason === 'aborted'\) \{ const stopped = figuresHost\(item\); if \(stopped\) replyActions\(stopped, true\); \}/,
    'the stopped turn\'s reply gets its Copy and Bookmark row');
});
