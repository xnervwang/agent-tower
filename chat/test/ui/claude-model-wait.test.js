// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the model button's loading words as it is painted again (media/chat.js modelWaits): before the extension
 * sends its list of models the button says Loading models…, but once a Claude Code conversation names its model the
 * button keeps that name when an options message, a newer reply or a pick on the page paints it again before the list
 * comes. Other pages keep the loading words until the list comes, as before.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

/* The page's modelWaits, with the list `models` the extension sent (null for none), the Claude Code page's model name
   module when `claude`, and the model `current` the button names. */
function waits({ models, claude, current }) {
  const decl = /\n  const modelWaits = \(\) => [^\n]*;\n/.exec(PAGE)[0];
  return new Function('lastModels', 'MN', 'modelSel', `${decl}return modelWaits();`)(models, claude ? {} : null, { dataset: current ? { current } : {} });
}

test('the button says Loading models… before the list comes, unless a Claude Code conversation already names its model', () => {
  assert.equal(waits({ models: null, claude: true, current: '' }), true, 'a Claude Code page with no model named yet');
  assert.equal(waits({ models: null, claude: true, current: 'claude/claude-sonnet-4-5' }), false, 'its conversation named its model');
  assert.equal(waits({ models: { list: [] }, claude: true, current: '' }), false, 'the list came');
  assert.equal(waits({ models: null, claude: false, current: 'opencode/some-model' }), true, 'another page waits for the list as before');
  assert.equal(waits({ models: { list: [] }, claude: false, current: '' }), false, 'and not once it came');
});

test('a newer reply, a pick on the page and an options message paint the button by modelWaits, Codex\'s own repaint as before', () => {
  assert.match(PAGE, /else if \(MN && MN\.servedKey\(h\.served\) !== \(modelSel\.dataset\.served \|\| ''\)\) paintModelBtn\(modelWaits\(\)\);/, 'a newer reply');
  assert.match(PAGE, /modelSel\.dataset\.servedOff = MN\.servedKey\(head && head\.served\); paintModelBtn\(modelWaits\(\)\); \}/, 'a pick on the page');
  assert.match(PAGE, /optionSels\.effort\.hidden = true;\n\s*paintModelBtn\(modelWaits\(\)\);/, 'an options message');
  assert.match(PAGE, /repaintModel: \(\) => \{ paintModelBtn\(!lastModels\);/, 'Codex\'s header repaints as it did');
  assert.equal((PAGE.match(/paintModelBtn\(!lastModels\)/g) || []).length, 1, 'no other repaint waits for the list alone');
});
