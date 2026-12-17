// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stops of Tab in the model menu of a Claude Code or OpenCode page, as in the Claude Code panel's model menu, where
 * one Tab from the model button reaches the effort slider: the list of models, a box that scrolls and so a stop of Tab
 * of its own in Chromium, and the Effort label, a button, are passed over (media/chat.js), and the slider is a stop
 * (media/effort-slider.js attach). The rows of the list and its title are no stops, being no buttons. A Codex page's
 * menu keeps its stops as they are. The window step claude-model-menu-tab presses the keys.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ES = require('../../media/effort-slider.js');
const { el } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');

/* The part of chat.js from `from` up to `to`, which must both be there. */
function partOf(from, to) {
  const a = PAGE.indexOf(from);
  assert.ok(a >= 0, from);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(b > a, to);
  return PAGE.slice(a, b);
}

test('the menu holds the list of models after the filter box and the actions, all of it before the effort and the switches', () => {
  assert.match(PANEL, /<div id="modelMenu" role="dialog" aria-label="Models" hidden><input class="model-filter" [^>]*><div class="model-actions"><\/div><div class="model-list" role="listbox"><\/div><\/div>/);
  const menu = partOf('const modelMenu = $(\'modelMenu\');', 'function renderSwitches()');
  assert.match(menu, /const modelList = modelMenu\.querySelector\('\.model-list'\);/);
  assert.ok(menu.indexOf("modelMenu.appendChild(effortBox);") < menu.indexOf("modelMenu.appendChild(switchBox);"), 'the effort, then the switches, after the list');
});

test('on a Claude Code or OpenCode page the list is no stop of Tab; a Codex page\'s is left as it is', () => {
  const menu = partOf('const modelList = modelMenu.querySelector(\'.model-list\');', 'const modelTitle = ');
  const filter = menu.indexOf("if (AGENT === 'Claude Code' || AGENT === 'Codex') { modelFilter.hidden = true; modelMenu.tabIndex = -1; }");
  const list = menu.indexOf("if (AGENT !== 'Codex') modelList.tabIndex = -1;");
  assert.ok(filter >= 0, 'with no filter box the menu itself takes the keys, and no stop of Tab');
  assert.ok(list > filter, 'the list passed over by Tab, on every page but a Codex page\'s');
  assert.equal((PAGE.match(/modelList\.tabIndex\b/g) || []).length, 1, 'set once, nowhere put back');
  assert.doesNotMatch(PAGE, /modelList\.removeAttribute\('tabindex'\)/);
});

test('the Effort label stays a button for the pointer and is no stop of Tab where the levels are a slider', () => {
  const render = partOf('function renderEffort() {', '/* A Claude Code or OpenCode page\'s levels are one slider');
  assert.match(render, /const label = el\('button', 'model-effort-label'\);\n\s*label\.type = 'button';\n[\s\S]*?\n\s*if \(AGENT !== 'Claude Code'\) label\.title = 'Click for the next effort level';/);
  assert.match(render, /\n\s*if \(ES\) label\.tabIndex = -1;\n\s*label\.append\('Effort ', el\('span', 'model-effort-now', `\(\$\{e\.name\}\)`\)\);/);
  assert.ok(render.indexOf('if (ES) label.tabIndex = -1;') < render.indexOf('effortBox.replaceChildren(label, steps'), 'set before the label is put in the menu');
  assert.match(PAGE, /const ES = AGENT !== 'Codex' && window\.EffortSlider \? window\.EffortSlider : null;/, 'a slider on a Claude Code or OpenCode page, a Codex page\'s buttons left as they are');
  assert.match(PAGE, /if \(e\.target\.closest\('\.model-effort-label'\)\) \{\s*const next = now \? C\.nextEffort\(now\) : '';\s*if \(next\) pickEffort\(next\);/, 'a click on it still takes the next level');
  assert.match(PAGE, /modelMenu\.addEventListener\('mousedown', \(e\) => \{ if \(e\.target !== modelFilter\) e\.preventDefault\(\); \}\);/,
    'a press in the menu leaves the focus where it is, so the label and the list, focusable by the pointer now, never take it');
});

test('the rows of the list and its title are no stops of Tab, and the slider is one', () => {
  assert.match(PAGE, /function modelRow\(cls, name, desc, data, current\) \{\n\s*const row = el\('div', `menu-item \$\{cls\}/, 'a row is a div');
  assert.match(PAGE, /const modelTitle = el\('div', 'model-menu-title', 'Model'\);/);
  assert.doesNotMatch(partOf('function modelRow(', 'function renderModelMenu()'), /tabIndex|tabindex/, 'no row made a stop');
  const box = el('div');
  ES.attach(box, { values: [{ value: 'low', name: 'Low' }, { value: 'medium', name: 'Medium' }, { value: 'high', name: 'High' }], value: 'medium', name: 'Medium' }, { pick: () => {} });
  assert.deepEqual([box.getAttribute('role'), box.tabIndex], ['slider', 0], 'the slider a stop of Tab, the first in the menu');
});
