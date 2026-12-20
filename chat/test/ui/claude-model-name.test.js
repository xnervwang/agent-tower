// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The name a Claude Code page's model button gives a model of the program's list (media/claude-model-name.js), as the
 * Claude Code panel's button gives it: its Default by the model the program resolves it to, picked or run with no model
 * picked; a model named by its family alone the same way; any other by its own name. The engine hands each model's
 * resolved model to the chat panel, which hands it to the page, which names the button by it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const N = require('../../media/claude-model-name.js');
const { at: pageAt } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

test('a Claude model id is named by its family and version, with Fast and (1M) where its id says so', () => {
  const cases = [
    ['claude-opus-5-5', 'Opus 5.5'],
    ['global.anthropic.claude-opus-5-5', 'Opus 5.5'],
    ['eu.anthropic.claude-sonnet-4-5-20250929-v1:0', 'Sonnet 4.5'],
    ['arn:aws:bedrock:us-east-1:000000000000:inference-profile/us.anthropic.claude-haiku-4-5-20251001-v1:0', 'Haiku 4.5'],
    ['claude-opus-4-20250514', 'Opus 4'],
    ['claude-opus-5-5[1m]', 'Opus 5.5 (1M)'],
    ['global.anthropic.claude-sonnet-5-5[1m]', 'Sonnet 5.5 (1M)'],
    ['claude-opus-4-6-fast', 'Opus 4.6 Fast'],
    ['claude-opus-5-5-20260101-fast', 'Opus 5.5 Fast'],
    ['claude-fable-5-2', 'Fable 5.2'],
    ['CLAUDE-OPUS-5-5', 'Opus 5.5'],
    /* An unknown geography ahead of "anthropic." still holds the model's name after its dot. */
    ['xx.anthropic.claude-opus-5-5', 'Opus 5.5'],
  ];
  for (const [id, name] of cases) assert.equal(N.fromId(id, 'Default'), name, id);
});

test('an id that names no Claude model of a known family gives the fallback', () => {
  for (const id of ['', 'claude-stand-in-1', 'claude-3-5-sonnet-20241022', 'claude-opus-5-5-preview', 'claude-mythos-1', 'gpt-5.5', 'my claude-opus-5-5',
    'xclaude-opus-5-5', 'claude-opus-123']) {
    assert.equal(N.fromId(id, 'Default'), 'Default', JSON.stringify(id));
  }
  assert.equal(N.fromId(undefined, 'Model'), 'Model');
  assert.equal(N.fromId('claude-opus-5-5', '', { oneMillion: true }), 'Opus 5.5 (1M)', 'oneMillion adds (1M) to an id without the mark');
});

test("the list's Default is named by the model it resolves to; one it cannot name keeps its own name", () => {
  const def = { id: 'claude/default', name: 'Default (recommended)', description: 'Opus 5.5 · Most capable for complex work', resolvedModel: 'claude-opus-5-5' };
  assert.equal(N.pillName(def), 'Opus 5.5');
  assert.equal(N.pillName({ id: 'claude/default', name: 'Default', description: 'Use the default model (currently Opus 5.5) · Routes requests worldwide',
    resolvedModel: 'global.anthropic.claude-opus-5-5' }), 'Opus 5.5', 'the Default as Claude Code lists it on Bedrock');
  assert.equal(N.pillName({ ...def, resolvedModel: 'global.anthropic.claude-opus-5-5[1m]' }), 'Opus 5.5 (1M)');
  assert.equal(N.pillName({ ...def, name: 'Default (1M context)' }), 'Opus 5.5 (1M)', 'a Default named for a 1M window says (1M)');
  assert.equal(N.pillName({ ...def, resolvedModel: undefined }), '', 'a Default whose resolved model is not known (the aliases listed before any program ran)');
  assert.equal(N.pillName({ ...def, resolvedModel: 'claude-stand-in-1' }), '', 'a Default that resolves to no Claude model of a known family');
  assert.equal(N.pillName(null), '');
});

test('a model named by its family alone is named by the model it resolves to; any other keeps its own name', () => {
  assert.equal(N.pillName({ id: 'claude/sonnet', name: 'Sonnet', description: 'Sonnet 5.5 · Best for everyday tasks', resolvedModel: 'claude-sonnet-5-5' }), 'Sonnet 5.5');
  assert.equal(N.pillName({ id: 'claude/opus[1m]', name: 'Opus (1M context)', resolvedModel: 'claude-opus-5-5[1m]' }), 'Opus 5.5 (1M)');
  assert.equal(N.pillName({ id: 'claude/opus', name: 'Opus 5.5', resolvedModel: 'claude-opus-5-5' }), 'Opus 5.5', 'a name of a family and a version');
  assert.equal(N.pillName({ id: 'claude/global.anthropic.claude-opus-5-5[1m]', name: 'Opus 5.5', resolvedModel: 'global.anthropic.claude-opus-5-5' }), 'Opus 5.5',
    'the model the settings name with the [1m] mark, which the program resolves to the model without it');
  assert.equal(N.pillName({ id: 'claude/sonnet', name: 'Sonnet' }), '', 'a family name with no resolved model keeps the name the page gives it');
  assert.equal(N.pillName({ id: 'claude/claude-opus-4-8', name: 'Opus 4.8' }), '', 'a model listed by its id, with no resolved model');
  assert.equal(N.pillName({ id: 'claude/my-profile', name: 'Research profile', resolvedModel: 'claude-opus-5-5' }), '', 'a name that is not its family');
  assert.equal(N.pillName({ id: 'claude/opus', name: 'Opus for research', resolvedModel: 'claude-opus-5-5' }), '', 'a name with other words after its family');
  assert.equal(N.pillName({ id: 'claude/claude-stand-in-1[1m]', name: 'Stand-in (1M context)' }), '', 'a model of no known family');
});

test('the Default that resolves to the model a conversation runs with no model picked', () => {
  const list = [{ id: 'claude/default', name: 'Default', resolvedModel: 'claude-opus-5-5' }, { id: 'claude/sonnet', name: 'Sonnet', resolvedModel: 'claude-sonnet-5-5' }];
  assert.equal(N.defaultFor(list, 'claude/claude-opus-5-5'), list[0]);
  assert.equal(N.defaultFor(list, 'claude-opus-5-5'), list[0], 'an id without the provider prefix');
  assert.equal(N.defaultFor(list, 'claude/claude-opus-5-5[1m]'), list[0], 'the [1m] mark apart');
  const long = { ...list[0], resolvedModel: 'claude-opus-5-5[1m]' };
  assert.equal(N.defaultFor([long], 'claude/claude-opus-5-5'), long, 'a Default that resolves to the [1m] version of the model run');
  assert.equal(N.defaultFor(list, 'claude/claude-sonnet-5-5'), null, 'a model the Default does not resolve to');
  assert.equal(N.defaultFor(list, ''), null);
  assert.equal(N.defaultFor([list[1]], 'claude/claude-sonnet-5-5'), null, 'a list without a Default');
  assert.equal(N.defaultFor([{ id: 'claude/default', name: 'Default' }], 'claude/claude-opus-5-5'), null, 'a Default whose resolved model is not known');
  assert.equal(N.defaultFor(null, 'claude/claude-opus-5-5'), null);
});

test('the page loads it before chat.js, after the request card diff, and the pill takes its name first on a Claude Code page only', () => {
  assert.ok(pageAt('claude-model-name.js') > 0 && pageAt('claude-model-name.js') === pageAt('claude-card-diff.js') + 1 && pageAt('claude-model-name.js') < pageAt('chat.js'));
  const page = chatText.script();
  assert.match(page, /const MN = AGENT === 'Claude Code' && window\.ClaudeModelName \? window\.ClaudeModelName : null;/);
  const paint = page.slice(page.indexOf('function paintModelBtn(loading) {'), page.indexOf('modelSel.replaceChildren(', page.indexOf('function paintModelBtn(loading) {')));
  assert.match(paint, /const row = MN \? known \|\| MN\.defaultFor\(models\.list, current\) : null;/);
  assert.match(paint, /const pill = MN && current \? MN\.buttonName\(row, models\.list, served, current\) : null;/,
    'the words come from buttonName, which prefers the model a reply came from (tested in claude-model-button-name.test.js and claude-served-name.test.js)');
  assert.match(paint, /: current \? pill \? pill\.name \|\| \(SP \? SP\.UNKNOWN : 'Model'\) : \(known && listedName\(known\)\) \|\| /,
    "the panel's words on a Claude Code page; elsewhere the list's name for the model, or a name made from its id");
});

test('the chat panel hands the page each model\'s resolved model, and the engine the program\'s', async () => {
  assert.match(read('src', 'ui', 'chat-panel.js'),
    /\.\.\.\(typeof m\.resolvedModel === 'string' && m\.resolvedModel\.trim\(\) \? \{ resolvedModel: m\.resolvedModel\.trim\(\)\.slice\(0, 300\) \} : \{\}\),\n\s*\.\.\.\(typeof m\.promoListPrice === 'string'[^\n]*\n\s*\.\.\.\(m\.overflow === true[^\n]*\};\n\}/);
  const { createEngine } = require('../../../src/engines/claude');
  const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-model-name-'));
  try {
    fs.writeFileSync(path.join(storageDir, 'claude-models.json'), JSON.stringify({ 'Stand-in': [
      { value: 'default', resolvedModel: 'claude-opus-5-5', displayName: 'Default (recommended)', description: 'Opus 5.5 · Most capable for complex work', supportsEffort: true },
      { value: 'sonnet', resolvedModel: 'claude-sonnet-5-5', displayName: 'Sonnet', supportsEffort: true },
      { value: 'haiku', displayName: 'Haiku', supportsEffort: false },
    ] }));
    const engine = createEngine({ env: { ...process.env, CLAUDE_CONFIG_DIR: storageDir }, storageDir, channels: () => [{ name: 'Stand-in', program: process.execPath, args: [], env: {} }], log: () => {} });
    try {
      const models = await engine.listModels();
      assert.deepEqual(models.map((m) => [m.id, m.name, m.resolvedModel]),
        [['claude/default', 'Default (recommended)', 'claude-opus-5-5'], ['claude/sonnet', 'Sonnet', 'claude-sonnet-5-5'], ['claude/haiku', 'Haiku', undefined]]);
      assert.equal(N.pillName(models[0]), 'Opus 5.5', 'the page names the kept Default by the model it resolves to');
    } finally { await engine.dispose(); }
  } finally { fs.rmSync(storageDir, { recursive: true, force: true }); }
});
