// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line between the two columns of an edit drawn side by side, and the cell across from a line that has none, on a
 * Claude Code or an OpenCode page (media/chat.css, the rules of .tool-diff.cc-row .diff-split), as the Claude Code
 * panel's new look draws them: the columns 1px apart, the left cell of each pair casting the page's hairline into that
 * gap, the empty cell striped at -45 degrees in 14% of the panel's text colour, a stripe every half line, and in forced
 * colours an unchanged line's right cell with a left edge of its own. A Codex page's rows, which chat.js never gives
 * cc-row, keep the generic two columns: a hairline as the right cell's left border, an empty cell left clear.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

/* The declarations of the first rule of `text` whose selector list is `sel`, the rules of an at-rule's block indented
   by `indent`; as a map of property to value, null when there is no such rule. */
function decls(sel, text = CSS, indent = '') {
  const at = text.indexOf(`\n${indent}${sel} {\n`);
  if (at < 0) return null;
  const open = text.indexOf('{', at + sel.length);
  const close = text.indexOf('}', open);
  const out = {};
  for (const d of text.slice(open + 1, close).split(';')) {
    const i = d.indexOf(':');
    if (i > 0) out[d.slice(0, i).trim()] = d.slice(i + 1).trim();
  }
  return out;
}
/* The text inside each block of an at-rule that starts with `head`, with where it starts. */
function atBlocks(head) {
  const out = [];
  for (let at = CSS.indexOf(`\n${head} {\n`); at >= 0; at = CSS.indexOf(`\n${head} {\n`, at + 1)) {
    const open = CSS.indexOf('{', at);
    let depth = 0;
    for (let i = open; i < CSS.length; i++) {
      if (CSS[i] === '{') depth++;
      else if (CSS[i] === '}' && --depth === 0) { out.push({ at, text: CSS.slice(open + 1, i) }); break; }
    }
  }
  return out;
}
/* Every rule of the sheet outside an at-rule whose selector list mentions `part`, as [selector, declarations]. */
function rulesWith(part) {
  const out = [];
  const re = /\n([^\s{}@/][^{}]*?) \{\n([^{}]*)\}/g;
  for (let m; (m = re.exec(CSS));) if (m[1].includes(part)) out.push([m[1], m[2]]);
  return out;
}

const SIDES = '.tool-diff.cc-row .diff-split';

test('side by side on a Claude Code or OpenCode page, the two columns are 1px apart', () => {
  assert.deepEqual(decls(SIDES), { 'column-gap': '1px' });
  assert.deepEqual(decls('body .diff-split'), { display: 'grid', 'grid-template-columns': 'minmax(0, 1fr) minmax(0, 1fr)' },
    'the two columns stay of the same width, now either side of the gap');
});

test("the left cell of each pair casts the page's hairline into the gap, and no cell of such a row has a left border", () => {
  assert.deepEqual(decls(`${SIDES} > .diff-cell:first-child`), { 'box-shadow': '1px 0 var(--at-hairline)' },
    "1px to the right of the left cell, whatever it holds: a removed line, an unchanged one, or nothing across from an added one");
  assert.match(PAGE, /const pair = \(left, li, right, ri\) => \{ const row = el\('div', 'diff-split'\); row\.append\(cell\(left, 'left', li\), cell\(right, 'right', ri\)\); out\.push\(row\); \};/,
    'chat.js puts the left cell of a pair first');
  const generic = decls('body .tool-diff:not(.cc-row) .diff-split > .diff-cell + .diff-cell');
  assert.deepEqual(generic, { 'border-left': '1px solid var(--at-hairline)' }, "the right cell's left border is a Codex page's line only");
  assert.equal(decls('body .diff-split > .diff-cell + .diff-cell'), null, 'not a rule of every page any more');
  for (const [sel, body] of rulesWith('.diff-split')) {
    if (/\bborder(-left)?\s*:/.test(body)) assert.match(sel, /:not\(\.cc-row\)/, `${sel} draws a border on a Codex page's rows alone`);
  }
});

test('the hairline is the thin line of the theme, the contrast border in a high contrast theme', () => {
  assert.match(CSS, /\n:root \{\n {2}--at-fg: var\(--vscode-foreground\);\n {2}--at-bg: var\(--page-bg\);\n {2}--at-hairline: color-mix\(in srgb, var\(--at-fg\) 11%, transparent\);\n/);
  assert.equal(decls('body.vscode-high-contrast', CSS.slice(CSS.indexOf('/* High contrast themes draw every edge')))['--at-hairline'], 'var(--vscode-contrastBorder)');
});

test('an empty cell is striped at -45 degrees, a stripe every half line, in 14% of the panel\'s text colour', () => {
  const none = decls(`${SIDES} > .d-none`);
  assert.ok(none, 'a rule for the empty cell of a pair');
  assert.equal(none['--cc-hatch'], 'color-mix(in srgb, var(--cc-primary, var(--at-fg)) 14%, transparent)');
  assert.equal(none.background, 'linear-gradient(-45deg, var(--cc-hatch) 12.5%, transparent 0 50%, var(--cc-hatch) 0 62.5%, transparent 0) 0 0 / .5lh .5lh',
    'two stripes an eighth of a tile wide in each tile half a line high and wide, from its top left corner');
  assert.deepEqual(decls('body .diff-split > .d-none'), { background: 'transparent' }, "a Codex page's empty cell stays clear");
  /* The panel's text colour: the theme's, at a lightness of at least .79 in a dark theme, at most .5 in a light one,
     the theme's own in a high contrast one. */
  assert.equal(decls('body:not([data-agent="Codex"])', LOOK)['--cc-primary'], 'oklab(from var(--vscode-foreground) max(l, clamp(0, (l - .45) * 1000, .79)) a b)');
  assert.equal(decls('body.vscode-light:not([data-agent="Codex"])', LOOK)['--cc-primary'], 'oklab(from var(--vscode-foreground) min(l, max(.5, (l - .73) * 1000)) a b)');
  assert.equal(decls('body.vscode-high-contrast:not([data-agent="Codex"])', LOOK)['--cc-primary'], 'var(--vscode-foreground)');
});

test("in forced colours an unchanged line's right cell draws the line between the columns as its left edge", () => {
  const forced = atBlocks('@media (forced-colors: active)').filter((b) => decls(`${SIDES} > .d-ctx + .d-ctx`, b.text, '  '));
  assert.equal(forced.length, 1, 'a block for forced colours with a rule for the right cell of an unchanged line');
  assert.deepEqual(decls(`${SIDES} > .d-ctx + .d-ctx`, forced[0].text, '  '), { 'border-left': '1px solid' });
  assert.ok(forced[0].at > CSS.indexOf(`\n${SIDES} > .d-none {\n`), 'after the rules it adds to');
});

test("only a Claude Code or an OpenCode page's call rows are given cc-row, and only those rows draw a change side by side", () => {
  assert.match(PAGE, /const CD = AGENT !== 'Codex' && window\.ClaudeCardDiff \? window\.ClaudeCardDiff : null;/);
  assert.match(PAGE, /entry\.diffBox\.classList\.toggle\('cc-row', !!CD\);/);
  /* Every call of drawChange but the one in a call row's box draws one column: two arguments, or `false` third. A row's
     fold drawing a change again with the arguments it was drawn with (drawChange(...args)) is not a place of its own. */
  const calls = PAGE.split('\n').filter((l) => /\bdrawChange\(/.test(l) && !/function drawChange\(/.test(l) && !/\bdrawChange\(\.\.\.args\)/.test(l));
  const sides = calls.filter((l) => !/drawChange\([^,()]+, [^,()]+\)|drawChange\([^,()]+, [^,()]+, false[,)]/.test(l));
  assert.ok(calls.length > 1, 'drawChange is called from several places');
  assert.equal(sides.length, 1, "a call row's box is the one place a change is drawn side by side");
  assert.match(sides[0], /drawChange\(entry\.diffBox, change, split\(\), /);
});
