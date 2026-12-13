// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the context ring of a conversation whose agent says where it compacts (media/context-ring.js): its hover,
 * from what the view model's head gives, and how the page uses it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = require('../../media/context-ring.js');
const vm = require('../../src/ui/view-model');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const T0 = Date.UTC(2026, 10, 23, 12, 0, 0);

/* A Codex conversation's head after one call: 21,994 tokens of an 828,400 window, compacting at 784,800. */
function codexHead(extra = {}) {
  const usage = { type: 'usage', input: 21994, cacheRead: 21991, cacheWrite: 0, output: 40, contextUsed: 21994, contextWindow: 828400, reasoning: 30,
    totals: { input: 44303, cacheRead: 21991, cacheWrite: 0, output: 40, reasoning: 30, total: 44343 }, compactAt: 784800, compactSource: 'window', ...extra };
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  s = vm.reduce(s, { type: 'ui.model', model: { id: 'codex/gpt-5.5', contextWindow: 828400 } });
  s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: T0 }, usage, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T0 + 5 }], s, T0 + 5);
  return vm.head(s);
}

test("the hover of a conversation that says where it compacts has Codex Plus's rows: the window, what is in it, the compaction point and the conversation's tokens", () => {
  assert.deepEqual(R.meterLines(codexHead(), 'high'), [
    'gpt-5.5 high · 22.0k / 828.4k tokens (3%)',
    '',
    'Context window: 828.4k',
    'In context: 22.0k (2.7%)',
    'Free: 806.4k (97.3%)',
    'Auto-compact at: 784.8k (94.7%)',
    "762.8k to go · 90% of the model's full window",
    '',
    'This conversation',
    'Input: 44.3k',
    'Cached input: 22.0k',
    'Output: 40',
    'Reasoning: 30',
    'Total: 44.3k',
  ]);
});

test('the compaction note says when the point is reached and which setting placed it; the model line goes without an effort', () => {
  const limited = R.meterLines(codexHead({ compactAt: 400000, compactSource: 'limit' }), '');
  assert.equal(limited[0], 'gpt-5.5 · 22.0k / 828.4k tokens (3%)', 'no effort set');
  assert.equal(limited[6], '378.0k to go · model_auto_compact_token_limit in config.toml');
  const reached = R.meterLines(codexHead({ input: 790000, contextUsed: 790000 }), 'low');
  assert.equal(reached[6], "reached · 90% of the model's full window");
  assert.equal(reached[0], 'gpt-5.5 low · 790.0k / 828.4k tokens (95%)');
  assert.equal(R.meterLines(codexHead({ compactSource: 'odd' }), '')[6], '762.8k to go', 'a source the contract does not name is left out');
  const noTotals = R.meterLines(codexHead({ totals: undefined }), '');
  assert.equal(noTotals.includes('This conversation'), false, 'no totals, no section for them');
  assert.equal(noTotals.length, 7);
});

test('a conversation without a compaction point or a window keeps the plain hover', () => {
  const claude = vm.head(vm.reduceAll([{ type: 'ui.model', model: { id: 'claude/opus', contextWindow: 200000 } }, { type: 'turnStart', turnId: 't1', at: T0 },
    { type: 'usage', input: 2, cacheRead: 21000, cacheWrite: 1500, output: 8, contextUsed: 22510 }], vm.initialState(), T0));
  assert.deepEqual(R.meterLines(claude, 'high'), [], 'Claude Code and OpenCode give no point');
  assert.deepEqual(R.meterLines({ ...codexHead(), contextWindow: 0 }, ''), [], 'no window');
  assert.deepEqual(R.meterLines(null, ''), []);
});

test('a ring with a compaction point is outlined from 15% of the window before that point; one without keeps the 15%-left rule', () => {
  /* 784,800 - 0.15 × 828,400 = 660,540, about 80% of the window. */
  assert.equal(R.lowBeforeCompact(codexHead({ input: 660539, contextUsed: 660539 })), false);
  assert.equal(R.lowBeforeCompact(codexHead({ input: 660540, contextUsed: 660540 })), true);
  assert.equal(R.lowBeforeCompact(codexHead({ input: 800000, contextUsed: 800000 })), true, 'past the point');
  assert.equal(R.lowBeforeCompact(codexHead({ compactAt: 100000, compactSource: 'limit', input: 0, contextUsed: 0, totals: undefined })), false,
    'nothing in use yet, even below a low limit');
  assert.equal(R.lowBeforeCompact(codexHead({ compactAt: 400000, compactSource: 'limit', input: 300000, contextUsed: 300000 })), true, 'from a limit too');
  assert.equal(R.lowBeforeCompact({ ...codexHead(), compactAt: null }), null, "no point: the page's own rule");
  assert.equal(R.lowBeforeCompact({ ...codexHead(), contextWindow: 0 }), null);
  assert.match(PAGE, /const early = R\.lowBeforeCompact\(h\);\n\s*ring\.classList\.toggle\('low', early != null \? early : C\.ringLow\(pct\)\);/);
});

test("the page writes the meter's lines over the plain hover, with the effort the conversation is set to, and loads the ring's script before its own", () => {
  assert.match(PAGE, /ringPlain = ring\.title;\n\s*paintMeter\(\);/, 'after the plain hover');
  assert.match(PAGE, /const lines = R\.meterLines\(head, optionSels\.effort\.dataset\.current \|\| ''\);\n\s*ring\.title = lines\.length \? `\$\{lines\.join\('\\n'\)\}/);
  assert.match(PAGE, /paintModelBtn\(!lastModels\);\n\s*paintMeter\(\);/, 'again when the options change');
  assert.match(PANEL, /<script src="\$\{media\('kit\.js'\)\}"><\/script>\n<script src="\$\{media\('composer\.js'\)\}"><\/script>\n<script src="\$\{media\('context-ring\.js'\)\}"><\/script>\n<script src="\$\{media\('plan-bar\.js'\)\}"><\/script>/,
    'after the kit it uses');
});
