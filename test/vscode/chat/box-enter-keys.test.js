// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The keys the window step box-enter-keys (lib/box-enter-keys.js) presses in the message box on each system (keysOf):
   Cmd+Enter to send on macOS and Ctrl+Enter on Linux and Windows; Alt+Enter, Shift+Enter and Ctrl+J are the same keys
   on every system. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { keysOf } = require('./lib/box-enter-keys');

const STEP = fs.readFileSync(path.join(__dirname, 'lib', 'box-enter-keys.js'), 'utf8');

test('the send key is Cmd+Enter on macOS and Ctrl+Enter elsewhere, and the new line keys are the same everywhere', () => {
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
  assert.deepEqual(chords, [], 'the step writes out no modified key');
  for (const k of ['send', 'altEnter', 'shiftEnter', 'ctrlJ', 'selectAll', 'undo']) assert.ok(body.includes(`KEYS.${k}`), `the step presses KEYS.${k}`);
  /* Where Ctrl+J and Alt+Enter went: the page's window, from which VS Code's webview hands keys to VS Code. */
  assert.match(STEP, /window\.addEventListener\('keydown', \(e\) => \{/);
  assert.match(STEP, /KEYS\.mac \? reached\(r, J\) : !reached\(r, J\)/);
});
