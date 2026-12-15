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
const M = require('../../media/codex-messages.js');
const { el, icon } = require('./codex-fake-page');

const sel = { token: '@README.md#L2-3', path: '/w/README.md', rel: 'README.md', name: 'README.md', startLine: 2, endLine: 3 };
const whole = { token: '@pyproject.toml', path: '/w/pyproject.toml', rel: 'pyproject.toml', name: 'pyproject.toml' };
const caretFile = { token: '@README.md', path: '/w/README.md', rel: 'README.md', name: 'README.md' };

test('a whole file the editor adds is a card in the box, as a selection is, and no token is left for the words', () => {
  let drawn = 0;
  const cm = M.create({ el, icon, render: () => { drawn++; } });
  assert.deepEqual(cm.takeRanges([sel, whole, caretFile]), [], 'nothing goes into the words');
  assert.ok(drawn >= 1, 'the box draws its cards again');
  assert.deepEqual(cm.rangeChips().map((c) => c.children[1].children.map((x) => x.textContent)),
    [['README.md', 'MD · 2-3'], ['pyproject.toml', 'TOML'], ['README.md', 'MD']], 'the file\'s name over its type, and the lines of a selection');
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

test('a ref without a path stays for the words, as before', () => {
  const cm = M.create({ el, icon, render: () => {} });
  const odd = { token: '@x' };
  assert.deepEqual(cm.takeRanges([odd]), [odd]);
  assert.equal(cm.hasCards(), false);
});
