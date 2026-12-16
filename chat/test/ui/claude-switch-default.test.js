// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line across a Claude Code page's log on a switch of model names the Default as the Claude Code panel's line does:
 * by the model the program says it set ("Set model to `claude-opus-5-5`"), so picking Default from the model menu reads
 * "Switched to Opus 5.5", the name the model button gives it, and not "Switched to Default". Any other model keeps the
 * name its row in the model list gives it (media/claude-model-name.js switchName, chat.js fillOther).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const N = require('../../media/claude-model-name.js');
const vm = require('../../src/ui/view-model');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

const DEFAULT = { id: 'claude/default', name: 'Default (recommended)', description: 'Opus 5.5 · Most capable for complex work', resolvedModel: 'claude-opus-5-5' };
const SONNET = { id: 'claude/sonnet', name: 'Sonnet', description: 'Sonnet 5.5 · Best for everyday tasks', resolvedModel: 'claude-sonnet-5-5' };

test('the Default is named by the model the program says it set, with or without its code marks', () => {
  assert.equal(N.switchName(DEFAULT, 'default', 'Set model to claude-opus-5-5'), 'Opus 5.5');
  assert.equal(N.switchName(DEFAULT, 'default', 'Set model to `claude-opus-5-5`'), 'Opus 5.5');
  assert.equal(N.switchName(DEFAULT, 'default', 'Set model to claude-opus-5-5 for this session only'), 'Opus 5.5', 'words after the model');
  assert.equal(N.switchName(DEFAULT, 'default', 'Set model to claude-opus-5-5[1m]'), 'Opus 5.5 (1M)');
  assert.equal(N.switchName(DEFAULT, 'default', 'Set model to global.anthropic.claude-sonnet-5-5'), 'Sonnet 5.5',
    'the model the program set, which may not be the one the list resolved the Default to when it was read');
});

test('a Default the program names no Claude model for is named by the model the list resolves it to', () => {
  assert.equal(N.switchName(DEFAULT, 'default', ''), 'Opus 5.5', 'no line of the program');
  assert.equal(N.switchName(DEFAULT, 'default', 'Set model to Default (recommended)'), 'Opus 5.5');
  assert.equal(N.switchName(DEFAULT, 'default', 'Set model to claude-stand-in-1'), 'Opus 5.5', 'a model of no known family');
  assert.equal(N.switchName({ ...DEFAULT, resolvedModel: undefined }, 'default', 'Set model to Default'), '',
    'nothing to name it by: the line keeps the name the list gives it');
});

test('a switch to Default before the model list names it takes the name the program said', () => {
  assert.equal(N.switchName(undefined, 'default', 'Set model to `claude-opus-5-5`'), 'Opus 5.5');
  assert.equal(N.switchName(undefined, 'claude/default', 'Set model to claude-opus-5-5'), 'Opus 5.5');
  assert.equal(N.switchName(undefined, 'default', ''), '');
});

test('any other model keeps the name its row gives it', () => {
  assert.equal(N.switchName(SONNET, 'sonnet', 'Set model to `sonnet (claude-sonnet-5-5)`'), '');
  assert.equal(N.switchName(SONNET, 'sonnet', 'Set model to claude-sonnet-5-5'), '');
  assert.equal(N.switchName(undefined, 'claude-opus-5-5', 'Set model to claude-opus-5-5'), '', 'a model id the list does not hold');
  assert.equal(N.switchName(undefined, '', 'Set model to claude-opus-5-5'), '');
});

test("the line takes the program's words on the switch, on a Claude Code page only, before the row's name", () => {
  const item = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 2 },
    { type: 'other', kind: 'localCommand', id: 'local:u-default', title: 'Set model to claude-opus-5-5', text: 'Set model to `claude-opus-5-5`',
      detail: { command: 'model', args: 'default' }, status: 'done', at: 5 }], vm.initialState(), 5).items.find((it) => it.kind === 'other');
  assert.equal(item.switchedTo, 'default');
  assert.equal(N.switchName(DEFAULT, item.switchedTo, item.title || item.text), 'Opus 5.5', 'what the page names it by');
  const fill = PAGE.slice(PAGE.indexOf("if (entry.line === 'switch') {"), PAGE.indexOf("if (entry.line === 'line') {"));
  assert.match(fill, /const named = MN \? MN\.switchName\(known, id, item\.title \|\| item\.text\) : '';/);
  assert.match(fill, /put\(entry\.lineLabel, `Switched to \$\{named \|\| \(known && listedName\(known\)\) \|\| P\.modelLabel\(id\)\}`\);/);
  assert.match(PAGE, /const MN = AGENT === 'Claude Code' && window\.ClaudeModelName \? window\.ClaudeModelName : null;/, 'an OpenCode or Codex page keeps its names');
});
