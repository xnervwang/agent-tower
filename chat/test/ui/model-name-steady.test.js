// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the model button's label while a Claude Code turn runs (media/chat.js namesOneModel, keepsModelName,
 * applyHead, applyModels): a running turn names its model with the [1m] mark of its 1M window, and once the turn has
 * ended the program names it by its full id without the mark. The button keeps the name it already shows, so it does
 * not go back and forth between "Opus 5.5 (1M)" and "Opus 5.5" with each turn. For another model, after a row of that
 * model is picked on the page, and on another agent's page, the button takes the model as it is named.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const ID = 'claude/global.anthropic.claude-opus-5-5';

test('two different ids name one model once the provider, the [1m] mark and a Bedrock profile\'s region are removed', () => {
  assert.equal(P.namesOneModel(ID, `${ID}[1m]`), true);
  assert.equal(P.namesOneModel(`${ID}[1m]`, ID), true);
  assert.equal(P.namesOneModel(`${ID}[1M]`, ID), true, 'in either case');
  assert.equal(P.namesOneModel(ID, 'claude/claude-opus-5-5[1m]'), true, 'a turn that names it without the profile');
  assert.equal(P.namesOneModel(ID, 'claude/us.anthropic.claude-opus-5-5'), true, 'another region');
  assert.equal(P.namesOneModel(ID, ID), false, 'the same id twice does not count');
  assert.equal(P.namesOneModel(ID, 'claude/global.anthropic.claude-sonnet-5-5[1m]'), false, 'another model');
  assert.equal(P.namesOneModel('claude/default', 'claude/claude-opus-5-5'), false, 'the list\'s default row and a model');
  assert.equal(P.namesOneModel('', `${ID}[1m]`), false, 'no model named before');
  assert.equal(P.namesOneModel(`${ID}[2m]`, ID), false, 'no other mark');
});

/* The page's keepsModelName, run for agent `agent` with the button's model `current` and the row `picked` on the page. */
function keeps(agent, current, picked) {
  const decl = /\n  const keepsModelName = \(id\) => [\s\S]*?;\n/.exec(PAGE)[0];
  return new Function('AGENT', 'P', 'modelSel', 'modelPicked', `${decl}return keepsModelName;`)(agent, P, { dataset: { current } }, picked);
}

test('on a Claude Code page the button keeps its name when its model is named again with or without the mark, unless a row of that model was picked', () => {
  assert.equal(keeps('Claude Code', ID, '')(`${ID}[1m]`), true, 'a turn names it with the mark');
  assert.equal(keeps('Claude Code', ID, '')(ID), false, 'the same id');
  assert.equal(keeps('Claude Code', ID, '')('claude/claude-opus-5-5[1m]'), true, 'or without the profile');
  assert.equal(keeps('Claude Code', ID, '')('claude/global.anthropic.claude-sonnet-5-5'), false, 'another model');
  assert.equal(keeps('Claude Code', ID, `${ID}[1m]`)(`${ID}[1m]`), false, 'its 1M row picked on the page');
  assert.equal(keeps('Claude Code', `${ID}[1m]`, ID)(ID), false, 'and its row without the 1M mark picked');
  assert.equal(keeps('Claude Code', ID, 'claude/default')(`${ID}[1m]`), true, 'picking another row does not change this');
  assert.equal(keeps('OpenCode', ID, '')(`${ID}[1m]`), false, 'another agent\'s page');
});

test('both places that set the button\'s model ask keepsModelName first, and a pick on the page or the start of a turn sets the pick it checks', () => {
  assert.match(PAGE, /if \(running\(\)\) modelPicked = '';\n\s*if \(h\.model && modelSel\.dataset\.current !== h\.model\.id && !keepsModelName\(h\.model\.id\)\) \{\n\s*modelPicked = '';\n\s*modelSel\.dataset\.current = h\.model\.id;\n\s*paintModelBtn\(false\);/);
  assert.match(PAGE, /const named = \(head && head\.model && head\.model\.id\) \|\| m\.current \|\| '';\n\s*if \(!keepsModelName\(named\)\) modelSel\.dataset\.current = named;/);
  assert.match(PAGE, /models\.selection = row\.dataset\.modelId;\n\s*modelPicked = row\.dataset\.modelId;\n\s*api\.postMessage\(\{ type: 'setModel', id: row\.dataset\.modelId \}\);/);
  assert.ok(PAGE.indexOf("let modelPicked = '';") < PAGE.indexOf('const keepsModelName = (id) =>'));
});
