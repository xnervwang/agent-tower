// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows of a Claude Code or OpenCode page's command menu across the list, as the Claude Code panel's new look lays out
 * its own (media/claude-command-rows.css): 5px in from the list's left edge with 7px of padding at each end, so Effort's
 * slider ends 7px from its row's right edge; with only the slash typed, a thin bar 14px wide whose room is kept and the
 * rows running on up to it, 551px wide in a menu 572px wide; once words follow the slash, a bar 9px wide only while
 * the list overflows and each row ending 5px from the list's edge or the bar. A Codex page keeps its own rows.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare, topLevel } = require('./css-rules');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-command-rows.css'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const RULES = rulesOf(SHEET);

const MENU = 'body:not([data-agent="Codex"]) #menu[data-kind="slash"]';
const WORDS = `${MENU}:not([data-words=""])`;
const ROW = `${MENU} .menu-item`;
const BAR = `${MENU}::-webkit-scrollbar`;
const THUMB = `${MENU}::-webkit-scrollbar-thumb`;

/* The value of declaration `v` in px, its var() taken from `vars` (their fallback when not there) and a calc() of a
   sum worked out; NaN when it does not come to a length. */
function px(v, vars) {
  let s = String(v);
  for (let i = 0; i < 8 && /var\(/.test(s); i++) {
    s = s.replace(/var\((--[\w-]+)(?:,\s*([^()]*))?\)/g, (_, name, fb) => (name in vars ? vars[name] : (fb !== undefined ? fb : 'NaN')));
  }
  s = s.trim().replace(/^calc\((.*)\)$/, '$1');
  return s.split('+').reduce((sum, part) => {
    const m = /^\s*(-?\d*\.?\d+)px\s*$/.exec(part);
    return m ? sum + Number(m[1]) : NaN;
  }, 0);
}

/* The custom properties of the menu, with or without words after the slash. */
function varsOf(words) {
  const pick = (d) => Object.fromEntries(Object.entries(d).filter(([k]) => k.startsWith('--')));
  return { ...pick(of(RULES, MENU)), ...(words ? pick(of(RULES, WORDS)) : {}) };
}
/* The menu's scrollbar-gutter, with or without words. */
const gutterOf = (words) => (words && of(RULES, WORDS)['scrollbar-gutter']) || of(RULES, MENU)['scrollbar-gutter'];

/* How a row lies in a menu `width` px wide (its outer box) with the 1px border chat.css gives it: its left and right
   margins, the room the bar takes, the row's width and where what it shows at its right ends. */
function layout(width, { words, overflows }) {
  const vars = varsOf(words);
  const border = px(/^(\d+px) solid /.exec(of(rulesOf(CHAT_CSS), '#menu').border)[1], {});
  const [left, right] = topLevel(of(RULES, ROW)['margin-inline'].replace(/ (?=var)/g, ',')).map((m) => px(m.trim(), vars));
  const bar = px(of(RULES, BAR).width, vars);
  const room = gutterOf(words) === 'stable' || overflows ? bar : 0;
  const pad = px(of(RULES, ROW)['padding-inline'], vars);
  return { left, right, bar, room, pad, row: width - 2 * border - room - left - right };
}

test('the sheet loads after chat.css, whose rules for a row\'s ends it replaces', () => {
  assert.ok(at('claude-command-rows.css') > at('chat.css'), 'the page loads claude-command-rows.css after chat.css');
  /* chat.css's rows of every menu, and of the / and @ lists on a Claude Code or OpenCode page. */
  for (const theirs of ['.menu-item', 'body:not([data-agent="Codex"]) #menu:is([data-kind="slash"], [data-kind="at"]) .menu-item']) {
    assert.ok(compare(specificity(ROW), specificity(theirs)) >= 0, `${ROW} is at least as specific as ${theirs}`);
  }
});

test('every rule is for the command menu of a Claude Code or OpenCode page, none for a Codex page or the @ list', () => {
  const heads = [...SHEET.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((h) => !h.startsWith('@'));
  assert.ok(heads.length >= 6, heads.join('\n'));
  for (const h of heads) for (const sel of topLevel(h)) assert.ok(sel.trim().startsWith(MENU), sel);
  assert.doesNotMatch(SHEET.replace(/\/\*[\s\S]*?\*\//g, ''), /data-kind="at"/);
});

test('the panel\'s inset and padding: each row 5px in from the list\'s left edge, 7px of padding at each end', () => {
  const vars = varsOf(false);
  assert.equal(px(vars['--inset'], vars), 5, "the panel's --inset of its menus");
  assert.equal(of(RULES, ROW)['margin-inline'], 'var(--inset) var(--row-end, 0px)');
  assert.equal(of(RULES, ROW)['padding-inline'], '7px');
  /* What a row shows at its right (Effort's slider, chat.css margin-left: auto) ends at its padding. */
  assert.match(CHAT_CSS, /\.menu-item\.menu-effort \.model-effort-steps \{\s*flex: none;\s*margin-left: auto;\s*\}/);
});

test('only the slash typed: a bar 14px wide whose room is kept, the rows running on up to it, 551px in a menu 572px wide', () => {
  const l = layout(572, { words: false, overflows: true });
  assert.deepEqual({ left: l.left, right: l.right, bar: l.bar, room: l.room, pad: l.pad, row: l.row }, { left: 5, right: 0, bar: 14, room: 14, pad: 7, row: 551 });
  assert.equal(gutterOf(false), 'stable');
  /* Its room is the same while the list is short enough not to scroll. */
  assert.equal(layout(572, { words: false, overflows: false }).row, 551);
});

test('words after the slash: a bar 9px wide only while the list overflows, each row ending 5px from the list or the bar', () => {
  assert.equal(gutterOf(true), 'auto');
  const many = layout(572, { words: true, overflows: true });
  assert.deepEqual({ left: many.left, right: many.right, bar: many.bar, room: many.room, row: many.row }, { left: 5, right: 5, bar: 9, room: 9, row: 551 });
  const few = layout(572, { words: true, overflows: false });
  assert.deepEqual({ left: few.left, right: few.right, room: few.room, row: few.row }, { left: 5, right: 5, room: 0, row: 560 });
});

test('the bar\'s thumb: 2px in from the bar\'s ends and right edge, 2px and the reach from its left, so 4px wide either way', () => {
  const t = of(RULES, THUMB);
  assert.equal(t['min-height'], '24px');
  assert.equal(t.border, '2px solid transparent');
  assert.equal(t['background-clip'], 'padding-box');
  assert.equal(t['border-left-width'], 'calc(2px + var(--bar-reach, 0px))');
  assert.equal(t['border-radius'], 'calc(4px + var(--bar-reach, 0px)) 4px 4px calc(4px + var(--bar-reach, 0px)) / 4px');
  for (const words of [false, true]) {
    const vars = varsOf(words);
    assert.equal(px(of(RULES, BAR).width, vars) - px(t['border-left-width'], vars) - 2, 4, `the thumb is 4px wide ${words ? 'with' : 'without'} words`);
  }
  assert.equal(of(RULES, `${MENU}::-webkit-scrollbar-track`)['margin-block'], '8px');
  /* VS Code's standard scrollbar-color on the page would draw its own bar in place of this one. */
  assert.equal(of(RULES, MENU)['scrollbar-color'], 'auto');
});

test('with the system\'s forced colours the thumb is in the text colour, as the panel\'s', () => {
  const m = /@media \(forced-colors: active\) \{([\s\S]*?)\n\}/.exec(SHEET);
  assert.ok(m, 'a forced-colours block');
  const inner = of(rulesOf(m[1]), THUMB);
  assert.deepEqual({ bg: inner['background-color'], edge: inner['border-color'] }, { bg: 'CanvasText', edge: 'Canvas' });
});

test('the page puts the words after the slash on the command menu as data-words, empty with only the slash', () => {
  assert.match(PAGE, /const words = menu\.kind === 'slash' \? String\(menu\.token\.query \|\| ''\) : '';/);
  assert.match(PAGE, /menuEl\.dataset\.words = words;\s*\n[^\n]*\n\s*menuEl\.dataset\.kind = menu\.kind;/);
});
