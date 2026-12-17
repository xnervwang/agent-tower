// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that what test/vscode/chat/ui-features.json says of three Claude Code features holds for the window steps and
 * the stand-in claude program as they are:
 *   prompt suggestions  the feature no step reaches names each step whose stand-in turn sends a prompt suggestion, and
 *                       no other step
 *   a Write's card      the feature says the folder keeps the separators its path has, backslashes on Windows, as the
 *                       step claude-creates-file expects it (folderAsked)
 *   the 4 on the card   the feature says the step claude-focus-hides-number takes the focus to the message box, as the
 *                       step does, and neither says Esc gives it back: Esc in that box declines the request
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { chatSteps } = require('../../parts/77-ui-features');
const { CREATES, folderAsked } = require('./helper/stand-in-turns/claude-creates-file');

const TURNS = path.join(__dirname, 'helper', 'stand-in-turns');
const FEATURES = JSON.parse(fs.readFileSync(path.join(__dirname, 'ui-features.json'), 'utf8'));
const feature = (id) => FEATURES.find((f) => f.id === id) || {};
const STEPS = chatSteps(__dirname).byName;

test('the prompt suggestions feature names each step whose stand-in claude program sends a suggestion, and no other', () => {
  const sending = fs.readdirSync(TURNS).filter((f) => f.endsWith('.js'))
    .filter((f) => /["']prompt_suggestion["']/.test(fs.readFileSync(path.join(TURNS, f), 'utf8'))).map((f) => f.slice(0, -3)).sort();
  assert.ok(sending.length > 0, 'some stand-in turn sends a prompt suggestion');
  assert.deepEqual(sending.filter((s) => !STEPS.has(s)), [], 'each turn that sends one is named after its step');
  const said = feature('prompt-suggestions').notInWindow || '';
  const named = [...new Set([...said.matchAll(/[a-z0-9]+(?:-[a-z0-9]+)+/g)].map((m) => m[0]).filter((s) => STEPS.has(s)))].sort();
  assert.deepEqual(named, sending);
});

test('the Write card\'s feature says its folder keeps the separators its path has, as the step expects it', () => {
  const windows = folderAsked(CREATES.long, path.win32);
  assert.ok(windows.includes('\\') && !windows.includes('/'), `on Windows the step expects backslashes: ${windows}`);
  assert.match(feature('claude-creates-file').what, /its names between the separators its path has, backslashes on Windows/);
});

test('the 4\'s feature says the step takes the focus to the message box, and neither says Esc gives it back', () => {
  const step = fs.readFileSync(path.join(__dirname, 'lib', 'claude-focus-hides-number.js'), 'utf8');
  const what = feature('claude-focus-hides-number').what || '';
  assert.match(step, /locator\('#input'\)\.focus\(\)/, 'the step takes the focus to the message box');
  assert.match(what, /the 4 shows again once the focus is taken to the message box/);
  for (const [whose, text] of [['the feature', what], ['the step', step]]) {
    assert.doesNotMatch(text, /Esc gives the focus back/, `${whose} does not say Esc gives the focus back to the message box`);
  }
});
