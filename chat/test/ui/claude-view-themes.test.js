// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the window steps that read a Claude Code request card's view in Dark Modern and then in Light Modern
 * (test/vscode/chat/lib/claude-command-view.js, test/vscode/chat/lib/claude-request-view.js) judge the second read:
 * against its own page, as the Claude Code panel's new look works a view out, and against the blocks under the card as
 * laid out in the first theme, each within half a pixel (lib/claude-view-themes.js movedBlocks); not against the first
 * read's view. A view is a sum of whole pixels, and the page's message box is laid out at a fractional height (105.5px
 * on a page 346 pixels wide and 899 high, given as 106 there, a view of 767px; the panel's is 75.5px, given as 76, a
 * view of 797px, in either theme), so two reads of one layout can give views a pixel apart.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const LIB = path.join(__dirname, '..', '..', '..', 'test', 'vscode', 'chat', 'lib');
const { movedBlocks, near } = require(path.join(LIB, 'claude-view-themes.js'));
const { panelView, PANEL_JUMP } = require(path.join(LIB, 'claude-command-view.js'));

/* A read as the steps take one: a page `page` high whose log is `log` high, with `rows` over the message box and the
   message box laid out `laid` high and given in whole pixels as `height`; its view the one its own page gives. */
function read({ page = 899, log = 864, height = 106, laid = 105.5, rows = [] } = {}) {
  const blocks = [...rows, { name: 'dock', height, laid }];
  const x = { page, log, blocks, under: blocks.reduce((a, b) => a + b.height, 0) };
  x.viewSet = panelView(x);
  return x;
}

test('a read\'s view is its page\'s: the log and 35px, at most the page, less the blocks under the card and the panel\'s 26px', () => {
  assert.equal(PANEL_JUMP, 26);
  assert.equal(read().viewSet, 899 - 106 - 26);
  assert.equal(read({ page: 798, log: 763 }).viewSet, 798 - 106 - 26);
  assert.equal(read({ log: 800 }).viewSet, 800 + 35 - 106 - 26, 'a log shorter than the page less 35px');
});

test('two reads of one layout whose message box is given a pixel apart keep the rule, though their views differ', () => {
  const dark = read({ height: 105 });
  const light = read({ height: 106 });
  assert.equal(dark.viewSet, 768);
  assert.equal(light.viewSet, 767);
  assert.ok(!near(dark.viewSet, light.viewSet), 'the two views are more than half a pixel apart');
  assert.deepEqual(movedBlocks(dark.blocks, light.blocks), [], 'the theme moved no block under the card');
});

test('a page a pixel higher at the second read keeps the rule', () => {
  const dark = read();
  const light = read({ page: 900, log: 865 });
  assert.equal(light.viewSet - dark.viewSet, 1);
  assert.deepEqual(movedBlocks(dark.blocks, light.blocks), []);
});

test('a theme that lays out a block under the card higher by more than half a pixel moves it', () => {
  const dark = read();
  assert.deepEqual(movedBlocks(dark.blocks, read({ laid: 105.9 }).blocks), [], 'within half a pixel');
  assert.deepEqual(movedBlocks(dark.blocks, read({ laid: 105 }).blocks), [], 'half a pixel lower');
  const taller = read({ height: 136, laid: 135.5 });
  assert.deepEqual(movedBlocks(dark.blocks, taller.blocks), [{ first: dark.blocks[0], second: taller.blocks[0] }]);
  assert.equal(movedBlocks(dark.blocks, read({ height: 107, laid: 106.6 }).blocks).length, 1, 'a pixel higher as laid out');
});

test('a row shown under the card in one theme only, or another block in its place, moves the blocks', () => {
  const dark = read();
  const row = { name: 'status', height: 20, laid: 20 };
  const light = read({ rows: [row] });
  assert.equal(movedBlocks(dark.blocks, light.blocks).length, 2, 'the row in the message box\'s place, the message box after it');
  assert.equal(movedBlocks(light.blocks, dark.blocks).length, 2);
  assert.deepEqual(movedBlocks([{ name: 'dock', laid: 105.5 }], [{ name: 'queue', laid: 105.5 }]).map((m) => m.second.name), ['queue']);
  assert.deepEqual(movedBlocks([], []), []);
  assert.equal(movedBlocks(undefined, dark.blocks).length, 1, 'a read with no blocks');
  assert.equal(movedBlocks(dark.blocks, null).length, 1);
  assert.equal(movedBlocks([{ name: 'dock' }], [{ name: 'dock' }]).length, 1, 'a block read without its height as laid out');
});

test('both steps hold their Light Modern read to its own page and to the blocks under the card, not to the Dark Modern view', () => {
  for (const [file, dark] of [['claude-command-view.js', 'short'], ['claude-request-view.js', 'y']]) {
    const src = fs.readFileSync(path.join(LIB, file), 'utf8');
    assert.match(src, /require\('\.\/claude-view-themes'\)/, file);
    assert.match(src, new RegExp(`movedBlocks\\(${dark}\\.blocks, lit\\.blocks\\)`), file);
    assert.match(src, /near\(lit\.viewSet, panelView\(lit\)\)/, file);
    assert.doesNotMatch(src, new RegExp(`near\\(lit\\.viewSet, ${dark}\\.viewSet\\)`), file);
    assert.match(src, /laid: d\.getBoundingClientRect\(\)\.height/, `${file} reads each block's height as laid out`);
  }
});
