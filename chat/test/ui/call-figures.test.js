// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The figures over each tool call, as Claude Code Plus writes them over the panel's tool calls: the context share, the
 * cost and the model with its effort as they stood in the turn, taken again with the usage of the reply that made the
 * call (view-model callFigures), drawn at the end of the call's time line on every agent's page (chat.js
 * callFiguresInto).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const CODEX_CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.css'), 'utf8');

const rows = (engine, events) => vm.reduceAll([{ type: 'ui.agent', engine }, ...events], vm.initialState(), 9000).items
  .filter((it) => it.kind === 'tool' || it.kind === 'figures').map((it) => (it.kind === 'tool' ? [it.name, it.callFigures] : ['reply', it.text]));

test("a Claude Code call carries its reply's context share, the cost so far and the model, as Claude Code Plus writes them over it", () => {
  const usage = (contextUsed, more = {}) => ({ type: 'usage', input: 10, output: 5, contextUsed, contextWindow: 1000000, ...more });
  assert.deepEqual(rows('claude', [
    { type: 'turnStart', turnId: 't1', at: 1000, modelId: 'claude/claude-opus-5-5', effort: 'medium' },
    { type: 'text', delta: 'f0DONE', at: 1100 }, usage(20000, { costUsd: 0.031 }),
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 2000 },
    { type: 'turnStart', turnId: 't2', at: 3000, modelId: 'claude/claude-opus-5-5', effort: 'medium' },
    { type: 'toolCall', id: 'r', name: 'Read', input: { file_path: 'f.txt' }, at: 3100 }, usage(21000),
    { type: 'toolResult', id: 'r', content: 'ok', at: 3200 },
    { type: 'toolCall', id: 'e', name: 'Edit', input: { file_path: 'f.txt' }, at: 3300 }, usage(34000),
    { type: 'toolResult', id: 'e', content: 'ok', at: 3400 },
    { type: 'text', delta: 'f1DONE', at: 3500 }, usage(36000, { costUsd: 0.047 }),
    { type: 'turnEnd', turnId: 't2', reason: 'endTurn', at: 4000 },
  ]), [
    ['reply', '1s · ctx 2% · cost $0.031 · opus-5-5 medium'],
    ['Read', 'ctx 2% · cost $0.031 · opus-5-5 medium'],
    ['Edit', 'ctx 3% · cost $0.031 · opus-5-5 medium'],
    ['reply', '1s · ctx 4% · cost $0.078 · opus-5-5 medium'],
  ], 'each call keeps the figures of the reply that made it; the cost moves only with the turn that ends');
});

test("an OpenCode call takes the figures of the usage that follows it, and a call made after it those of the next", () => {
  assert.deepEqual(rows('opencode', [
    { type: 'turnStart', turnId: 't1', at: 1000, modelId: 'fake/fake-small' },
    { type: 'usage', input: 0, output: 0, contextWindow: 32000 },
    { type: 'toolCall', id: 'a', name: 'read_file', input: { path: 'x' }, at: 1100 },
    { type: 'toolResult', id: 'a', content: 'ok', at: 1200 },
    { type: 'usage', input: 4200, output: 120, contextUsed: 4320, costUsd: 0.0123 },
    { type: 'toolCall', id: 'b', name: 'edit_file', input: { path: 'y' }, at: 1300 },
    { type: 'toolResult', id: 'b', content: 'ok', at: 1400 },
    { type: 'text', delta: 'done', at: 1500 },
    { type: 'usage', input: 4600, output: 80, contextUsed: 4680, costUsd: 0.0131 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 2000 },
  ]), [
    ['read_file', 'ctx 14% · cost $0.01 · fake-small'],
    ['edit_file', 'ctx 15% · cost $0.03 · fake-small'],
    ['reply', '1s · ctx 15% · cost $0.03 · fake-small'],
  ]);
  const before = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 1000, modelId: 'fake/fake-small' },
    { type: 'toolCall', id: 'a', name: 'read_file', input: { path: 'x' }, at: 1100 }], vm.initialState(), 1100).items.find((it) => it.kind === 'tool');
  assert.equal(before.callFigures, 'fake-small', 'before any usage, the model alone');
});

test('the page writes a call\'s figures at the end of its time line, in a span the turn\'s figures are not counted with', () => {
  assert.match(PAGE, /stampIn\(entry\.time, item, item\.doneAt \? `\$\{stamp\(item\.at\)\}→\$\{clock\(item\.doneAt\)\}` : ''\);\n\s*callFiguresInto\(entry, item\);/, "on a call's row, after its times");
  const into = /function callFiguresInto\(entry, item\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(into, /entry\.callFigures = el\('span', 'call-figures'\);\n\s*entry\.time\.parentNode\.appendChild\(entry\.callFigures\);/, 'not a .figures, which stands for a turn that ended');
  assert.match(into, /P\.figuresInto\(entry\.callFigures, \{ text, durationMs: 0 \}, partsOff\(\)\);/, 'without the parts a setting turns off');
  assert.match(PAGE, /for \(const e of nodes\.values\(\)\) if \(e\.callFigures\) callFiguresInto\(e, e\.figuresFrom \|\| e\.item\);/, 'written again when a setting changes');
});

test("a call's time line is written on every page, its figures after its delay, and turnFigures hides them, but no page draws it over the call", () => {
  assert.match(CSS, /\n\.call-figures \{\n\s*font-family: var\(--mono\);\n\s*font-size: var\(--at-stamp-size\);\n\s*opacity: var\(--at-stamp-opacity\);/, "drawn as the times are");
  assert.match(CSS, /\nbody:not\(\[data-off~="timestamps"\]\) \.elapsed \+ \.call-figures::before \{\n\s*content: ' \\00b7  ';/, '"3s · ctx 2%", a Codex page\'s as well');
  assert.ok(!CSS.includes('body:not(.cx-tl):not([data-off~="timestamps"]) .elapsed + .call-figures::before'), 'no page is left out');
  assert.match(CSS, /body\[data-off~="turnFigures"\] \.call-figures,/);
  const hide = CSS.indexOf('body .tl:not(.msg.reply) > .meta {\n  display: none;');
  const flat = CSS.indexOf('body .tool.tl:not(.msg.reply) > .meta {\n  display: block;\n  height: 0;\n  margin: 0;\n  padding: 0;\n  overflow: hidden;\n}');
  assert.ok(hide > 0 && flat > hide, 'the new look draws no line of times over a call, as the panel draws a call; its box stays, no higher than nothing, for the line down the steps drawn from it');
  assert.match(CSS, /\nbody \.tool\.tl \.child\.ended > \.child-time \{\n  display: none;\n\}/, 'nor the start and end times under an Agent row, whose end has how long it took');
  assert.ok(!/\.tool\.cx-call\s*>\s*\.meta/.test(CODEX_CSS), "Codex's page has no rule of its own for the line over a call");
});
