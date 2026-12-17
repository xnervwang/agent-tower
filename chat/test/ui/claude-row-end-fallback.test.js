// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A call row's Open diff and Copy buttons where the page's anchors are not kept to their rows (anchor-scope not
 * supported, as in older VS Code releases): the rows name no anchors, so the button falls back to the row's end, where
 * it can lie over the row's words, which come after it and are positioned. There it is drawn over them, so that the
 * pointer on it finds the button; where anchor-scope is supported it is placed before the words and keeps its stacking.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'claude-row-look.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const BUTTON = 'body:not([data-agent="Codex"]) .tool-head > .tool-act:is(.tool-open-diff, .tool-copy):not([hidden])';

/* The body of the block that `prelude` opens in CSS, or null. */
function block(css, prelude, from = 0) {
  const at = css.indexOf(prelude, from);
  if (at < 0) return null;
  let i = css.indexOf('{', at + prelude.length), depth = 0;
  const start = i + 1;
  for (; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return css.slice(start, i);
  }
  return null;
}

test('without anchor-scope the row\'s Open diff and Copy are drawn over the row\'s words', () => {
  const fallback = block(CSS, '@supports not (anchor-scope: all)');
  assert.ok(fallback, 'claude-row-look.css has a block for pages without anchor-scope');
  const rule = block(fallback, BUTTON);
  assert.ok(rule, 'that block has a rule for the row\'s Open diff and Copy');
  assert.match(rule, /z-index:\s*1\s*;/, 'which draws them over what follows them in the row');
});

test('with anchor-scope the buttons keep their stacking', () => {
  const base = block(CSS, BUTTON);
  assert.ok(base, 'the buttons have their rule');
  assert.doesNotMatch(base, /z-index/, 'their own rule sets no z-index');
});
