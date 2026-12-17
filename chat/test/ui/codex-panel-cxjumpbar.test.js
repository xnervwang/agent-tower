// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rail on the right of a Codex page (top, previous, the list's handle, next, bottom; media/chat.css, with the
 * Codex page's rules in media/codex-chrome.css): it sits beside the log's scrollbar, not over it, as Codex Plus places
 * its own on Codex's page, so the scrollbar keeps its column at the page's right edge; the log's column ends 44px short
 * of the scrollbar while the rail can show, 54px from the page's right edge with the 10px scrollbar, as Codex's column
 * does beside Codex Plus's rail, and the pinned message and an open request follow that padding. A Claude Code or
 * OpenCode page keeps its rail and column as they were. The handle stays as tall as Codex Plus's (60px inside a 1px
 * border), the other buttons 26px. The window step cx-jumpbar-rail measures the same on a page 346px wide.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CSS = read('media', 'chat.css');
const CHROME = read('media', 'codex-chrome.css');
const ROWS = read('media', 'claude-row-look.css');

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of every top-level rule whose selector list is `sel`, one after the other, or null. */
function rule(css, sel) {
  const all = [...String(css || '').matchAll(new RegExp(`(?:^|\\n)${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
  return all.length ? all.join('') : null;
}
/* The value of `prop` among the declarations `body`, the last one where it is declared again, or null. */
function value(body, prop) {
  const all = body ? [...body.matchAll(new RegExp(`(?:^|[\\s;])${quoted(prop)}:\\s*([^;\\n]+);`, 'g'))] : [];
  return all.length ? all[all.length - 1][1].trim() : null;
}
const px = (v, nth = 0) => { const parts = String(v || '').split(/\s+/); const m = /^(-?\d+(?:\.\d+)?)px$/.exec(parts[nth] || ''); return m ? Number(m[1]) : NaN; };

const SB = 10;
const RAIL_W = px(value(rule(CSS, '.rail-btn'), 'width'));

test("the rail's buttons are as Codex Plus's: 27px wide, 26px tall, the handle 62px", () => {
  const btn = rule(CSS, '.rail-btn');
  assert.equal(value(btn, 'box-sizing'), 'border-box');
  assert.equal(RAIL_W, 27, 'its 26px and the 1px border on its left');
  assert.equal(px(value(btn, 'height')), 26, '24px inside a 1px border');
  assert.equal(px(value(rule(CSS, '#navBtn'), 'height')), 62, 'the handle: 60px inside a 1px border, taller than the rest');
  assert.equal(px(value(rule(CSS, '#rail'), '--rail-h')), 4 * 26 + 62);
});

test("on a Codex page the rail's right edge is at the scrollbar's left, so the scrollbar keeps its column", () => {
  assert.equal(value(rule(CSS, '#rail'), 'right'), '0', 'chat.css keeps the rail at the right edge for the other pages');
  assert.equal(value(rule(CHROME, 'body[data-agent="Codex"] #rail'), 'right'), 'var(--sb, 0px)');
});

test("a Codex page's column ends 54px short of the page's right edge while the rail can show, 17px clear of the rail", () => {
  const room = px(value(rule(CHROME, 'body[data-agent="Codex"]'), '--cx-rail-room'));
  assert.equal(value(rule(CHROME, 'body[data-agent="Codex"] #log'), 'padding-right'), 'var(--cx-rail-room)');
  assert.equal(room + SB, 54, "as Codex's column beside Codex Plus's rail ends");
  assert.equal(room - RAIL_W, 17, "the rail's left edge 17px past the column's end");
  /* A page 346px wide: the column 276px, as Codex's. */
  const side = px(value(rule(CSS, ':root'), '--page-side')) || 16;
  assert.equal(346 - SB - room - side, 276);
  assert.equal(px(value(rule(CHROME, 'body[data-agent="Codex"][data-off~="conversationNavigation"]'), '--cx-rail-room')), 35,
    "with the rail off, chat.css's 35px");
});

test("a Codex page's pinned message and open request follow the log's right padding", () => {
  assert.equal(value(rule(CHROME, 'body[data-agent="Codex"] #pinned'), 'right'), 'calc(var(--cx-rail-room) + var(--sb, 0px))');
  assert.equal(value(rule(CHROME, 'body[data-agent="Codex"]'), '--ask-w'),
    'min(var(--dock), calc(100% + var(--cx-rail-room) - var(--page-side) + var(--sb, 0px)))',
    "as wide as the message box, giving back what the log's padding takes");
});

test('a Claude Code or OpenCode page keeps its rail and its column', () => {
  for (const sel of ['#rail', '#log', '#pinned']) {
    assert.ok(!new RegExp(`(?:^|\\n)[^{}\\n]*:not\\(\\[data-agent="Codex"\\]\\)[^{}\\n]*${quoted(sel)}[^{}\\n]*\\{[^}]*`).test(CHROME),
      `codex-chrome.css has no rule for ${sel} on the other pages`);
  }
  assert.ok(!/--cx-rail-room/.test(CSS + ROWS), 'nothing outside the Codex page reads the Codex padding');
  assert.equal(value(rule(ROWS, 'body:not([data-agent="Codex"])'), '--rail-room'), 'calc(35px + var(--sb, 0px))');
});
