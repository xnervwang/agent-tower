// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The header of a page in a tab (#pageHead) before its conversation has a title: its heading, empty, is not drawn, so a
 * screen reader finds no empty heading there, and the header's buttons stay at its right; with a title the heading
 * shows it as before.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const HEAD = require(path.join(ROOT, 'src', 'ui', 'claude-page-head.js'));

const ruleOf = (selector) => {
  const at = CSS.indexOf(`\n${selector} {`);
  assert.ok(at >= 0, `a rule for ${selector}`);
  return CSS.slice(at, CSS.indexOf('}', at) + 1);
};

test('an empty heading in the header is not drawn, and the buttons keep to the right without it', () => {
  assert.match(HEAD.heading(), /^<header id="pageHead" class="cc-head"><h1 class="page-title"><\/h1><div class="page-acts">/, 'the header starts with an empty heading');
  assert.match(ruleOf('#pageHead .page-title:empty'), /display: none;/);
  assert.match(ruleOf('#pageHead .page-acts'), /margin-left: auto;/);
  assert.match(ruleOf('#pageHead .page-title'), /flex: 1 1 auto;/, 'with a title the heading takes the room before the buttons, as before');
});

test('the page leaves the heading empty until the conversation has a title, and empties it again without one', () => {
  assert.match(PAGE, /function paintPageHead\(\) \{\n\s*if \(PH\) \{ PH\.paint\(\(head && head\.title\) \|\| ''\); return; \}\n\s*if \(!headTitle\) return;\n\s*const t = \(head && head\.title\) \|\| '';\n\s*if \(headTitle\.textContent !== t\) \{ headTitle\.textContent = t; headTitle\.title = t; \}\n\s*\}/);
});
