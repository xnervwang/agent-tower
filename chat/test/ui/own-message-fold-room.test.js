// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Show more and Show less of a long message of yours take no row of their own on any agent's page
 * (media/claude-own-message.css, chat.js foldButton): folded, Show more lies over the right end of the last line that
 * shows, which fades out, clear of the line above however much of that line the fold cuts; opened, Show less lies at
 * the end of the message's last line, which keeps room for it, so that the box ends where the words end. Where no line
 * fades under it (a high contrast theme, a fold that hides only blank lines) Show more keeps a row of its own. The
 * window step own-message-fold-room measures the same on each page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const OWN_CSS = fs.readFileSync(path.join(MEDIA, 'claude-own-message.css'), 'utf8');
const OWN = rulesOf(OWN_CSS);
const CHAT_CSS = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8');
const CHAT = rulesOf(CHAT_CSS);
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');

const P = 'body[data-agent] .msg.user';
const px = (v) => { const m = /^(-?[\d.]+)px$/.exec(String(v || '').trim()); return m ? Number(m[1]) : NaN; };
/* A shorthand's values, split at the spaces outside brackets. */
const parts = (v) => { const out = []; let depth = 0, cur = ''; for (const ch of String(v)) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ' ' && !depth) { if (cur) out.push(cur); cur = ''; } else cur += ch; } return cur ? [...out, cur] : out; };
/* The px a `calc(<n>px + var(--fold-line))` or `calc(var(--fold-line) + <n>px)` adds to a line. */
const plusLine = (v) => {
  const m = /^calc\(var\(--fold-line\) \+ ([\d.]+)px\)$/.exec(v) || /^calc\((-?[\d.]+)px - var\(--fold-line\)\)$/.exec(v);
  return m ? Number(m[1]) : NaN;
};
/* The line height of a message at the chat's 13px, and how much taller the time's box makes its first line at most,
   which is what a fold to whole lines cuts off its last one. */
const LINE = 19.5;
const CUT = 2;

test('the line height Show more and Show less are sized by is the message box\'s, worked out where the box sets it', () => {
  assert.match(OWN_CSS, /@property --fold-line \{\n\s*syntax: "<length>";\n\s*inherits: true;\n\s*initial-value: 19\.5px;\n\}/);
  assert.equal(of(OWN, `${P} .user-box`)['--fold-line'], '1lh');
  const both = of(OWN, `${P} .fold-more`);
  assert.equal(both['min-height'], 'calc(var(--fold-line) + 1.5px)');
  assert.equal(of(OWN, `${P} .fold-less`)['min-height'], 'calc(var(--fold-line) + 1.5px)');
  assert.equal(both['box-sizing'], 'border-box');
});

test('folded, Show more lies over the end of the last line that shows, clear of the line above, inside the box\'s room', () => {
  const more = of(OWN, `${P} .fold-more`);
  assert.equal(more.position, 'absolute');
  assert.equal(more.margin, '0');
  assert.equal(more.right, '-3px', '3px into the padding at the box\'s right');
  const bottom = -px(more.bottom);
  const height = LINE + plusLine(more['min-height']);
  const pad = of(OWN, `${P} .user-box`).padding.split(' ').map(px);
  /* Its bottom in the padding under the text; its top below the top of the last line, even when the fold cuts that line. */
  assert.ok(bottom > 0 && bottom < pad[2], `its bottom ${bottom}px into the ${pad[2]}px of padding under the text`);
  const top = bottom - height;
  assert.ok(top >= -(LINE - CUT) + 0.5, `its top ${-top}px above the fold's bottom, below the top of a last line cut by ${CUT}px`);
  assert.ok((top + bottom) / 2 < 0 && (top + bottom) / 2 > -LINE, 'its middle on that line');
  /* It is positioned against the fold it sits in. */
  assert.equal(of(CHAT, '.msg.user .fold').position, 'relative');
  assert.match(PAGE, /fold\.append\(entry\.clip, entry\.more\);/, 'Show more is in the fold, after the words it lies over');
});

test('opened, Show less is pulled up onto the message\'s last line and the box ends where the words end', () => {
  const less = of(OWN, `${P} .fold-less`);
  assert.equal(less.position, 'static');
  const m = parts(less.margin);
  assert.equal(m.length, 4);
  const [up, right, down, left] = m;
  assert.equal(left, 'auto', 'at the box\'s right');
  assert.equal(right, '-3px');
  const height = LINE + plusLine(less['min-height']);
  /* What it adds to the box: its height between its two margins, nothing. */
  assert.equal(plusLine(up) - LINE + height + px(down), 0, `${up} + ${height}px + ${down}`);
  const top = plusLine(up) - LINE;
  assert.ok(top >= -LINE && top < 0, `its top ${-top}px above the bottom of the text, within the last line`);
  /* Held to the box's bottom while the text scrolls under it. */
  assert.deepEqual(of(OWN, `${P} .user-box > .fold-less`), { position: 'sticky', bottom: '-3px' });
  assert.ok(compare(specificity(`${P} .user-box > .fold-less`), specificity(`${P} .fold-less`)) > 0, 'which wins over the static one');
});

test('opened, the last line keeps room for Show less and its fade, so that it covers none of the words', () => {
  const sel = `${P} .user-box:has(> .fold-less:not([hidden])) .bubble::after`;
  const room = of(OWN, sel);
  assert.equal(room.content, '"Show less" / ""', 'its words, with nothing for a screen reader to read');
  assert.match(PAGE, /entry\.less = foldButton\(entry, 'fold-less', 'Show less'\);/, 'the words of the button it keeps room for');
  for (const [k, v] of [['display', 'inline-block'], ['height', '0'], ['overflow', 'hidden'], ['visibility', 'hidden'], ['white-space', 'nowrap'], ['vertical-align', 'baseline']]) {
    assert.equal(room[k], v, `${k}: ${v}`);
  }
  const less = of(OWN, `${P} .fold-less`);
  assert.equal(room['font-size'], of(OWN, `${P} .fold-more`)['font-size'], 'its words in the button\'s size');
  assert.equal(room['font-weight'], of(OWN, `${P} .fold-more`)['font-weight']);
  /* The rest of the button: its padding, the gap and the caret with its 1px either side, less the 3px it sits out. */
  const caret = of(OWN, `${P} .fold-less > .fold-caret`);
  const m = /^calc\((.+) \+ ([\d.]+)px\)$/.exec(room['padding-left']);
  assert.ok(m, room['padding-left']);
  assert.equal(m[1], caret.width, 'the caret\'s width');
  const pad = of(OWN, `${P} .fold-more`).padding.split(' ').map(px);
  const rest = pad[1] + pad[3] + px(of(OWN, `${P} .fold-more`).gap) + 2 * px(caret.margin.split(' ')[1]) + px(parts(less.margin)[1]);
  const fade = Number(m[2]) - rest;
  const shadow = of(OWN, `body:not(.vscode-high-contrast)[data-agent] .msg.user .fold-less`)['box-shadow'];
  const reach = Math.max(...[...shadow.matchAll(/-(\d+)px 0 (\d+)px var\(--own-bg\)/g)].map((x) => Number(x[1])));
  assert.ok(fade >= reach, `${fade}px of the words' end kept clear of the button, the fade's ${reach}px in it`);
});

test('folded, a box that fits its text is at least as wide as Show more, which adds no row to it', () => {
  const room = of(OWN, `${P} .fold:has(> .fold-clip.folded)::after`);
  assert.equal(room.content, '"Show more" / ""');
  assert.match(PAGE, /entry\.more = foldButton\(entry, 'fold-more', 'Show more'\);/);
  for (const [k, v] of [['display', 'block'], ['height', '0'], ['visibility', 'hidden'], ['white-space', 'nowrap'], ['pointer-events', 'none']]) assert.equal(room[k], v, `${k}: ${v}`);
  assert.equal(room.overflow, undefined, 'with no overflow set, the button\'s text still widens a box that fits its text');
  assert.equal(room['font-size'], of(OWN, `${P} .fold-more`)['font-size']);
  const caret = of(OWN, `${P} .fold-more > .fold-caret`);
  const pad = of(OWN, `${P} .fold-more`).padding.split(' ').map(px);
  const more = of(OWN, `${P} .fold-more`);
  assert.equal(room['padding-left'], `calc(${caret.width} + ${pad[1] + pad[3] + px(more.gap) + 2 * px(caret.margin.split(' ')[1]) + px(more.right)}px)`,
    'the rest of the button\'s width, less what it sits out at the right');
  /* The box it widens is the fit-content one. */
  assert.match(CHAT_CSS, /#log \.msg\.user\.peer \.user-box \{[^}]*width: fit-content;/);
});

test('the words beside either button fade out under two shadows of its fill, outside a high contrast theme', () => {
  for (const b of ['fold-more', 'fold-less']) {
    const d = of(OWN, `body:not(.vscode-high-contrast)[data-agent] .msg.user .${b}`);
    assert.equal(d['box-shadow'], 'inset 0 0 0 1px transparent, -8px 0 6px var(--own-bg), -20px 0 12px var(--own-bg)', b);
    assert.equal(d['clip-path'], 'inset(0 0 0 -40px)', b);
  }
});

test('where no line fades under it Show more keeps a row of its own under the words', () => {
  for (const sel of [`${P} .fold-clip.all-shown + .fold-more`, 'body.vscode-high-contrast[data-agent] .msg.user .fold-more']) {
    const d = of(OWN, sel);
    assert.equal(d.position, 'static', sel);
    assert.equal(d.margin, '-1px -3px -3px auto', sel);
    assert.equal(d['min-height'], 'max(24px, calc(var(--vscode-chat-font-size, 13px) * 1.5 + 3px))', sel);
    assert.ok(compare(specificity(sel), specificity(`${P} .fold-more`)) > 0, `${sel} wins over the rule that lays it on the line`);
  }
  /* Neither an all-shown fold nor a high contrast theme fades its lines. */
  assert.equal(of(CHAT, 'body .msg.user .fold-clip.folded.all-shown')['mask-image'], 'none');
  assert.equal(of(OWN, 'body.vscode-high-contrast[data-agent] .msg.user .fold-clip.folded')['mask-image'], 'none');
  assert.match(PAGE, /entry\.clip\.classList\.toggle\('all-shown', /);
});

test('chat.css keeps no rule that puts Show more on a row of its own on every page', () => {
  assert.equal(CHAT.some((r) => r.selector === 'body .msg.user .fold-more'), false);
  assert.equal(of(CHAT, '.msg.user .fold-more').position, 'absolute');
});
