// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for /focus, as the Claude Code panel takes it: bare it turns Focus view on or off, /focus on and /focus off set
 * it, and it is in the command menu of every page whether or not agentTower.chat.focusViewButton shows the button
 * under the message box, standing in for a program's /focus.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

test('/focus on and /focus off name what to set; anything else is no such command', () => {
  assert.equal(P.focusArg('/focus on'), 'on');
  assert.equal(P.focusArg('  /focus OFF '), 'off');
  assert.equal(P.focusArg('/focus'), '', 'bare, it is the menu command, which turns it over');
  assert.equal(P.focusArg('/focus maybe'), '');
  assert.equal(P.focusArg('/focusing on'), '');
});

test('the page sets Focus view from them, and /focus is in the menu without the button', () => {
  assert.match(PAGE, /own\(\{ name: 'focus', description: view\.focus \? 'Show the whole conversation again' : 'Show your messages and every reply, with tool calls folded', icon: 'eye', over: true,\n\s*run: \(\) => setFocusView\(!view\.focus\) \}\);/);
  assert.ok(!PAGE.includes("button('focus',"), 'not tied to the button showing');
  assert.match(PAGE, /const focusTo = P\.focusArg\(text\);\n\s*if \(focusTo\) \{[\s\S]{0,120}setFocusView\(focusTo === 'on'\);/);
  assert.match(PAGE, /function setFocusView\(on\) \{\n\s*focusOpen\.clear\(\);\n\s*if \(view\.focus === on\) \{ renderSide\(\); paintFocus\(\); return; \}\n\s*view = \{ \.\.\.view, focus: on \};[\s\S]{0,120}api\.postMessage\(\{ type: 'setFocusView', on: view\.focus \}\);/);
});
