// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A permission mode the engine cannot switch to here (the mode option's `unavailable`: Claude Code's auto mode turned off
 * in its settings, or not offered for the model) stays in a Claude Code page's mode menu, greyed, with the reason
 * in place of its line, as the Claude Code panel's new look lists it, before Bypass permissions; it cannot be picked.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

test('the modes the menu shows greyed, by the names Claude Code gives them, with the reason', () => {
  const option = { id: 'mode', value: 'default', values: [{ value: 'default' }, { value: 'bypassPermissions' }],
    unavailable: [{ value: 'auto', name: 'Auto mode', reason: 'Not available for the selected model' }, { value: 'default', reason: 'x' }, { reason: 'no value' }] };
  assert.deepEqual(C.offModes(option), [{ value: 'auto', name: 'Auto', description: 'Not available for the selected model' }], 'one listed among the values is not off');
  assert.deepEqual(C.offModes({ id: 'mode', values: [] }), []);
  assert.deepEqual(C.offModes(null), []);
});

test('the menu puts them before Bypass permissions, greyed, and a click on one picks nothing', () => {
  assert.match(PAGE, /const off = AGENT === 'Claude Code' \? C\.offModes\(modeOption\(\)\) : \[\];/);
  assert.match(PAGE, /row\.setAttribute\('aria-disabled', 'true'\);/);
  assert.match(PAGE, /if \(!row \|\| row\.classList\.contains\('off'\)\) return;/);
  assert.match(CSS, /\.mode-row\.off \{/);
});
