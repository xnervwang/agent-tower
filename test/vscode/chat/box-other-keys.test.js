// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The keys the window step box-other-keys (lib/box-other-keys.js) presses, by system (keysOf): Alt+Enter, and Ctrl+O, F
   and P with Control on every system, as Claude Code's panel tells them; and that the step reads where each went. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { keysOf } = require('./lib/box-other-keys');

const STEP = fs.readFileSync(path.join(__dirname, 'lib', 'box-other-keys.js'), 'utf8');

test('the keys are the same on every system, Control and not Cmd on a Mac too', () => {
  for (const platform of ['darwin', 'linux', 'win32']) {
    const k = keysOf(platform);
    assert.deepEqual([k.altEnter, k.thoughts, k.charOn, k.lineUp], ['Alt+Enter', 'Control+o', 'Control+f', 'Control+p'], platform);
    assert.equal(k.mac, platform === 'darwin');
  }
});

test('the step presses its modified keys through keysOf, and checks where they went', () => {
  const body = STEP.slice(STEP.indexOf('const KEYS = keysOf(process.platform);'));
  const chords = [...body.matchAll(/press\((?:[^,()]+, )?'((?:Control|Meta|Alt|Shift)\+[^']*)'/g)].map((m) => m[1]);
  assert.deepEqual(chords, [], 'no modified key written in place');
  for (const k of ['altEnter', 'thoughts', 'charOn', 'lineUp']) assert.ok(body.includes(`KEYS.${k}`), `the step presses KEYS.${k}`);
  /* Where they went: the page's window, from which VS Code's webview hands keys to VS Code. */
  assert.match(STEP, /window\.addEventListener\('keydown', \(e\) => \{/);
  assert.match(STEP, /if \(!KEYS\.mac\) check\(!reached\(r, 'Ctrl\+o'\) && !shown,/);
  assert.match(STEP, /check\(!!on && !reached\(on, 'Ctrl\+f'\)/);
  assert.match(STEP, /check\(!!up && !reached\(up, 'Ctrl\+p'\)/);
  /* VS Code's file dialogs show in the window (files.simpleDialog.enable), and the setting is put back. */
  assert.match(STEP, /const SETTINGS = \[[^\]]*'files\.simpleDialog\.enable'\];/);
  assert.match(STEP, /for \(const k of SETTINGS\) await setting\(k, was\[k\]\)\.catch\(\(\) => \{\}\);/);
});
