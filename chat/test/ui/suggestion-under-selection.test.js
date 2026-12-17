// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's prompt suggestion and the editor's selection, as the Claude Code panel decides between them: while the
 * editor has lines selected and the page does not have the keyboard, the empty, idle message box says Ask Claude and
 * the keys that bring the selection in, not the suggestion; the page's focus and the selection set the placeholder
 * again.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

test('the suggestion shows unless the editor has a selection and the page does not have the keyboard', () => {
  const s = 'run the tests';
  assert.equal(C.suggestionShows({ suggestion: s, busy: false, selection: false, pageFocused: true }), true);
  assert.equal(C.suggestionShows({ suggestion: s, busy: false, selection: false, pageFocused: false }), true, 'unfocused, no selection');
  assert.equal(C.suggestionShows({ suggestion: s, busy: false, selection: true, pageFocused: true }), true, 'a selection while the page has the keyboard');
  assert.equal(C.suggestionShows({ suggestion: s, busy: false, selection: true, pageFocused: false }), false, 'a selection while the editor has the keyboard');
  assert.equal(C.suggestionShows({ suggestion: s, busy: true, selection: false, pageFocused: true }), false, 'not while a turn runs');
  assert.equal(C.suggestionShows({ suggestion: '', busy: false, selection: false, pageFocused: true }), false, 'none to show');
  assert.equal(C.suggestionShows(), false);
});

test('the page asks it for the placeholder and sets the placeholder again on focus, blur and a new selection', () => {
  assert.match(PAGE, /if \(C\.suggestionShows\(\{ suggestion, busy, selection: !!editorCtx\.selection, pageFocused: document\.hasFocus\(\) \}\)\) input\.placeholder = suggestion;/);
  assert.match(PAGE, /function suggestionMoves\(\) \{\n\s*if \(suggestion && !input\.value\) placeholder\(\);\n\s*\}\n\s*window\.addEventListener\('focus', suggestionMoves\);\n\s*window\.addEventListener\('blur', suggestionMoves\);/);
  assert.match(PAGE, /renderAttachments\(\);\n\s*suggestionMoves\(\);\n\s*paintInputHint\(\);\n\s*\}/, 'a new selection from the editor');
});
