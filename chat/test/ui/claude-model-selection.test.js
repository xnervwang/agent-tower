// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row a Claude Code page's model menu checks when the conversation's choice is Default: no model picked and none
 * named in Claude Code's settings. The Claude Code panel checks Default then, also on Bedrock, where the model Default
 * resolves to (Opus 5.5's inference profile) is listed on a row of its own and is the model the conversation runs
 * (composer.js claudeCurrent). The choice comes from the conversation (src/engines/claude/conversation.js
 * modelSelection) with the page's list (chat-panel.js postModels), and a pick on the page is the choice at once
 * (chat.js activateModelRow).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'ui', 'chat-panel.js'), 'utf8');
/* Claude Code 2.1.347's list on Bedrock with no model in the settings: Default resolves to the profile Opus is listed by. */
const OPUS = 'claude/us.anthropic.claude-opus-5-5';
const SONNET = 'claude/us.anthropic.claude-sonnet-5-5';
const LIST = [{ id: 'claude/default', resolvedModel: 'us.anthropic.claude-opus-5-5' }, { id: OPUS }, { id: SONNET }, { id: 'claude/global.anthropic.claude-opus-5-5[1m]' }];

test('Default chosen: the menu checks Default, also when the model it resolves to has a row of its own', () => {
  assert.equal(C.claudeCurrent(LIST, OPUS, 'claude/default'), 'claude/default', 'nothing picked, none in the settings');
  assert.equal(C.claudeCurrent(LIST, '', 'claude/default'), 'claude/default', 'before the program names the model it runs');
  assert.equal(C.claudeCurrent(LIST, SONNET, 'claude/default'), 'claude/default', 'Default chosen while a turn runs on another model');
});

test('another choice: the row of the model the conversation runs, as before', () => {
  assert.equal(C.claudeCurrent(LIST, OPUS, OPUS), OPUS, 'Opus picked: its own row, not Default');
  assert.equal(C.claudeCurrent(LIST, SONNET, SONNET), SONNET, 'Sonnet picked');
  assert.equal(C.claudeCurrent(LIST, 'claude/global.anthropic.claude-opus-5-5', 'claude/global.anthropic.claude-opus-5-5[1m]'), 'claude/global.anthropic.claude-opus-5-5[1m]',
    'the settings naming a model with its context mark: that row');
  assert.equal(C.claudeCurrent(LIST, OPUS), OPUS, 'a host that tells no choice: the row of the model it runs');
  assert.equal(C.claudeCurrent([{ id: OPUS }], OPUS, 'claude/default'), OPUS, 'no Default listed: the row of the model it runs');
});

test('the page takes the choice with its list and makes a pick the choice at once; the panel sends it', () => {
  assert.match(PAGE, /models = \{ list, free, error: m\.error \? String\(m\.error\) : '', selection: typeof m\.selection === 'string' \? m\.selection : '',\n\s*saved: typeof m\.saved === 'string' \? m\.saved : '' \};/,
    'the list\'s message gives the choice');
  assert.match(PAGE, /\} else if \(row\.dataset\.modelId && row\.dataset\.modelId !== menuCurrent\(\)\) \{\n(\s*\/\*[^\n]*\*\/\n)?\s*models\.selection = row\.dataset\.modelId;\n\s*modelPicked = row\.dataset\.modelId;\n\s*api\.postMessage\(\{ type: 'setModel', id: row\.dataset\.modelId \}\);/,
    'a row picked is the choice before the pick is sent');
  assert.match(PANEL, /selection = typeof this\.conversation\.modelSelection === 'function' \? String\(this\.conversation\.modelSelection\(\) \|\| ''\) : '';/, 'the panel asks the conversation');
  assert.match(PANEL, /this\.post\(\{ type: 'models', models: \[\.\.\.shown, \.\.\.lockedRows\]\.map\(modelForPage\), current, \.\.\.\(selection \? \{ selection \} : \{\}\), \.\.\.\(saved \? \{ saved \} : \{\}\), error: this\.modelsError \}\);/,
    'and sends the choice with the list, only when there is one');
});
