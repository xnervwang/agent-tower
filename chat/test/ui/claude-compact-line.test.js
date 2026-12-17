// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The newest reply's line after a compaction on a Claude Code page, as Claude Code Plus keeps the newest reply's figures
 * up to date until a newer reply shows: a finished compaction leaves its context share at "ctx 0%", and the cost the
 * program counts for the compaction goes on its cost; the time, the duration and the model stay as they were. A reply
 * that comes after it freezes the line at those figures (view-model emptiedFigures).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model');

const MODEL = { type: 'ui.model', model: { id: 'claude-sonnet-5-5', name: 'Sonnet 5.5', contextWindow: 200000 } };
const reply = (engine) => [
  { type: 'ui.agent', engine },
  MODEL,
  { type: 'turnStart', turnId: 't1', at: 1000, modelId: 'claude/claude-sonnet-5-5', effort: 'medium' },
  { type: 'text', delta: 'K6S-WARM2', at: 1500 },
  { type: 'usage', input: 3, output: 12, cacheRead: 4000, cacheWrite: 2000, contextUsed: 6000, contextWindow: 200000, model: 'claude-sonnet-5-5' },
  { type: 'usage', input: 0, output: 0, contextUsed: 6000, contextWindow: 200000, costUsd: 0.393, model: 'claude-sonnet-5-5' },
  { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 2000 },
];
const COMPACT = [
  { type: 'turnStart', turnId: 't2', at: 3000, modelId: 'claude/claude-sonnet-5-5', effort: 'medium' },
  { type: 'userMessage', text: '/compact', at: 3000 },
  { type: 'compaction', status: 'running', at: 3100 },
];
const DONE = { type: 'compaction', status: 'completed', summary: 's', trigger: 'manual', preTokens: 6000, at: 9000 };
/* The compaction's turn ends with the program's result: the cost the compaction took, the last call's count again. */
const COUNTED = { type: 'usage', input: 0, output: 0, contextUsed: 6000, contextWindow: 200000, costUsd: 0.021 };
const COMPACT_END = { type: 'turnEnd', turnId: 't2', reason: 'endTurn', at: 9100 };
const lineOf = (s) => s.items.find((it) => it.kind === 'figures' && it.turn === 't1');
const at = (evs, engine = 'claude') => lineOf(vm.reduceAll([...reply(engine), ...evs], vm.initialState(), 9500));

test('before the compaction ends the newest reply keeps the figures it had', () => {
  const line = at(COMPACT);
  assert.equal(line.text, '1s · ctx 3% · cost $0.393 · sonnet-5-5 medium');
});

test("a finished compaction puts the newest reply's line at ctx 0%, with the cost so far, the duration and the model kept", () => {
  const line = at([...COMPACT, DONE]);
  assert.equal(line.text, '1s · ctx 0% · cost $0.393 · sonnet-5-5 medium');
  assert.equal(line.contextUsed, 0, "the line's hover names no context either");
});

test("the compaction's own cost goes on that line, as the line reads once its turn has ended", () => {
  assert.equal(at([...COMPACT, DONE, COUNTED]).text, '1s · ctx 0% · cost $0.414 · sonnet-5-5 medium');
  const ended = at([...COMPACT, DONE, COUNTED, COMPACT_END]);
  assert.equal(ended.text, '1s · ctx 0% · cost $0.414 · sonnet-5-5 medium');
  assert.equal(Number(ended.costUsd.toFixed(3)), 0.414, "the hover's conversation cost too");
});

test('a newer reply leaves that line at the figures it last showed', () => {
  const next = [
    { type: 'turnStart', turnId: 't3', at: 10000, modelId: 'claude/claude-sonnet-5-5', effort: 'medium' },
    { type: 'text', delta: 'Next.', at: 10500 },
    { type: 'usage', input: 3, output: 4, cacheRead: 1000, cacheWrite: 1000, contextUsed: 2000, contextWindow: 200000, model: 'claude-sonnet-5-5' },
    { type: 'usage', input: 0, output: 0, contextUsed: 2000, contextWindow: 200000, costUsd: 0.05, model: 'claude-sonnet-5-5' },
    { type: 'turnEnd', turnId: 't3', reason: 'endTurn', at: 11000 },
  ];
  assert.equal(at([...COMPACT, DONE, COUNTED, COMPACT_END, ...next]).text, '1s · ctx 0% · cost $0.414 · sonnet-5-5 medium');
});

test("another agent's line keeps the figures of its turn", () => {
  const line = at([...COMPACT, DONE, COUNTED, COMPACT_END], 'opencode');
  assert.doesNotMatch(line.text, /ctx 0%/);
});
