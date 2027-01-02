// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An answered question on an OpenCode page is drawn as on the other pages, as the Claude Code panel draws it: the
 * question once, in its box, with no copy of it after "Question" on its title line and no "Answered: …" line under
 * that (chat-look.css hides both on every page; opencode-chat.css shows neither again).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const OPENCODE = fs.readFileSync(path.join(MEDIA, 'opencode-chat.css'), 'utf8');
const LOOK = fs.readFileSync(path.join(MEDIA, 'chat-look.css'), 'utf8');

test('an OpenCode page shows an answered question once, as the other pages do', () => {
  assert.match(LOOK, /body \.question\.settled\.decision-answered > \.perm-result \{\s*display: none;/);
  assert.match(LOOK, /body \.question\.settled \.perm-title \.perm-summary \{\s*display: none;/);
  assert.doesNotMatch(OPENCODE, /\.question\.settled[^{]*\.perm-summary/, 'no copy of the question on the title line');
  assert.doesNotMatch(OPENCODE, /\.question\.settled[^{]*\.perm-result/, 'no "Answered: " line under it');
  assert.doesNotMatch(OPENCODE, /\.question\.settled \.q-state > :not\(\.chev\)/, '"Answered" stays beside the arrow');
});
