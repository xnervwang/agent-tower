// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/* The window step field-edit-keys (lib/field-edit-keys.js) presses the keys of the test machine's system as
   lib/box-edit-keys.js does, on macOS the way the window passes them to a webview (pressRaw), so the step fails on a
   box that keeps one of them from VS Code; and it reads the right-click menu's groups as VS Code's own boxes have them,
   Undo and Redo, then Cut, Copy and Paste, then Select All, one after the other among the page's own items. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { hasOwnMenu, OWN_MENU } = require('./lib/field-edit-keys');

const STEP = fs.readFileSync(path.join(__dirname, 'lib', 'field-edit-keys.js'), 'utf8');

test('the step presses the system\'s keys, raw on macOS, and no key by a fixed name', () => {
  assert.match(STEP, /const \{ keysOf, pressRaw \} = require\('\.\/box-edit-keys'\);/);
  assert.match(STEP, /const KEYS = keysOf\(process\.platform\);/);
  assert.match(STEP, /if \(cdp && KEYS\.raw\.includes\(combo\)\) await pressRaw\(cdp, combo\); else await page\.keyboard\.press\(combo\);/);
  assert.doesNotMatch(STEP, /press\(\s*['"`](Control|Meta)\+[a-zA-Z]['"`]/, 'every editing key comes from KEYS');
  for (const k of ['selectAll', 'undo', 'redo', 'redoY', 'copy', 'paste', 'cut']) assert.match(STEP, new RegExp(`KEYS\\.${k}\\b`), k);
});

test('the menu\'s groups are VS Code\'s own boxes\', one after the other, wherever the page\'s own items are', () => {
  assert.deepEqual(OWN_MENU, [['Undo', 'Redo'], ['Cut', 'Copy', 'Paste'], ['Select All']]);
  assert.equal(hasOwnMenu([['Undo', 'Redo'], ['Cut', 'Copy', 'Paste'], ['Select All']]), true);
  assert.equal(hasOwnMenu([['Fork Conversation'], ['Undo', 'Redo'], ['Cut', 'Copy', 'Paste'], ['Select All'], ['Add Session Tab to Group']]), true);
  assert.equal(hasOwnMenu([['Cut', 'Copy', 'Paste']]), false, 'VS Code\'s menu for a webview alone');
  assert.equal(hasOwnMenu([['Undo', 'Redo'], ['Fork Conversation'], ['Cut', 'Copy', 'Paste'], ['Select All']]), false, 'Undo and Redo away from Cut');
  assert.equal(hasOwnMenu([]), false, 'no menu');
  assert.equal(hasOwnMenu(null), false);
});
