// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's model menu, as the Claude Code panel's new look draws it: the word Model over the list, no box
 * to filter it, no group names, and the model in use checked in the list. While no model was picked here the
 * conversation runs the one Claude Code's settings name, and the menu checks Default, as the panel does. Once the
 * program runs a model that no row of the list names, the menu checks nothing (composer.js claudeCurrent,
 * claude-model-name.js unlisted, chat.js menuCurrent and renderModelMenu). An OpenCode page keeps its filter and
 * groups.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const MENU = PAGE.slice(PAGE.indexOf('  function renderModelMenu() {'), PAGE.indexOf('  const modelRows = () =>'));
const LIST = [{ id: 'claude/default' }, { id: 'claude/claude-sonnet-5-5' }, { id: 'claude/claude-opus-5-5[1m]' }, { id: 'claude/opus' }];

test('the model a Claude Code menu checks: the listed one the conversation runs, else Default', () => {
  assert.equal(C.claudeCurrent(LIST, 'claude/claude-sonnet-5-5'), 'claude/claude-sonnet-5-5', 'a model picked here');
  assert.equal(C.claudeCurrent(LIST, 'claude/opus'), 'claude/opus', 'an alias picked here');
  assert.equal(C.claudeCurrent(LIST, 'claude/claude-opus-5-5'), 'claude/claude-opus-5-5[1m]', 'the listed one only its context mark tells apart');
  assert.equal(C.claudeCurrent(LIST, 'claude/claude-opus-4-1'), 'claude/default', 'one the list does not have: Default');
  assert.equal(C.claudeCurrent(LIST, ''), 'claude/default', 'before the program names one');
  assert.equal(C.claudeCurrent([{ id: 'claude/claude-sonnet-5-5' }], 'claude/x'), '', 'no Default listed: none');
});

test('a Claude Code or Codex page draws no filter box; a Claude Code one no In use group and no group names; an OpenCode page keeps them', () => {
  assert.match(PAGE, /if \(AGENT === 'Claude Code' \|\| AGENT === 'Codex'\) \{ modelFilter\.hidden = true; modelMenu\.tabIndex = -1; \}/, 'no filter box');
  assert.match(MENU, /const current = menuCurrent\(\);/);
  assert.match(PAGE, /const menuCurrent = \(\) => \{\n\s*const given = modelSel\.dataset\.current \|\| '';\n(?:\s*\/\*[\s\S]*?\*\/\n)?\s*if \(MN && MN\.unlisted\(models\.list, given\)\) return given;\n\s*return \(AGENT === 'Claude Code' \? C\.claudeCurrent\(models\.list, given, models\.selection\) : C\.listedCurrent\(models\.list, given\)\) \|\| given;\n\s*\};/,
    'a model that no row names leaves the menu with nothing checked');
  assert.match(MENU, /if \(AGENT !== 'Claude Code' && current && !query && !models\.list\.some\(\(x\) => x\.id === current\)\) \{\n\s*out\.push\(section\('In use'/, 'In use on another agent\'s page only');
  assert.match(MENU, /if \(AGENT !== 'Claude Code'\) g\.append\(el\('div', 'model-group-label', label\)\);\n\s*g\.append\(\.\.\.families\);/, 'group names on another agent\'s page only');
});

test('the keys move through a Claude Code menu with no filter, and choosing the checked model changes nothing', () => {
  assert.match(PAGE, /\n {4}\(MF \? keyHolder\(\) : modelFilter\.hidden \? modelMenu : modelFilter\)\.focus\(\);\n {2}\}/,
    'the model button keeps the keys, as the panel\'s (model-menu-focus.js); a Codex page\'s menu itself takes them');
  assert.match(PAGE, /modelFilter\.addEventListener\('keydown', modelKeys\);\n(?:\s*\/\*[\s\S]*?\*\/\n)?\s*if \(modelFilter\.hidden && !MF\) modelMenu\.addEventListener\('keydown', modelKeys\);/);
  assert.match(PAGE, /modelSel\.addEventListener\('keydown', menuKeys\);/, 'on a Claude Code page the keys pressed on the model button');
  assert.match(PAGE, /\} else if \(row\.dataset\.modelId && row\.dataset\.modelId !== menuCurrent\(\)\) \{/, 'Default checked for the settings\' model is not sent as a pick');
});
