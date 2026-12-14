// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Small things of the Claude Code page drawn as Claude Code Plus draws them: a supervisor's own sentences in a high
 * contrast theme.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

/* The declarations of the first rule whose selector list is `selector`, as one string. */
function rule(selector) {
  const at = CSS.indexOf(`${selector} {`);
  return at < 0 ? '' : CSS.slice(at + selector.length + 2, CSS.indexOf('}', at));
}

test("in a high contrast theme a supervisor's own sentences have a purple fill, as Claude Code Plus highlights them, and no dashed line", () => {
  const SUP = (theme) => `body.${theme} .msg.user.supervisor, body.${theme} .chip.chip-sup, body.${theme} #pinned.supervisor`;
  const dark = rule(SUP('vscode-high-contrast'));
  assert.match(dark, /--sup-own-bg: rgba\(192, 132, 252, \.24\);/, 'the fill Claude Code Plus gives them in a dark theme');
  assert.match(dark, /--sup-own-fg: #e9d5ff;/);
  const light = rule(SUP('vscode-high-contrast-light'));
  assert.match(light, /--sup-own-bg: rgba\(124, 58, 237, \.13\);/, 'and in a light one');
  assert.match(light, /--sup-own-fg: #4c1d95;/);
  assert.doesNotMatch(CSS, /\.sup-own \{[^}]*text-decoration: underline dashed/, 'no dashed line under them');
  assert.doesNotMatch(CSS, /body\.vscode-high-contrast \.msg\.user\.supervisor \.sup-own \{/, 'their padding is the one the other themes give them');
});
