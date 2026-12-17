// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The figures over the rows of a Claude Code page. A cost the program counts after a reply's own usage, as when a
 * request it waited on is answered, goes on the newest of that reply's calls alone, as Claude Code Plus writes it on
 * the newest row only (view-model newestCalls). An answered question's row keeps its call's figures when a setting
 * writes them again (chat.js figuresFrom).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('../../src/ui/view-model');

const calls = (s) => s.items.filter((it) => it.kind === 'tool').map((it) => [it.input && it.input.file_path, it.callFigures]);
const turn = (engine, names) => [
  { type: 'ui.agent', engine },
  { type: 'turnStart', turnId: 't1', at: 1000, modelId: 'claude/claude-opus-5-5', effort: 'medium' },
  ...names.map((n, i) => ({ type: 'toolCall', id: `e${i}`, name: 'Edit', input: { file_path: n }, at: 1100 + i })),
  { type: 'usage', input: 10, output: 5, contextUsed: 20000, contextWindow: 1000000 },
  { type: 'usage', input: 0, output: 0, costUsd: 0.12 },
];

for (const names of [['c.txt', 'd.txt'], ['b.txt', 'c.txt', 'd.txt']]) {
  test(`a cost read once a request is answered goes on the newest of ${names.length} calls alone`, () => {
    const s = vm.reduceAll(turn('claude', names), vm.initialState(), 2000);
    const rows = calls(s);
    assert.equal(rows.length, names.length);
    for (const [name, figures] of rows.slice(0, -1)) assert.doesNotMatch(figures, /cost/, `${name} has no cost`);
    assert.match(rows[rows.length - 1][1], /cost \$0\.120/, 'the newest call has the cost');
  });
}

test("another agent's page keeps the cost on each of the newest reply's calls", () => {
  const s = vm.reduceAll(turn('opencode', ['c.txt', 'd.txt']), vm.initialState(), 2000);
  for (const [, figures] of calls(s)) assert.match(figures, /cost/);
});

test("a setting's change writes an answered question's figures from its call, not from the question", () => {
  const src = fs.readFileSync(path.join(__dirname, '../../media/chat.js'), 'utf8');
  assert.match(src, /asked\.figuresFrom = item; callFiguresInto\(asked, item\)/, 'the question row records the call it shows');
  assert.match(src, /if \(e\.callFigures\) callFiguresInto\(e, e\.figuresFrom \|\| e\.item\)/, 'the parts message writes from it');
});

test("a call's time line on a Claude Code page breaks only after a \"·\", so that no wrapped line begins with one", () => {
  const css = fs.readFileSync(path.join(__dirname, '../../media/chat.css'), 'utf8');
  const rule = (sel) => { const i = css.indexOf(`\n${sel} {`); assert.ok(i >= 0, sel); return css.slice(i, css.indexOf('}', i)); };
  const page = 'body:not([data-agent="Codex"])';
  assert.match(rule(`${page} .meta > .call-figures`), /white-space: nowrap;/, 'no break between the parts and the dots');
  assert.match(rule(`${page} .meta > .call-figures > :is(.fig-sep, .dur-sep)::after`), /content: '\\200b';\n\s*white-space: normal;/, 'a break that shows nothing after each dot');
  assert.match(rule(`${page}:not([data-off~="timestamps"]) .meta > .elapsed + .call-figures::before`), /content: '\\00a0\\00b7\\00a0\\200b';/,
    'the dot after the delay keeps to the delay, the break after it');
  assert.ok(css.indexOf(`\n${page} .meta > .call-figures {`) > css.indexOf('\n.meta > .call-figures {'), 'after the rule every page shares');
});

const rowsOf = (s) => s.items.filter((it) => ['tool', 'text', 'figures'].includes(it.kind))
  .map((it) => (it.kind === 'tool' ? ['tool', it.callFigures] : it.kind === 'text' ? ['text', it.rowModel] : ['reply', it.text]));
const reopened = (engine) => [
  { type: 'ui.agent', engine },
  { type: 'turnStart', turnId: 't1', at: 1000, modelId: 'claude/claude-opus-5-5', effort: 'medium' },
  { type: 'text', delta: 'Step one.', at: 1100 },
  { type: 'toolCall', id: 'r1', name: 'Read', input: { file_path: 'a.txt' }, at: 1200 },
  { type: 'toolResult', id: 'r1', content: 'ok', at: 1300 },
  { type: 'text', delta: 'Done.', at: 1400 },
  { type: 'usage', input: 10, output: 5, contextUsed: 20000, contextWindow: 1000000, costUsd: 0.133, model: 'claude-opus-5-5', replayed: true },
  { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 3000 },
];

test("a reopened conversation's rows show the model alone, the context and cost only on the reply that kept them", () => {
  const s = vm.reduceAll(reopened('claude'), vm.initialState(), 4000);
  const rows = rowsOf(s);
  for (const [kind, figures] of rows.filter(([k]) => k !== 'reply')) assert.doesNotMatch(String(figures), /ctx|cost/, `the ${kind} row has neither`);
  assert.match(rows.find(([k]) => k === 'reply')[1], /ctx 2% · cost \$0\.133/, 'the reply keeps its figures');
});

test("a live turn's usage still gives its rows their figures", () => {
  const live = reopened('claude').map((e) => (e.type === 'usage' ? { ...e, replayed: undefined } : e));
  const rows = rowsOf(vm.reduceAll(live, vm.initialState(), 4000));
  assert.match(rows.find(([k]) => k === 'tool')[1], /ctx 2%/);
});
