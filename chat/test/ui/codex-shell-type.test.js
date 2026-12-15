// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex command's card writes the line it ran and what it printed in the page's small type, as every other card does
 * and as the Claude Code panel's new look writes a Bash card.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');

test("a Codex command's card is in the page's small type, as the other cards are", () => {
  assert.ok(!CSS.includes('.tool.cx-shell'), 'no type of its own');
  assert.match(CSS, /\.tool-row pre, \.perm-detail \{[^}]*font-size: var\(--small\);/, 'the small type of every card');
});
