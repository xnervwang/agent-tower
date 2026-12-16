// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How big the lines of an edit's or a write's row are on a Claude Code or an OpenCode page, as the Claude Code panel's
 * new look sizes them by the width of the box (media/chat.css, the rules of .tool-diff.cc-row): the editor's font size
 * once the box is 448px wide, never under 12/13 of the chat's size; 12/13 of the chat's size for a change not applied;
 * 0.85 of it in a narrower box; one column and side by side alike, with the same space around the lines. A size the user
 * chose for the chat's code (--cc-chosen-code-size, src/ui/chat-fonts.js) takes the place of all three. A Codex page's
 * rows, which chat.js never gives cc-row, keep their own size.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

/* The declarations of the first rule of the sheet whose selector list is `sel`, or of the first one inside `within`, the
   text of an at-rule's block, whose rules are indented by two spaces; as a map of property to value, null when there is
   no such rule. */
function decls(sel, within = null) {
  const text = within === null ? CSS : within;
  const indent = within === null ? '' : '  ';
  const at = text.indexOf(`\n${indent}${sel.replace(/\n/g, `\n${indent}`)} {\n`);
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
/* The text inside the block of the at-rule that starts with `head`. */
function atBlock(head) {
  const at = CSS.indexOf(`\n${head} {\n`);
  if (at < 0) return null;
  let depth = 0;
  for (let i = CSS.indexOf('{', at); i < CSS.length; i++) {
    if (CSS[i] === '{') depth++;
    else if (CSS[i] === '}' && --depth === 0) return CSS.slice(CSS.indexOf('{', at) + 1, i);
  }
  return null;
}
/* The pixels a font-size value comes to with the editor's and the chat's font sizes given, and the size chosen for the
   code when there is one: the value the chosen size's var() falls back to when there is none, var() replaced by those or
   by its fallback, then calc() and max() worked out. */
function px(value, { editor, chat, chosen }) {
  const m = /^var\(--cc-chosen-code-size, (.*)\)$/.exec(value);
  if (m && chosen !== undefined) return chosen;
  if (m) value = m[1];
  const vars = { '--vscode-editor-font-size': editor, '--vscode-chat-font-size': chat };
  let s = value.replace(/var\((--[\w-]+),\s*([\d.]+)px\)/g, (_, name, fallback) => String(name in vars && vars[name] !== undefined ? vars[name] : Number(fallback)));
  s = s.replace(/calc\(/g, '(').replace(/px/g, '');
  assert.match(s, /^[\d.\s()*/+,max-]+$/, `${value} comes to numbers alone`);
  // eslint-disable-next-line no-new-func
  return Math.round(Function(`'use strict'; const max = Math.max; return (${s});`)() * 1000) / 1000;
}

const WIDE = atBlock('@container cc-diff (width >= 448px)');

test("a row's box is the container its lines are sized by, and nothing else of the generic diff changes", () => {
  const box = decls('.tool-diff.cc-row');
  assert.ok(box, 'a rule for the box of a row on a Claude Code or OpenCode page');
  assert.equal(box.container, 'cc-diff / inline-size', 'the box is a size container named cc-diff');
  assert.equal(box.padding, '0', 'no space of its own around the lines: the lines have it');
  const generic = decls('.tool-diff');
  assert.deepEqual(generic, { padding: '4px 0', 'font-family': 'var(--mono)', 'font-size': 'var(--small)', 'line-height': '1.5' },
    "a Codex page's row and the request card keep the generic box: --small, 4px above and below, lines 1.5 high");
  assert.ok(WIDE, 'a container query for a box at least 448px wide, the width the Claude Code panel calls wide');
});

test('the lines take the editor font size in a wide box, 12/13 of the chat size not applied, 0.85 of it in a narrow one', () => {
  const narrow = decls('.tool-diff.cc-row > .diff-rows');
  const wide = decls('.tool-diff.cc-row > .diff-rows', WIDE);
  const notApplied = decls('.tool-diff.cc-row.not-applied > .diff-rows', WIDE);
  assert.ok(narrow && wide && notApplied, 'the three sizes are set on the rows of the box');
  assert.equal(decls('.tool-diff.cc-row.not-applied > .diff-rows'), null, 'a change not applied in a narrow box has the narrow size');
  /* VS Code's defaults on Linux and Windows: the editor 14px, the chat 13px. */
  const linux = { editor: 14, chat: 13 };
  assert.equal(px(wide['font-size'], linux), 14, 'wide: the editor font size, 14px by default');
  assert.equal(px(notApplied['font-size'], linux), 12, 'wide, not applied: 12/13 of the chat size, 12px');
  assert.equal(px(narrow['font-size'], linux), 11.05, 'narrower than 448px: 0.85 of the chat size, 11.05px');
  /* macOS's default editor size, 12px: no bigger than 12/13 of the chat's 13px, so that size. */
  assert.equal(px(wide['font-size'], { editor: 12, chat: 13 }), 12, 'an editor size no bigger than 12/13 of the chat size gives that');
  assert.equal(px(wide['font-size'], { editor: 10, chat: 13 }), 12, 'nor smaller');
  assert.equal(px(wide['font-size'], { editor: 18, chat: 13 }), 18, 'a bigger editor size is followed');
  assert.equal(px(wide['font-size'], { editor: 14, chat: 16 }), 14.769, "and the floor follows the chat's size");
  assert.equal(px(narrow['font-size'], { editor: 14, chat: 16 }), 13.6);
  for (const v of [wide, notApplied, narrow]) {
    assert.match(v['font-size'], /^var\(--cc-chosen-code-size, /, 'each size gives way to one the user chose');
    assert.equal(px(v['font-size'], { editor: 16, chat: 13, chosen: 16 }), 16, 'which every one of them takes');
  }
  assert.ok(!/--small|em\b/.test(wide['font-size'] + narrow['font-size'] + notApplied['font-size']), 'sized from the font size variables, not from the body text');
  assert.equal(decls('.tool-diff.cc-row .diff-split > .diff-cell')['font-size'], 'inherit',
    "side by side, a line's cell has the rows' size, not the editor's size the generic two columns give it");
  assert.match(CSS, /\nbody \.diff-split > \.diff-cell \{\n {2}padding: 2px 10px;\n {2}font-size: var\(--vscode-editor-font-size, 13px\);\n\}/,
    "the generic two columns, which a Codex page's rows draw, are left as they were");
});

test("the space around the lines is the panel's: 6px above and below them, 10px before a line and 8px after", () => {
  assert.equal(decls('.tool-diff.cc-row > .diff-rows').padding, '6px 0');
  assert.equal(decls('.tool-diff.cc-row .diff-row').padding, '0 8px 0 10px', 'one column and side by side alike, no space between two lines');
  const first = '.tool-diff.cc-row > .diff-rows > .diff-row:is(.d-add, .d-del):first-child,\n.tool-diff.cc-row > .diff-rows > .diff-split:first-child';
  const last = '.tool-diff.cc-row > .diff-rows > .diff-row:is(.d-add, .d-del):last-child,\n.tool-diff.cc-row > .diff-rows > .diff-split:last-child';
  assert.equal(decls(first)['margin-top'], '-6px', 'a red or green first line, or the first pair side by side, reaches the top of the box');
  assert.equal(decls(last)['margin-bottom'], '-6px', 'and the last one its bottom');
  assert.equal(decls('.tool-diff.cc-row > .diff-rows > .diff-row:is(.d-add, .d-del):first-child,\n.tool-diff.cc-row > .diff-rows > .diff-split:first-child > .diff-cell')['padding-top'], '6px',
    'its words staying 6px below the top');
  assert.equal(decls('.tool-diff.cc-row > .diff-rows > .diff-row:is(.d-add, .d-del):last-child,\n.tool-diff.cc-row > .diff-rows > .diff-split:last-child > .diff-cell')['padding-bottom'], '6px');
  assert.equal(decls('.tool-diff.cc-row > .diff-more')['padding-bottom'], '4px', 'the line saying how many lines are left out keeps its space below');
  assert.equal(decls('.tool-diff').padding, '4px 0');
});

test("only a Claude Code or an OpenCode page's call rows are given cc-row", () => {
  assert.match(PAGE, /const CD = AGENT !== 'Codex' && window\.ClaudeCardDiff \? window\.ClaudeCardDiff : null;/);
  assert.match(PAGE, /entry\.diffBox\.classList\.toggle\('cc-row', !!CD\);/);
  assert.match(PAGE, /entry\.diffBox\.classList\.toggle\('not-applied', !!CD && !!change && CD\.rowNotApplied\(item\)\);/);
  assert.match(PAGE, /entry\.cardDiff = el\('div', 'tool-diff perm-diff'\);/, 'the request card is a .tool-diff without cc-row, sized as before');
});
