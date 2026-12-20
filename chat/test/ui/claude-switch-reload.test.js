// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line across a Claude Code page's log on a switch of model reads the same after the window reloads as it did
 * before. A reloaded page draws its log (reset) before the model list comes (models), so a line on a switch to a model
 * the list names by an alias ("sonnet", as Claude Code lists a model its settings pick for the family) has no row to be
 * named by when it is drawn. It is named by what the program said it set ("Set model to `sonnet (claude-sonnet-5-5)`",
 * media/claude-model-name.js setName) until the list comes, and by the list's row once it does (chat.js applyModels):
 * "Switched to Sonnet 5.5" both times, never "Switched to sonnet". The Default's line keeps the name switchName gives it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const N = require('../../media/claude-model-name.js');
const C = require('../../media/composer.js');
const P = require('../../media/chat.js');
const vm = require('../../src/ui/view-model');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

/* The list as Claude Code gives it when its settings pick a model for each family: the family's alias is the row. */
const LIST = [
  { id: 'claude/default', name: 'Default', description: 'Use the default model (currently Opus 5.5)', resolvedModel: 'claude-opus-5-5' },
  { id: 'claude/sonnet', name: 'Sonnet 5.5', description: 'Custom Sonnet model (claude-sonnet-5-5)', resolvedModel: 'claude-sonnet-5-5' },
  { id: 'claude/us.anthropic.claude-fable-5-2', name: 'Fable', description: 'Fable 5.2 · For your toughest challenges', resolvedModel: 'us.anthropic.claude-fable-5-2' },
  { id: 'claude/opusplan', name: 'Opus Plan Mode', description: 'Opus in plan mode, else Sonnet', resolvedModel: 'claude-opus-5-5' },
];

/* The items of the switches the host kept, as the view model makes them of the program's lines between turns. */
function switches(lines) {
  const events = [{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 2 }];
  lines.forEach(([args, said], i) => events.push({ type: 'other', kind: 'localCommand', id: `local:u${i}`, title: said.replace(/`/g, ''), text: said,
    detail: { command: 'model', args }, status: 'done', at: 3 + i }));
  return vm.reduceAll(events, vm.initialState(), 10).items.filter((it) => it.kind === 'other');
}

/* The page's switch branch of fillOther and its applyModels, taken from chat.js and run on a page of `agent` with
   nothing else of the page: lines drawn, then the list coming. */
function pageOf(agent) {
  const branch = PAGE.slice(PAGE.indexOf("if (entry.line === 'switch') {"), PAGE.indexOf("if (entry.line === 'line') {"));
  const at = PAGE.indexOf('  function applyModels(m) {');
  const apply = PAGE.slice(at, PAGE.indexOf('\n  }\n', at) + 4);
  const listed = /const listedName = \(m\) => .*;/.exec(PAGE)[0];
  const keeps = /\n  const keepsModelName = \(id\) => [\s\S]*?;\n/.exec(PAGE)[0];
  assert.ok(branch.length > 0 && apply.length > 0 && listed && keeps, 'chat.js contains the switch branch, applyModels, listedName and keepsModelName');
  // eslint-disable-next-line no-new-func
  return new Function('C', 'P', 'N', 'AGENT', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n
    let models = { list: [], free: false, error: '', selection: '' };
    const head = null;
    const modelSel = { dataset: {} };
    const MN = AGENT === 'Claude Code' ? N : null;
    const nodes = new Map();
    const put = (node, text) => { node.textContent = text; };
    function paintModelBtn() {}
    function renderModelMenu() {}
    let modelPicked = '';
    ${keeps}
    ${listed}
    function fillOther(entry, item) {
      ${branch}
    }
    ${apply}
    function draw(item) {
      const entry = { line: 'switch', item, el: { title: '' }, lineLabel: { textContent: '' } };
      nodes.set(item.id, entry);
      fillOther(entry, item);
      return entry;
    }
    return { draw, applyModels, lines: () => [...nodes.values()].map((e) => e.lineLabel.textContent) };`)(C, P, N, agent);
}

test('the name of the model the program says it set, by its id', () => {
  assert.equal(N.setName('Set model to `sonnet (claude-sonnet-5-5)`'), 'Sonnet 5.5', 'an alias and the model it runs');
  assert.equal(N.setName('Set model to sonnet (claude-sonnet-5-5)'), 'Sonnet 5.5', 'its line without code marks, as the item\'s title');
  assert.equal(N.setName('Set model to `us.anthropic.claude-sonnet-5-5`'), 'Sonnet 5.5', 'an inference profile alone');
  assert.equal(N.setName('Set model to `sonnet (us.anthropic.claude-sonnet-4-5-20250929-v1:0)`'), 'Sonnet 4.5', 'the model the alias runs, not the alias');
  assert.equal(N.setName('Set model to `sonnet[1m] (claude-sonnet-5-5[1m])`'), 'Sonnet 5.5 (1M)');
  assert.equal(N.setName('Set model to `claude-opus-5-5` for this session only'), 'Opus 5.5', 'words after the model');
  assert.equal(N.setName('  Set model to claude-fable-5-2\n'), 'Fable 5.2');
  assert.equal(N.setName('Set model to `opusplan (claude-opus-5-5)`'), 'Opus 5.5');
  assert.equal(N.setName('Set model to `sonnet`'), '', 'an alias alone names no model');
  assert.equal(N.setName('Set model to Default (recommended)'), '');
  assert.equal(N.setName('Set model to claude-stand-in-1'), '', 'a model of no known family');
  assert.equal(N.setName('Kept model as claude-opus-5-5'), '', 'no switch');
  assert.equal(N.setName(''), '');
  assert.equal(N.setName(undefined), '');
});

test('a line on a switch to an alias drawn before the list came reads the model the program set, then its row once the list comes', () => {
  const items = switches([['sonnet', 'Set model to `sonnet (claude-sonnet-5-5)`'], ['default', 'Set model to `claude-opus-5-5`']]);
  assert.deepEqual(items.map((it) => it.switchedTo), ['sonnet', 'default']);
  const page = pageOf('Claude Code');
  for (const it of items) page.draw(it);
  assert.deepEqual(page.lines(), ['Switched to Sonnet 5.5', 'Switched to Opus 5.5'], 'drawn before the list, as a reloaded page draws them');
  page.applyModels({ models: LIST, current: 'claude/default' });
  assert.deepEqual(page.lines(), ['Switched to Sonnet 5.5', 'Switched to Opus 5.5'], 'named again once the list came');
  const live = pageOf('Claude Code');
  live.applyModels({ models: LIST, current: 'claude/default' });
  for (const it of items) live.draw(it);
  assert.deepEqual(live.lines(), page.lines(), 'as the lines drawn while the list was there read');
});

test('a line the program\'s words cannot name is named again by its row once the list comes', () => {
  const items = switches([['opusplan', 'Set model to `opusplan`'], ['us.anthropic.claude-fable-5-2', 'Set model to `us.anthropic.claude-fable-5-2`']]);
  const page = pageOf('Claude Code');
  for (const it of items) page.draw(it);
  assert.deepEqual(page.lines(), ['Switched to opusplan', 'Switched to Fable 5.2'], 'before the list: the id where no model can be read from it');
  page.applyModels({ models: LIST, current: 'claude/default' });
  assert.deepEqual(page.lines(), ['Switched to Opus Plan Mode', 'Switched to Fable 5.2'], 'its row\'s name once the list came');
  page.applyModels({ models: [], current: '' });
  assert.deepEqual(page.lines(), ['Switched to opusplan', 'Switched to Fable 5.2'], 'a list without its row leaves it to the program\'s words again');
});

test('the row the list has goes before the program\'s words, as it did before', () => {
  const [item] = switches([['sonnet', 'Set model to `sonnet (us.anthropic.claude-sonnet-4-5-20250929-v1:0)`']]);
  const page = pageOf('Claude Code');
  page.applyModels({ models: LIST, current: 'claude/default' });
  page.draw(item);
  assert.deepEqual(page.lines(), ['Switched to Sonnet 5.5'], 'named by its row');
});

test('an OpenCode page keeps its names, a Codex page draws no lines again', () => {
  const [item] = switches([['sonnet', 'Set model to `sonnet (claude-sonnet-5-5)`']]);
  const open = pageOf('OpenCode');
  open.draw(item);
  assert.deepEqual(open.lines(), ['Switched to sonnet'], 'the program\'s words are read on a Claude Code page only');
  open.applyModels({ models: LIST, current: '' });
  assert.deepEqual(open.lines(), ['Switched to Sonnet 5.5']);
  const codex = pageOf('Codex');
  codex.draw(item);
  codex.applyModels({ models: LIST, current: '' });
  assert.deepEqual(codex.lines(), ['Switched to sonnet'], 'applyModels leaves a Codex page\'s lines alone');
  assert.match(PAGE, /if \(LOOK === 'panel'\) for \(const x of nodes\.values\(\)\) if \(x\.line === 'switch' && x\.item\) fillOther\(x, x\.item\);/);
});
