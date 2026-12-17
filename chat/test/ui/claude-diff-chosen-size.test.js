// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The size an edit's lines are reckoned at by the fold module (media/claude-diff-fold.js folds), where they are cut and
 * where their long words break, is the size they are drawn at: the size the user chose for the chat's code
 * (--cc-chosen-code-size, src/ui/chat-fonts.js) where there is one, as chat.css draws the lines in it at any width.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../../media/claude-diff-fold.js');

const LINE = "    const page = await fetch('https://example.com/api/v2/items/list?page=1&size=20', options);";
const change = { kind: 'edit', rows: [{ k: '+', t: LINE, n: 1 }] };

/* A window whose body has the editor's size `editor` and, where given, the chosen code size `chosen`. */
const win = (editor, chosen) => ({ document: {}, navigator: { userAgent: 'Linux' },
  getComputedStyle: () => ({ fontSize: '13px', getPropertyValue: (k) => (k === '--vscode-editor-font-size' ? `${editor}px`
    : k === '--cc-chosen-code-size' && chosen ? `${chosen}px` : '') }) });

test('a chosen code size is what the lines are cut at and their long words break at, wide or narrow, applied or not', () => {
  for (const [width, notApplied] of [[600, false], [600, true], [339, false]]) {
    const DF = F.folds(win(12, 16));
    const box = { clientWidth: width };
    DF.hold(box, () => notApplied);
    const kept = DF.fold(box, change, false, false);
    assert.equal(kept.opts.fontSize, 16, `the cut at ${width}px`);
    assert.equal(kept.opts.wordSize, 16, `the long words at ${width}px`);
    assert.equal(kept.longest, Math.floor((width - 98) / (16 * 0.6)), `(width - 98) / 9.6 at ${width}px`);
  }
});

test('without one, the editor\'s size or the page\'s as before', () => {
  const DF = F.folds(win(12, 0));
  const box = { clientWidth: 600 };
  DF.hold(box, () => false);
  const kept = DF.fold(box, change, false, false);
  assert.equal(kept.opts.fontSize, 13 * 0.85);
  assert.equal(kept.longest, 75, '(600 - 98) / 6.63');
});
