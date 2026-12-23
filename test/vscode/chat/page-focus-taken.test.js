// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The two window steps that read again what another part of the window taking the focus from a chat page spoils:
   box-edit-keys, whose key did its work but left the page without the focus, and claude-page-menu, whose right click's
   menu closed as it opened. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const LIB = path.join(__dirname, 'lib');
const KEYS = fs.readFileSync(path.join(LIB, 'box-edit-keys.js'), 'utf8');
const MENU = fs.readFileSync(path.join(LIB, 'claude-page-menu.js'), 'utf8');
const FOCUS_EDITOR = 'await call\\(\'await vscode\\.commands\\.executeCommand\\("workbench\\.action\\.focusActiveEditorGroup"\\); return true;\'\\)\\.catch\\(\\(\\) => \\{\\}\\);';

test('box-edit-keys reads a key again, the page\'s editor focused again, only when the key did its work and the page has lost the focus, and still needs the box to have it', () => {
  assert.match(KEYS, new RegExp(String.raw`await press\(key\);\n {6}let \{ r, held \} = await settle\(f, want, ms\);\n(?: {6}(?:/\*| {3})[^\n]*\n)+ {6}if \(held && !r\.focused && !\(await f\.evaluate\(\(\) => document\.hasFocus\(\)\)\.catch\(\(\) => true\)\)\) \{\n[^\n]*focusIn\(page\)[^\n]*\n {8}${FOCUS_EDITOR}\n {8}\(\{ r, held \} = await settle\(f, \(x\) => want\(x\) && x\.focused, 3000\)\);\n {6}\}\n {6}check\(held && r\.focused,`));
});

test('claude-page-menu clicks once more, the page\'s editor focused again, whenever the first right click opens no menu, and logs where the window\'s focus was', () => {
  assert.match(MENU, new RegExp(String.raw`if \(shown \|\| i\) break;\n[\s\S]{0,900}console\.log\(\x60  note  claude-page-menu: a right click for "\$\{item\}" opened no menu; the window then: \$\{JSON\.stringify\(at\)\}\x60\);\n {8}await closeMenu\(\);\n {8}${FOCUS_EDITOR}\n {6}\}`));
  assert.match(MENU, /active: document\.activeElement \?/);
  assert.doesNotMatch(MENU, /if \(at\.focused && !at\.layer\) break;/, 'no state of the window keeps the second click from being made');
});
