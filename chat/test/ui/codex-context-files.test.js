// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the editor adds to a Codex conversation's message box (media/codex-messages.js takeRanges, the page's
 * 'compose' refs from Insert @-Mention Reference, Add to Conversation and Add File to Conversation): a card each, as
 * Codex's panel adds a context file, whether it is lines of a file or the whole file; none stays a token in the words.
 * The lines go with the message as its ranges, the whole files as its files.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const M = require('../../media/codex-messages.js');
const { el, icon } = require('./codex-fake-page');

const sel = { token: '@README.md#L2-3', path: '/w/README.md', rel: 'README.md', name: 'README.md', startLine: 2, endLine: 3 };
const whole = { token: '@pyproject.toml', path: '/w/pyproject.toml', rel: 'pyproject.toml', name: 'pyproject.toml' };
const caretFile = { token: '@README.md', path: '/w/README.md', rel: 'README.md', name: 'README.md' };
const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'codex-messages.css'), 'utf8');

test('a whole file the editor adds is a card in the box, as a selection is, and no token is left for the words', () => {
  let drawn = 0;
  const cm = M.create({ el, icon, render: () => { drawn++; } });
  assert.deepEqual(cm.takeRanges([sel, whole, caretFile]), [], 'nothing goes into the words');
  assert.ok(drawn >= 1, 'the box draws its cards again');
  const [lines, file, readme] = cm.rangeChips();
  assert.equal(lines.className, 'att-card cx-res');
  assert.deepEqual(lines.children[1].children.map((x) => x.textContent), ['README.md', 'MD · 2-3'], 'a selection: the file\'s name over its type and lines');
  assert.equal(file.className, 'att-card cx-file-tile');
  assert.deepEqual(file.children.map((c) => c.className), ['cx-tile-top', 'cx-tile-bar', 'cx-res-remove'], 'a whole file: a square, its glyph above a bar');
  assert.equal(file.children[0].children[0].className, 'codicon codicon-file');
  assert.deepEqual(file.children[1].children.map((c) => [c.className, c.textContent]), [[`codicon codicon-${M.fileIcon('pyproject.toml')}`, ''], ['cx-tile-name', 'pyproject.toml']]);
  assert.equal(file.title, '/w/pyproject.toml');
  assert.equal(readme.children[1].children[0].className, 'codicon codicon-markdown', 'the bar\'s icon is the file\'s');
  assert.equal(cm.hasCards(), true);
  cm.takeRanges([whole]);
  assert.equal(cm.rangeChips().length, 3, 'the same file twice is one card');
});

test('the cards go with the message: the lines as its ranges, the whole files as its files, and then they are gone', () => {
  const cm = M.create({ el, icon, render: () => {} });
  cm.takeRanges([sel, whole]);
  assert.deepEqual(cm.rangeFiles(), [{ path: '/w/README.md', name: 'README.md', startLine: 2, endLine: 3 }]);
  assert.deepEqual(cm.pasteFiles(), [{ path: '/w/pyproject.toml', name: 'pyproject.toml' }]);
  const card = cm.rangeChips()[1];
  assert.equal(card.children[2].getAttribute('aria-label'), 'Remove pyproject.toml');
  card.children[2].click();
  assert.deepEqual(cm.pasteFiles(), [], '× takes the file out');
  cm.takeRanges([whole]);
  cm.sent();
  assert.deepEqual([cm.rangeFiles(), cm.pasteFiles(), cm.hasCards()], [[], [], false], 'gone with the message');
});

test('the square is drawn as Codex\'s panel draws a context file: 122px, 10px corners, a 90px top and a 32px bar in 11px type', () => {
  const rule = (sel) => { const i = CSS.indexOf(`${sel} {`); assert.ok(i >= 0, sel); return CSS.slice(i, CSS.indexOf('}', i)); };
  const tile = rule('body[data-agent="Codex"] #attachments .att-card.cx-file-tile');
  for (const want of ['width: 122px;', 'height: 122px;', 'border-radius: 10px;', 'flex-direction: column;', 'font-size: 11px;', 'padding: 0;',
    'background: color-mix(in srgb, var(--vscode-editor-background, var(--page-bg)) 78%, #000);']) assert.ok(tile.includes(want), want);
  assert.ok(rule('body[data-agent="Codex"] .cx-tile-top').includes('flex: 0 0 90px;'));
  const bar = rule('body[data-agent="Codex"] .cx-tile-bar');
  for (const want of ['flex: 0 0 32px;', 'gap: 4px;', 'padding: 0 8px;', 'background: var(--vscode-editor-background, var(--page-bg));']) assert.ok(bar.includes(want), want);
  assert.ok(rule('body[data-agent="Codex"] #attachments .att-card.cx-file-tile:hover .cx-res-remove').includes('opacity: 1;'), 'its × shows while the pointer is on it');
});

test('a ref without a path stays for the words, as before', () => {
  const cm = M.create({ el, icon, render: () => {} });
  const odd = { token: '@x' };
  assert.deepEqual(cm.takeRanges([odd]), [odd]);
  assert.equal(cm.hasCards(), false);
});
