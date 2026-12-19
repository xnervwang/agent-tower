// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The keys the window step box-enter-keys (lib/box-enter-keys.js) presses in the message box, by system (keysOf): Cmd
   with Enter on macOS and Ctrl with it on Linux and Windows, as a user of each sends with it; Alt+Enter, Shift+Enter and
   Ctrl+J the same keys on every system. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { keysOf } = require('./lib/box-enter-keys');

const STEP = fs.readFileSync(path.join(__dirname, 'lib', 'box-enter-keys.js'), 'utf8');

test('the keys around Enter are Cmd+Enter on macOS and Ctrl+Enter elsewhere, the new line keys the same everywhere', () => {
  const mac = keysOf('darwin');
  assert.deepEqual([mac.send, mac.altEnter, mac.shiftEnter, mac.ctrlJ, mac.selectAll, mac.undo], ['Meta+Enter', 'Alt+Enter', 'Shift+Enter', 'Control+j', 'Meta+a', 'Meta+z']);
  for (const platform of ['linux', 'win32']) {
    const k = keysOf(platform);
    assert.deepEqual([k.send, k.altEnter, k.shiftEnter, k.ctrlJ, k.selectAll, k.undo], ['Control+Enter', 'Alt+Enter', 'Shift+Enter', 'Control+j', 'Control+a', 'Control+z'], platform);
  }
});

test('the step presses its modified keys through keysOf, and checks where each went', () => {
  const body = STEP.slice(STEP.indexOf('const KEYS = keysOf(process.platform);'));
  const chords = [...body.matchAll(/press\('((?:Control|Meta|Alt|Shift)\+[^']*)'/g)].map((m) => m[1]);
  assert.deepEqual(chords, [], 'no modified key written in place');
  for (const k of ['send', 'altEnter', 'shiftEnter', 'ctrlJ', 'selectAll', 'undo']) assert.ok(body.includes(`KEYS.${k}`), `the step presses KEYS.${k}`);
  /* Where Ctrl+J and Alt+Enter went: the page's window, from which VS Code's webview hands keys to VS Code. */
  assert.match(STEP, /window\.addEventListener\('keydown', \(e\) => \{/);
  assert.match(STEP, /KEYS\.mac \? reached\(r, J\) : !reached\(r, J\)/);
});
