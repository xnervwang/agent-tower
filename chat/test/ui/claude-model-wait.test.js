// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for when the model button shows Loading models… while the extension has not yet sent its list of models
 * (media/chat.js modelWaits).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

/* Runs the page's modelWaits with `models` as the list the extension sent (null for none), the Claude Code page's
   model-name module when `claude` is set, and `current` as the model the button names. */
function waits({ models, claude, current }) {
  const decl = /\n  const modelWaits = \(\) => [^\n]*;\n/.exec(PAGE)[0];
  return new Function('lastModels', 'MN', 'modelSel', `${decl}return modelWaits();`)(models, claude ? {} : null, { dataset: current ? { current } : {} });
}

test('the button says Loading models… before the list comes, unless a Claude Code conversation already names its model', () => {
  assert.equal(waits({ models: null, claude: true, current: '' }), true, 'a Claude Code page with no model named yet');
  assert.equal(waits({ models: null, claude: true, current: 'claude/claude-sonnet-4-5' }), false, 'its conversation named its model');
  assert.equal(waits({ models: { list: [] }, claude: true, current: '' }), false, 'the list came');
  assert.equal(waits({ models: null, claude: false, current: 'opencode/some-model' }), true, 'another page waits for the list');
  assert.equal(waits({ models: { list: [] }, claude: false, current: '' }), false, 'and stops waiting once the list came');
});

test('a newer reply, a pick on the page and an options message repaint the button through modelWaits; Codex\'s header repaints by whether the list came', () => {
  assert.match(PAGE, /else if \(MN && MN\.servedKey\(h\.served\) !== \(modelSel\.dataset\.served \|\| ''\)\) paintModelBtn\(modelWaits\(\)\);/, 'a newer reply');
  assert.match(PAGE, /modelSel\.dataset\.servedOff = MN\.servedKey\(head && head\.served\); paintModelBtn\(modelWaits\(\)\); \}/, 'a pick on the page');
  assert.match(PAGE, /optionSels\.effort\.hidden = true;\n\s*paintModelBtn\(modelWaits\(\)\);/, 'an options message');
  assert.match(PAGE, /repaintModel: \(\) => \{ paintModelBtn\(!lastModels\);/, 'Codex\'s header');
  assert.equal((PAGE.match(/paintModelBtn\(!lastModels\)/g) || []).length, 1, 'no other repaint waits for the list alone');
});
