// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows of a Claude Code or OpenCode page's list of files (the @ list), as the Claude Code panel's new look draws its
 * own (media/claude-file-rows.css): 5px over the first row and under the last; each row 26px high, 5px in from the
 * list's left edge with 7px of padding before the file's mark and 5px after the folder, corners of 4px; the mark in a
 * column 20px wide and the name 35px in from the row's left edge; the folder at 12/13 of the name's size in the
 * menu's quiet ink. With fewer than 17 rows each row ends 5px from the list's right edge, 716px wide in a list 728px
 * wide; from 17 rows on a bar 14px wide keeps its room and the rows run on up to it, 707px wide. The lit row is in the
 * strong ink, the letters typed are in the strong ink with a shadow rather than a bold face, and a high contrast theme
 * rings the lit row 2px inside its edge. A Codex page keeps its own rows.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare, topLevel } = require('./css-rules');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-file-rows.css'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const RULES = rulesOf(SHEET);
const CHAT = rulesOf(CHAT_CSS);

const PAGES = 'body:not([data-agent="Codex"])';
const LIST = `${PAGES} #menu[data-kind="at"]`;
const FEW = `${LIST}:not(:has(> :nth-child(17)))`;
const ROW = `${LIST} .menu-item`;
const MARK = `${ROW} > .codicon`;
const FOLDER = `${ROW} > .menu-desc`;
const MATCH = `${LIST} .menu-match`;
const LIT = `${PAGES}:not(.vscode-high-contrast) #menu[data-kind="at"] .menu-item.active`;
const LIGHT_LIT = 'body.vscode-light:not([data-agent="Codex"]) #menu[data-kind="at"] .menu-item.active';
const HC = 'body.vscode-high-contrast:not([data-agent="Codex"]) #menu[data-kind="at"]';
const BAR = `${LIST}::-webkit-scrollbar`;
const THUMB = `${LIST}::-webkit-scrollbar-thumb`;
const FONT = 13;

/* The value of declaration `v` in px at a font size of FONT px, its var() taken from `vars` (their fallback when not
   there), a max() of its parts and a calc() of sums, differences and products worked out; NaN when it does not come
   to a length. */
function px(v, vars = {}) {
  let s = String(v);
  for (let i = 0; i < 8 && /var\(/.test(s); i++) {
    s = s.replace(/var\((--[\w-]+)(?:,\s*([^()]*))?\)/g, (_, name, fb) => (name in vars ? vars[name] : (fb !== undefined ? fb : 'NaN')));
  }
  const len = (t) => {
    t = t.trim().replace(/^calc\((.*)\)$/, '$1');
    const max = /^max\((.*)\)$/.exec(t);
    if (max) return Math.max(...topLevel(max[1]).map(len));
    let sum = 0;
    for (const term of t.replace(/\s-\s/g, ' + -').split(' + ')) {
      const m = /^\s*(-?\d*\.?\d+)(px|em)?(?:\s*\*\s*(\d*\.?\d+))?(?:\s*\/\s*(\d*\.?\d+))?\s*$/.exec(term);
      if (!m) return NaN;
      sum += Number(m[1]) * (m[2] === 'em' ? FONT : 1) * (m[3] ? Number(m[3]) : 1) / (m[4] ? Number(m[4]) : 1);
    }
    return sum;
  };
  return len(s);
}
/* The sheet's custom properties for the list, with fewer than 17 rows or with more. */
const varsOf = (few) => {
  const pick = (d) => Object.fromEntries(Object.entries(d).filter(([k]) => k.startsWith('--')));
  return { ...pick(of(RULES, LIST)), ...(few ? pick(of(RULES, FEW)) : {}) };
};
const gutterOf = (few) => (few && of(RULES, FEW)['scrollbar-gutter']) || of(RULES, LIST)['scrollbar-gutter'];
/* chat.css's rule whose selector is exactly `selector`. */
const chat = (selector) => of(CHAT, selector);

/* How the rows lie in a list `width` px wide (its outer box, with the 1px border chat.css gives it) of `rows` rows:
   their margins, the room the bar takes, a row's width and height, and the list's height when it does not scroll. */
function layout(width, rows, overflows) {
  const few = rows < 17;
  const vars = varsOf(few);
  const border = px(/^(\d+px) solid /.exec(chat('#menu').border)[1]);
  const [left, right] = topLevel(of(RULES, ROW)['margin-inline'].replace(/ (?=var)/g, ',')).map((m) => px(m.trim(), vars));
  const bar = px(of(RULES, BAR).width, vars);
  const room = gutterOf(few) === 'stable' || overflows ? bar : 0;
  const shared = chat(`${PAGES} #menu:is([data-kind="slash"], [data-kind="at"]) .menu-item`);
  const height = 2 * px(shared['padding-block']) + px(shared['line-height']);
  const block = px(of(RULES, LIST)['padding-block'], vars);
  return { left, right, bar, room, row: width - 2 * border - room - left - right, height, list: 2 * border + 2 * block + rows * height };
}

test('the sheet loads after chat.css and claude-look.css, and its rules are at least as specific as theirs', () => {
  assert.ok(at('claude-file-rows.css') > at('chat.css'), 'after chat.css, whose rules for the rows it replaces');
  assert.ok(at('claude-file-rows.css') > at('claude-look.css'), 'after claude-look.css, whose inks it uses');
  const beats = (mine, theirs) => assert.ok(compare(specificity(mine), specificity(theirs)) >= 0, `${mine} is at least as specific as ${theirs}`);
  for (const theirs of ['.menu-item', `${PAGES} #menu:is([data-kind="slash"], [data-kind="at"]) .menu-item`]) beats(ROW, theirs);
  beats(MARK, '.menu-item .codicon');
  beats(FOLDER, '.menu-desc');
  beats(MATCH, '.menu-match');
  for (const mine of [LIT, `${LIT} > .codicon`, `${LIT} > .menu-desc`, `${LIGHT_LIT} > .menu-desc`, `${HC} .menu-item.active`]) beats(mine, '#menu .menu-item.at.active');
  beats(`${HC} .menu-item.active > :is(.codicon, .menu-desc)`, '#menu .menu-item.at.active :is(.codicon, .menu-desc)');
  beats(`${HC} .menu-item.active`, 'body.vscode-high-contrast .menu-item.active');
  for (const theirs of ['#menu .menu-item.at.active', '#menu .menu-item.at.active :is(.codicon, .menu-desc)', '.menu-item .codicon', '.menu-match']) {
    assert.ok(CHAT.some((r) => r.selector === theirs), `chat.css still has ${theirs}`);
  }
});

test('every rule is for the @ list of a Claude Code or OpenCode page, none for a Codex page or the command menu', () => {
  const text = SHEET.replace(/\/\*[\s\S]*?\*\//g, '');
  const heads = [...text.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((h) => !h.startsWith('@'));
  assert.ok(heads.length >= 14, heads.join('\n'));
  for (const h of heads) {
    for (const sel of topLevel(h)) {
      assert.match(sel.trim(), /^body(?:\.vscode-[a-z-]+)?:not\(\[data-agent="Codex"\]\)(?::not\(\.vscode-high-contrast\))? #menu\[data-kind="at"\]/, sel);
    }
  }
  assert.doesNotMatch(text, /data-kind="slash"|#modelMenu/);
});

test('the panel\'s inset: 5px over the first row and under the last, each row 5px in from the list\'s left edge', () => {
  const vars = varsOf(true);
  assert.equal(px(vars['--inset']), 5, "the panel's --inset of its menus");
  assert.equal(of(RULES, LIST)['padding-block'], 'var(--inset)');
  assert.equal(of(RULES, ROW)['margin-inline'], 'var(--inset) var(--row-end, 0px)');
  /* 13 rows in a list that does not scroll, as the panel's list of 13 files: 350px high. */
  assert.equal(layout(728, 13, false).list, 350);
});

test('a row: 26px high, 7px of padding before the mark and 5px after the folder, corners of 4px', () => {
  const l = layout(728, 13, false);
  assert.equal(l.height, 26);
  assert.equal(of(RULES, ROW)['padding-inline'], '7px 5px');
  assert.equal(of(RULES, ROW)['border-radius'], '4px');
});

test('fewer than 17 rows: no room kept for the bar, each row ending 5px from the list\'s right edge, 716px in a list 728px wide', () => {
  assert.equal(gutterOf(true), 'auto');
  assert.equal(of(RULES, FEW)['--row-end'], 'var(--inset)');
  const l = layout(728, 13, false);
  assert.deepEqual({ left: l.left, right: l.right, room: l.room, row: l.row }, { left: 5, right: 5, room: 0, row: 716 });
});

test('17 rows or more: a bar 14px wide whose room is kept, the rows running on up to it, 707px in a list 728px wide', () => {
  assert.equal(gutterOf(false), 'stable');
  const l = layout(728, 27, true);
  assert.deepEqual({ left: l.left, right: l.right, bar: l.bar, room: l.room, row: l.row }, { left: 5, right: 0, bar: 14, room: 14, row: 707 });
  /* The rows are the list's only children: the page heads no group of files, so the 17th child is the 17th row. */
  assert.match(PAGE, /const grouped = menu\.kind === 'slash' && /);
  assert.match(PAGE, /if \(menu\.kind === 'slash' && it\.section && /);
  /* A Sketch row above the file rows (media/sketch.js) is not a group of files, so when it is the only row the list
     still shows Looking for files… or No files found. */
  assert.match(PAGE, /if \(menu\.kind === 'at' && \(!rows\.length \|\| \(!CX && menu\.items\.every\(\(it\) => it\.sketch\)\)\)\) rows\.push\(el\('div', 'menu-empty'/);
});

test('the mark in a column 20px wide and the name 35px in from the row\'s left edge, as the panel\'s', () => {
  assert.equal(of(RULES, MARK).width, '20px');
  assert.equal(of(RULES, MARK)['text-align'], 'center');
  const gap = px(chat('.menu-item').gap);
  assert.equal(gap, 8, "the 8px between the mark and the name is chat.css's gap");
  assert.equal(px(of(RULES, ROW)['padding-inline'].split(' ')[0]) + px(of(RULES, MARK).width) + gap, 35);
  /* A file's row is its mark, its name and its folder, in that order. */
  assert.match(PAGE, /row\.append\(icon\(it\.folder \? 'folder' : 'file'\), matchName\('', it\.folder \? `\$\{it\.name\}\/` : it\.name, typed, 'menu-name', true\), el\('span', 'menu-desc', dir\)\);/);
  assert.match(PAGE, /function icon\(name\) \{\n\s*const i = el\('i', `codicon codicon-\$\{name\}`\);/);
});

test('the inks: rows in the menu\'s ink, the mark and the folder in its quiet ink, the folder at 12/13 of the name\'s size', () => {
  assert.equal(of(RULES, ROW).color, 'var(--cc-menu-ink)');
  assert.equal(of(RULES, MARK).color, 'var(--cc-menu-quiet)');
  assert.equal(of(RULES, FOLDER).color, 'var(--cc-menu-quiet)');
  assert.equal(of(RULES, FOLDER)['font-size'], 'calc(1em * 12 / 13)');
  assert.equal(px(of(RULES, FOLDER)['font-size']), 12);
  /* The inks are claude-look.css's, on every Claude Code or OpenCode page. */
  for (const token of ['--cc-menu-ink', '--cc-menu-quiet', '--cc-menu-strong', '--cc-quiet']) {
    assert.match(LOOK, new RegExp(`\\nbody:not\\(\\[data-agent="Codex"\\]\\) \\{[^}]*\\n  ${token}: `), token);
  }
});

test('the lit row in the strong ink, its mark 80% of the quiet ink into it, its folder a step from the quiet ink', () => {
  assert.equal(of(RULES, LIT).color, 'var(--cc-menu-strong)');
  assert.equal(of(RULES, `${LIT} > .codicon`).color, 'color-mix(in oklab, var(--cc-quiet) 80%, var(--cc-menu-strong))');
  assert.equal(of(RULES, `${LIT} > .menu-desc`).color, 'oklab(from var(--cc-quiet) calc(l + .11) a b)');
  assert.equal(of(RULES, `${LIGHT_LIT} > .menu-desc`).color, 'oklab(from var(--cc-quiet) calc(l - .08) a b)');
  /* The light fill and the ring in the theme's accent stay chat.css's. */
  const lit = chat('#menu .menu-item.at.active');
  assert.equal(lit.background, 'var(--at-fill)');
  assert.equal(lit.outline, '1px solid var(--at-accent)');
});

test('the letters typed in the strong ink, heavier by a shadow and not a bold face, so the name keeps its width', () => {
  const m = of(RULES, MATCH);
  assert.deepEqual({ weight: m['font-weight'], color: m.color, shadow: m['text-shadow'] },
    { weight: 'inherit', color: 'var(--cc-menu-strong)', shadow: '.03em 0 var(--cc-menu-strong), -.015em 0 var(--cc-menu-strong)' });
  assert.equal(chat('.menu-match')['font-weight'], '700', 'what it replaces on these pages');
  assert.match(PAGE, /el\('b', 'menu-match', /);
});

test('a high contrast theme: the lit row ringed 2px inside its edge on the theme\'s selection, its mark and folder in its ink, the letters typed underlined', () => {
  const lit = of(RULES, `${HC} .menu-item.active`);
  assert.deepEqual({ bg: lit.background, w: lit['outline-width'], off: lit['outline-offset'] },
    { bg: 'var(--vscode-list-activeSelectionBackground, transparent)', w: '2px', off: '-2px' });
  assert.equal(of(RULES, `${HC} .menu-item.active > :is(.codicon, .menu-desc)`).color, 'inherit');
  const m = of(RULES, `${HC} .menu-match`);
  assert.deepEqual({ line: m['text-decoration'], ink: m['text-decoration-skip-ink'], off: m['text-underline-offset'] },
    { line: 'underline 2px var(--cc-menu-strong)', ink: 'none', off: '2px' });
  /* Outside a high contrast theme the lit row's ink rules do not apply there. */
  assert.ok(LIT.includes(':not(.vscode-high-contrast)'));
});

test('the bar\'s thumb: 2px in from the bar\'s ends and right edge, 2px and the reach from its left, 4px wide', () => {
  const t = of(RULES, THUMB);
  assert.equal(t['min-height'], '24px');
  assert.equal(t.border, '2px solid transparent');
  assert.equal(t['background-clip'], 'padding-box');
  assert.equal(t['border-left-width'], 'calc(2px + var(--bar-reach, 0px))');
  assert.equal(t['border-radius'], 'calc(4px + var(--bar-reach, 0px)) 4px 4px calc(4px + var(--bar-reach, 0px)) / 4px');
  const vars = varsOf(false);
  assert.equal(px(of(RULES, BAR).width, vars) - px(t['border-left-width'], vars) - 2, 4);
  assert.equal(of(RULES, `${LIST}::-webkit-scrollbar-track`)['margin-block'], '8px');
  assert.equal(of(RULES, LIST)['scrollbar-color'], 'auto', "VS Code's standard scrollbar-color would draw its own bar");
});

test('with the system\'s forced colours the thumb is in the text colour, as the panel\'s', () => {
  const m = /@media \(forced-colors: active\) \{([\s\S]*?)\n\}/.exec(SHEET);
  assert.ok(m, 'a forced-colours block');
  const inner = of(rulesOf(m[1]), THUMB);
  assert.deepEqual({ bg: inner['background-color'], edge: inner['border-color'] }, { bg: 'CanvasText', edge: 'Canvas' });
});
