// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* An effort CLAUDE_CODE_EFFORT_LEVEL fixes says so when hovered, on the model pill and where efforts are picked
   (media/agent-own.js effortFixedNote, media/chat.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const O = require('../../media/agent-own.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();

test('the hover names the variable, and says nothing for an effort picked on the page', () => {
  assert.equal(O.effortFixedNote('CLAUDE_CODE_EFFORT_LEVEL'),
    'Set by CLAUDE_CODE_EFFORT_LEVEL: every turn runs at this effort. Remove the variable to pick one here.');
  for (const none of [undefined, null, '', '  ', 3]) assert.equal(O.effortFixedNote(none), '', String(none));
});

test('the Claude Code engine\'s Effort option, fixed by the variable, carries the name the hover needs', () => {
  const { shown, VAR } = require('../../../src/engines/claude/effort-env.js');
  const effort = { id: 'effort', name: 'Effort', value: 'high', values: [{ value: 'low', name: 'Low' }, { value: 'high', name: 'High' }] };
  const [fixed] = shown([effort], 'low');
  assert.deepEqual([fixed.fixedBy, fixed.values], [VAR, [{ value: '', name: 'Low (CLAUDE_CODE_EFFORT_LEVEL)' }]]);
  assert.equal(O.effortFixedNote(fixed.fixedBy).startsWith(`Set by ${VAR}:`), true);
  assert.equal(shown([effort], '')[0].fixedBy, undefined, 'an effort no variable fixes has none');
});

test('the page puts it on the model pill\'s hover and on the efforts in the model list', () => {
  assert.match(PAGE, /name: \(at && \(at\.name \|\| at\.value\)\) \|\| value, fixed: O\.effortFixedNote\(o\.fixedBy\)(?: \}|, )/);
  assert.match(PAGE, /\$\{effort && effort\.fixed \? `\\n\$\{effort\.fixed\}` : ''\}/);
  assert.match(PAGE, /if \(e\.fixed\) b\.title = e\.fixed;/);
  assert.match(PAGE, /effortBox\.title = e\.fixed \|\| \(AGENT === 'Claude Code' \? 'Set how hard the model tries' : ''\);/);
});
