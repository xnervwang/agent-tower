// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The keys the window step claude-command-edit (lib/claude-command-edit.js) presses in a request card's command box,
   by system (keysOf): Select All is Cmd+A on macOS and Ctrl+A elsewhere, as a user of each presses it, and the caret
   goes to the end with Cmd+Down on macOS and Ctrl+End elsewhere. The step presses only these, never a key written in
   place for one system. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { keysOf } = require('./lib/claude-command-edit');

const STEP = fs.readFileSync(path.join(__dirname, 'lib', 'claude-command-edit.js'), 'utf8');

test('Select All and the end of the text are the Cmd keys on macOS and the Ctrl keys on Linux and Windows', () => {
  assert.deepEqual({ ...keysOf('darwin') }, { toEnd: 'Meta+ArrowDown', selectAll: 'Meta+a' });
  for (const platform of ['linux', 'win32']) {
    assert.deepEqual({ ...keysOf(platform) }, { toEnd: 'Control+End', selectAll: 'Control+a' }, platform);
  }
});

test('the step presses Select All through keysOf, not a Ctrl or Cmd key of its own', () => {
  const presses = [...STEP.matchAll(/keyboard\.press\(([^)]*)\)/g)].map((m) => m[1].trim());
  assert.ok(presses.includes('KEYS.selectAll'), presses.join(', '));
  assert.deepEqual(presses.filter((p) => /^['"`](Control|Meta)\+/.test(p)), [], 'no press of a Ctrl or Cmd key written in place');
});
