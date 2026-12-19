// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The name a Claude Code page's model button gives once a reply came from another model than the one the row picked
 * resolves to (media/claude-model-name.js servedName), as the Claude Code panel's button names it then: the model the
 * reply came from, by a row of the list that has its name where there is one; a reply from the row's own model under
 * the provider's id keeps the row's name; a reply from before a pick no longer counts. The view keeps the model the
 * newest reply came from with the model the conversation was on then (view-model head().served), and the page names
 * the button by it (chat.js paintModelBtn).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const N = require('../../media/claude-model-name.js');
const vm = require('../../src/ui/view-model');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

/* Rows as Claude Code 2.1.347 lists them on Bedrock, by their shape in its answer to initialize. */
const row = (value, name, resolvedModel = value) => ({ id: `claude/${value}`, name, resolvedModel });
const LIST = [
  row('default', 'Default', 'us.anthropic.claude-opus-5-5'),
  row('us.anthropic.claude-sonnet-5-5', 'Sonnet'),
  row('us.anthropic.claude-sonnet-4-6', 'Sonnet 4.6'),
  row('us.anthropic.claude-sonnet-4-6[1m]', 'Sonnet 4.6 (1M context)'),
  row('us.anthropic.claude-opus-5-5', 'Opus'),
  row('us.anthropic.claude-opus-4-8', 'Opus 4.8'),
  row('us.anthropic.claude-opus-4-6-v1[1m]', 'Opus 4.6 (1M context)'),
  row('haiku', 'Haiku', 'us.anthropic.claude-haiku-4-5-20251001-v1:0'),
  { id: 'claude/my-profile', name: 'Research profile', resolvedModel: 'us.anthropic.claude-opus-5-5' },
];
const at = (value) => LIST.find((r) => r.id === `claude/${value}`);
/* The button's name for the row of `value` while the conversation is on `value` and its newest reply came from `served`. */
const named = (value, served, current = `claude/${value}`) => N.servedName(at(value), LIST, { model: served, on: current }, current);

test('with Default picked, a reply from another model of its family names that model; one from the model it resolves to keeps its name', () => {
  assert.equal(named('default', 'claude-opus-4-8'), 'Opus 4.8', 'the row of that model, Opus 4.8, names it');
  assert.equal(named('default', 'claude-opus-4-7'), 'Opus 4.7', 'a model the list has no row of is named by its id');
  assert.equal(named('default', 'claude-opus-5-5'), 'Opus 5.5', 'the model the Default resolves to, by the id the provider answers with');
  assert.equal(named('default', 'claude-opus-5-5-20261101'), 'Opus 5.5', 'and by a dated id of it');
  assert.equal(named('default', 'claude-opus-4-8-fast'), 'Opus 4.8 Fast');
});

test('a reply from a model of another family names that model', () => {
  assert.equal(named('default', 'claude-sonnet-5-5'), 'Sonnet 5.5');
  assert.equal(named('us.anthropic.claude-sonnet-5-5', 'claude-opus-5-5'), 'Opus 5.5');
  assert.equal(named('haiku', 'claude-sonnet-4-6'), 'Sonnet 4.6');
});

test('a row named by its family, or by family and version, is named by the model the reply came from when that is another', () => {
  assert.equal(named('us.anthropic.claude-sonnet-5-5', 'claude-sonnet-4-6'), 'Sonnet 4.6');
  assert.equal(named('us.anthropic.claude-sonnet-5-5', 'claude-sonnet-5-5'), '', 'its own model leaves the name pillName() gives, Sonnet 5.5');
  assert.equal(N.pillName(at('us.anthropic.claude-sonnet-5-5')), 'Sonnet 5.5');
  assert.equal(named('us.anthropic.claude-opus-4-8', 'claude-opus-5-5'), 'Opus 5.5');
  assert.equal(named('haiku', 'claude-haiku-4-5-20251001'), 'Haiku 4.5', 'the alias Haiku, its own model by the provider\'s dated id');
});

test("a reply from a 1M row's own model keeps its (1M); a row of a name of its own keeps it", () => {
  assert.equal(named('us.anthropic.claude-opus-4-6-v1[1m]', 'claude-opus-4-6'), '', 'the program runs that model: the name pillName() gives stays');
  assert.equal(N.pillName(at('us.anthropic.claude-opus-4-6-v1[1m]')), 'Opus 4.6 (1M)');
  assert.equal(named('us.anthropic.claude-opus-4-6-v1[1m]', 'claude-opus-4-8'), 'Opus 4.8', 'a reply from another Opus names it, without (1M)');
  assert.equal(named('my-profile', 'claude-opus-4-8'), '', 'a row named Research profile keeps its name whatever model replied');
});

test('a reply counts while the conversation is on the model it was on then', () => {
  const def = at('default');
  assert.equal(N.servedName(def, LIST, { model: 'claude-opus-4-8', on: 'claude/us.anthropic.claude-opus-5-5' }, 'claude/default'), '',
    'a pick of Default after the reply: the reply no longer counts');
  assert.equal(N.servedName(at('us.anthropic.claude-opus-5-5'), LIST, { model: 'claude-opus-4-8', on: 'claude/us.anthropic.claude-opus-5-5[1m]' },
    'claude/us.anthropic.claude-opus-5-5'), 'Opus 4.8', 'the same model with or without its window mark is one model');
  assert.equal(N.servedName(def, LIST, null, 'claude/default'), '', 'no reply yet');
  assert.equal(N.servedName(def, LIST, { model: '', on: 'claude/default' }, 'claude/default'), '');
  assert.equal(N.servedName(def, LIST, { model: 'claude-opus-4-8', on: '' }, 'claude/default'), '', 'a reply that came on no known model');
  assert.equal(N.servedName(def, LIST, { model: 'claude/claude-opus-4-8', on: 'claude/default' }, 'claude/default'), 'Opus 4.8',
    'the model as the page gets it, with the provider prefix');
});

test('a model the list has no row of is named by the model the reply came from, as the panel names an unlisted model', () => {
  const on = (id, served, list = LIST) => N.servedName(null, list, { model: served, on: id }, id);
  assert.equal(on('claude/us.anthropic.claude-opus-4-7', 'claude-opus-4-8'), 'Opus 4.8');
  /* The rows a page has before any program ran: aliases, with no resolved model. */
  const aliases = [{ id: 'claude/default', name: 'Default' }, { id: 'claude/opus', name: 'Opus' }, { id: 'claude/sonnet', name: 'Sonnet' }, { id: 'claude/haiku', name: 'Haiku' }];
  assert.equal(on('claude/us.anthropic.claude-opus-5-5', 'claude-opus-4-8', aliases), 'Opus 4.8');
  assert.equal(on('claude/us.anthropic.claude-opus-5-5', 'claude-opus-5-5', aliases), 'Opus 5.5');
  assert.equal(on('claude/global.anthropic.claude-opus-5-5[1m]', 'claude-opus-5-5', aliases), 'Opus 5.5 (1M)', 'its own model, its [1m] mark kept');
  assert.equal(on('claude/us.anthropic.claude-opus-5-5', 'gpt-5.5', aliases), '', 'a reply from no Claude model leaves the name the page gives');
  assert.equal(N.servedName(aliases[0], aliases, { model: 'claude-opus-4-8', on: 'claude/default' }, 'claude/default'), 'Opus 4.8',
    'the Default of those rows, which pillName() cannot name');
});

test("an id of the reply's model the panel cannot read is the previous model", () => {
  assert.equal(named('default', 'claude-opus-next-preview'), 'The previous model');
  assert.equal(named('default', 'gpt-5.5'), '', 'one that names no Claude family leaves the name pillName() gives');
});

test('servedKey tells one reply from another, and none from any', () => {
  assert.equal(N.servedKey({ model: 'claude-opus-4-8', on: 'claude/default', n: 3 }), 'claude-opus-4-8\nclaude/default\n3');
  assert.notEqual(N.servedKey({ model: 'claude-opus-4-8', on: 'claude/default', n: 1 }), N.servedKey({ model: 'claude-opus-4-8', on: 'claude/x', n: 1 }));
  assert.notEqual(N.servedKey({ model: 'claude-opus-4-8', on: 'claude/default', n: 1 }), N.servedKey({ model: 'claude-opus-4-8', on: 'claude/default', n: 2 }),
    'the next reply from the same model on the same one is another reply');
  for (const none of [undefined, null, {}, { model: '' }]) assert.equal(N.servedKey(none), '');
});

test("the view keeps the model the newest reply came from, with the model the conversation was on then and the reply's count", () => {
  const events = [
    { type: 'ui.agent', engine: 'claude' },
    { type: 'ui.model', model: { id: 'claude/default', name: 'Default' } },
    { type: 'turnStart', turnId: 't1', at: 1000, modelId: 'claude/default' },
  ];
  let s = vm.reduceAll(events, vm.initialState(), 1000);
  assert.equal(vm.head(s).served, undefined, 'no reply yet');
  s = vm.reduce(s, { type: 'usage', input: 1, output: 1, contextUsed: 10 }, 1100);
  assert.equal(vm.head(s).served, undefined, 'a usage that names no model');
  s = vm.reduce(s, { type: 'usage', input: 1, output: 1, contextUsed: 10, model: 'claude-opus-4-8' }, 1200);
  assert.deepEqual(vm.head(s).served, { model: 'claude-opus-4-8', on: 'claude/default', n: 1 });
  s = vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 1300 }, 1300);
  assert.deepEqual(vm.head(s).served, { model: 'claude-opus-4-8', on: 'claude/default', n: 1 }, 'it stays after the turn');
  s = vm.reduce(s, { type: 'ui.model', model: { id: 'claude/us.anthropic.claude-sonnet-5-5', name: 'Sonnet' } }, 1400);
  assert.deepEqual(vm.head(s).served, { model: 'claude-opus-4-8', on: 'claude/default', n: 1 }, 'a pick leaves it on the model it came on');
  s = vm.reduceAll([{ type: 'turnStart', turnId: 't2', at: 1500, modelId: 'claude/us.anthropic.claude-sonnet-5-5' },
    { type: 'usage', input: 1, output: 1, contextUsed: 10, model: 'claude-sonnet-4-6' }], s, 1600);
  assert.deepEqual(vm.head(s).served, { model: 'claude-sonnet-4-6', on: 'claude/us.anthropic.claude-sonnet-5-5', n: 2 }, 'the next reply takes its place');
});

test("a Claude Code page names its model button by the newest reply's model before the row's own name, and paints it again when that changes", () => {
  const body = PAGE.slice(PAGE.indexOf('function paintModelBtn('), PAGE.indexOf('const effortBox ='));
  assert.match(body, /modelSel\.dataset\.served = MN\.servedKey\(head && head\.served\)/);
  assert.match(body, /const served = servedNow\(\);/);
  assert.match(PAGE, /const servedNow = \(\) => \(MN && head && head\.served && modelSel\.dataset\.served !== \(modelSel\.dataset\.servedOff \|\| ''\) \? head\.served : null\);/,
    'a reply a pick left out does not name it');
  assert.match(body, /const pill = MN && current \? MN\.buttonName\(row, models\.list, served, current\) : null;/);
  assert.equal(N.buttonName(at('default'), LIST, { model: 'claude-opus-4-8', on: 'claude/default' }, 'claude/default').name, 'Opus 4.8',
    "buttonName gives servedName's name before the row's own");
  const apply = PAGE.slice(PAGE.indexOf('function applyHead('), PAGE.indexOf('paintQueued(h);', PAGE.indexOf('function applyHead(')));
  assert.match(apply, /else if \(MN && MN\.servedKey\(h\.served\) !== \(modelSel\.dataset\.served \|\| ''\)\) paintModelBtn\(modelWaits\(\)\);/);
});

test('a pick from the model list, of the row in use too, leaves the newest reply out of the name until the next one, as the panel\'s pick does', () => {
  const pick = PAGE.slice(PAGE.indexOf('function activateModelRow('), PAGE.indexOf('function activateModelRow(') + 1600);
  assert.match(pick, /\n\s*closeModels\(true\);\n[^\n]*\n[^\n]*\n\s*if \(MN && row\.dataset\.modelId\) \{ modelSel\.dataset\.servedOff = MN\.servedKey\(head && head\.served\); paintModelBtn\(modelWaits\(\)\); \}\n\s*if \(row\.dataset\.action === 'reload'\) \{/,
    'before the row is told apart: the row in use too, which is not sent as a pick');
  /* The page's rule, as paintModelBtn applies it: the reply left out until another comes. */
  const row = at('default');
  const first = { model: 'claude-opus-4-8', on: 'claude/default', n: 1 };
  const off = N.servedKey(first);
  const name = (served) => N.buttonName(row, LIST, served && N.servedKey(served) !== off ? served : null, 'claude/default').name;
  assert.equal(name(first), 'Opus 5.5', 'the reply the pick left out');
  assert.equal(name({ ...first, n: 2 }), 'Opus 4.8', 'the next reply, from the same model');
});
