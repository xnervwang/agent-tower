// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An answered request's row cuts away a strip as wide as its gap just left of its words, so that a line starting with
 * the answer shows no dot (media/chat.css .permission.settled). The strip goes where the row's words start, its left
 * padding: 30px in, 20px on Claude Code's and OpenCode's pages, at the edge on Codex's, so the title's first letter
 * ("Permission") is never cut off.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

const CSS = chatText.style();

test("an answered request cuts its strip at the row's own left padding on every agent's page", () => {
  const rule = /\n\.permission\.settled \{([^}]*)\}/.exec(CSS)[1];
  assert.match(rule, /--perm-in: 30px;/);
  assert.match(rule, /clip-path: polygon\(-50px -50px, var\(--perm-cut, calc\(var\(--perm-in\) - var\(--perm-gap\)\)\) -50px, var\(--perm-cut, calc\(var\(--perm-in\) - var\(--perm-gap\)\)\) calc\(100% \+ 50px\),\n\s*var\(--perm-in\) calc\(100% \+ 50px\), var\(--perm-in\) -50px,/);
  assert.doesNotMatch(rule, /30px - var\(--perm-gap\)/, 'no fixed 30px left in the cut');
  assert.match(CSS, /\nbody \.permission\.settled \{\n\s*--perm-in: 20px;\n\s*--perm-cut: 11px;\n\}/, 'its cut starting right of the row\'s dot (permission-denied-row.test.js)');
  assert.match(CSS, /\nbody \.tl \{\n\s*padding: 5px 0 5px 20px;\n\}/, 'where those rows start');
  assert.doesNotMatch(CSS, /--perm-in: 0px;/, 'a Codex page\'s rows start where the others\' do');
});
