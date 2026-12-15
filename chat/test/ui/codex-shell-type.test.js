// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex command's card writes the line it ran and what it printed a pixel under the page's type, 12px at VS Code's
 * 13px, as Codex's Shell card does; every other card keeps the page's small type.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');

test("a Codex command's card is a pixel under the page's type", () => {
  assert.match(CSS, /body\.cx-tl #log \.tool\.cx-shell \.tool-row pre \{\n\s*font-size: calc\(var\(--vscode-font-size, 13px\) - 1px\);\n\}/);
  assert.match(CSS, /\.tool-row pre, \.perm-detail \{[^}]*font-size: var\(--small\);/, 'the other cards keep the small type');
});
