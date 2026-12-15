// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A click on the Effort label in the model list moves to the next effort level, round to the lowest, as the Claude
 * Code panel's effort row does (chat.js renderEffort, composer.js nextEffort).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const LEVELS = [{ value: '', name: 'Default (Medium)' }, ...['low', 'medium', 'high', 'xhigh', 'max'].map((v) => ({ value: v, name: v }))];

test('the next level after each, round to the lowest; the program\'s own counts as the level its name gives', () => {
  assert.deepEqual(['low', 'medium', 'high', 'xhigh', 'max'].map((value) => C.nextEffort({ values: LEVELS, value })), ['medium', 'high', 'xhigh', 'max', 'low']);
  assert.equal(C.nextEffort({ values: LEVELS, value: '' }), 'high', 'Default (Medium) goes to High');
  assert.equal(C.nextEffort({ values: [{ value: '', name: 'Default' }, { value: 'low', name: 'Low' }, { value: 'high', name: 'High' }], value: '' }), 'low',
    'a Default that names no level goes to the lowest');
  assert.equal(C.nextEffort({ values: [{ value: 'high', name: 'High' }], value: 'high' }), '', 'one level only: nothing to move to');
  assert.equal(C.nextEffort(null), '');
});

test('the label is a button, and its click sets the next level', () => {
  assert.match(PAGE, /const label = el\('button', 'model-effort-label'\);/);
  assert.match(PAGE, /if \(e\.target\.closest\('\.model-effort-label'\)\) \{\s*const next = now \? C\.nextEffort\(now\) : '';\s*if \(next\) pickEffort\(next\);/);
  assert.match(PAGE, /const pickEffort = \(value\) => \(CH \? CH\.pickEffort\(value\) : api\.postMessage\(\{ type: 'setOption', id: 'effort', value \}\)\);/, 'set as the agent\'s page sets it');
});
