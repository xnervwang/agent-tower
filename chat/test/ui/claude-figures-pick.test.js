// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line over a Claude Code call's row and the one under its reply name the context as a share of the model's whole
 * window and the model as Claude Code Plus names it (view-model shareWindow, figureModel):
 *   - the share is of the window the turn has from the program's usage, not the lower one the program's own account
 *     counts in when it compacts sooner, which the ring shows;
 *   - the [1m] mark the engine gives the model of a pick named with it stays only where the program's model list
 *     resolves that pick to a model named with it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const vm = require('../../src/ui/view-model');
const U = require('../../media/context-usage.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const { contextOf } = require('../../../src/engines/claude/conversation.js');

/* Rows of Claude Code's model list on Bedrock, as its initialize answer gives them. */
const OPUS_ROW = { id: 'claude/global.anthropic.claude-opus-5-5[1m]', name: 'Opus 5.5', vendor: 'Anthropic', contextWindow: 200000,
  resolvedModel: 'global.anthropic.claude-opus-5-5' };
const SONNET_ROW = { id: 'claude/us.anthropic.claude-sonnet-4-6[1m]', name: 'Sonnet 4.6 (1M context)', vendor: 'Anthropic', contextWindow: 200000,
  resolvedModel: 'us.anthropic.claude-sonnet-4-6[1m]' };

const rows = (s) => s.items.filter((it) => it.kind === 'tool' || it.kind === 'figures').map((it) => (it.kind === 'tool' ? [it.name, it.callFigures] : ['reply', it.text]));
const usage = (contextUsed, more = {}) => ({ type: 'usage', input: 2, output: 76, contextUsed, ...more });
/* A turn on `model` that reads a file and replies, as the engine gives it: the model named with the pick's [1m] mark. */
const turn = (id, model, used, more = []) => [
  { type: 'turnStart', turnId: id, at: 1000, modelId: model, effort: 'medium' },
  ...more,
  { type: 'toolCall', id: `${id}-r`, name: 'Read', input: { file_path: 'README.md' }, at: 1100 }, usage(used, { model }),
  { type: 'toolResult', id: `${id}-r`, content: 'expense-tracker', at: 1200 },
  { type: 'text', delta: 'expense-tracker', at: 1300 },
  usage(used + 1420, { model, contextWindow: 1000000, costUsd: 0.054 }),
  { type: 'turnEnd', turnId: id, reason: 'endTurn', at: 5300 },
];
/* The program's account after a turn while it compacts sooner: 400,000 of the model's million. */
const ACCOUNT = { type: 'context', used: 21146, window: 400000, modelWindow: 0, autoCompactAt: 367000, model: 'global.anthropic.claude-opus-5-5',
  categories: [{ label: 'Messages', tokens: 7929 }, { label: 'Free space', tokens: 345854, free: true }] };

test("a pick whose list row resolves to the model without the mark names the reply's model without it, the share of the model's million", () => {
  const evs = [{ type: 'ui.agent', engine: 'claude' }, { type: 'ui.model', model: OPUS_ROW },
    ...turn('t1', 'claude/claude-opus-5-5[1m]', 19726), ACCOUNT, ...turn('t2', 'claude/claude-opus-5-5[1m]', 22000)];
  const s = vm.reduceAll(evs, vm.initialState(), 6000);
  assert.deepEqual(rows(s).slice(2), [['Read', 'ctx 2% · cost $0.054 · opus-5-5 medium'], ['reply', '4s · ctx 2% · cost $0.108 · opus-5-5 medium']],
    "the second turn's call and reply: 22,000 and 23,420 of 1,000,000, not of the account's 400,000");
  const reply = s.items.filter((it) => it.kind === 'figures').pop();
  assert.deepEqual([reply.contextWindow, reply.contextPct], [1000000, 2]);
  assert.equal(U.ringShare(vm.head(s)), 6, "the ring keeps the share of the account's window");
});

test("the call's line written before the turn knows its window, and the thinking row's model, name the model without the mark", () => {
  const evs = [{ type: 'ui.agent', engine: 'claude' }, { type: 'ui.model', model: { ...OPUS_ROW, contextWindow: 0 } },
    { type: 'turnStart', turnId: 't1', at: 1000, modelId: 'claude/claude-opus-5-5[1m]', effort: 'medium' },
    { type: 'reasoning', delta: 'Reading the file.', at: 1050 },
    { type: 'toolCall', id: 'r1', name: 'Read', input: { file_path: 'README.md' }, at: 1100 }, usage(19726, { model: 'claude/claude-opus-5-5[1m]' })];
  const s = vm.reduceAll(evs, vm.initialState(), 1500);
  assert.deepEqual(rows(s), [['Read', 'opus-5-5 medium']], 'no share with no window, and no mark');
  assert.equal(s.items.find((it) => it.kind === 'reasoning').rowModel, 'opus-5-5 medium');
  const done = vm.reduceAll([usage(21146, { model: 'claude/claude-opus-5-5[1m]', contextWindow: 1000000, costUsd: 0.054 }),
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 5000 }], s, 5000);
  assert.deepEqual(rows(done), [['Read', 'ctx 2% · cost $0.054 · opus-5-5 medium'], ['reply', '4s · ctx 2% · cost $0.054 · opus-5-5 medium']],
    'the share the call waited for is of the million');
});

test('a pick whose list row resolves to a model named with the mark keeps it, as on a model whose long context is a model of its own', () => {
  const evs = [{ type: 'ui.agent', engine: 'claude' }, { type: 'ui.model', model: { ...SONNET_ROW, contextWindow: 0 } }, ...turn('t1', 'claude/claude-sonnet-4-6[1m]', 19726)];
  assert.deepEqual(rows(vm.reduceAll(evs, vm.initialState(), 6000)),
    [['Read', 'ctx 2% · sonnet-4-6[1m] medium'], ['reply', '4s · ctx 2% · cost $0.054 · sonnet-4-6[1m] medium']]);
});

test("the mark stays where the pick's row names no resolved model, and on a reply from another model than the pick's", () => {
  const bare = { ...OPUS_ROW };
  delete bare.resolvedModel;
  const noRow = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'ui.model', model: bare }, ...turn('t1', 'claude/claude-opus-5-5[1m]', 19726)], vm.initialState(), 6000);
  assert.equal(rows(noRow).pop()[1], '4s · ctx 2% · cost $0.054 · opus-5-5[1m] medium');
  const other = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'ui.model', model: OPUS_ROW }, ...turn('t1', 'claude/claude-sonnet-4-6[1m]', 19726)], vm.initialState(), 6000);
  assert.equal(rows(other).pop()[1], '4s · ctx 2% · cost $0.054 · sonnet-4-6[1m] medium');
  assert.equal(vm.figureModel('claude/claude-opus-5-5[1m]', 'claude', OPUS_ROW), 'claude-opus-5-5');
  assert.equal(vm.figureModel('openai.gpt-5.5[1m]', 'codex', OPUS_ROW), 'gpt-5.5[1m]', "a Codex page's name is not Claude Code's");
});

test("the view keeps the pick's resolved model with the pick, and a pick of another row takes that row's", () => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.model', model: OPUS_ROW }, 1);
  assert.equal(s.model.resolvedModel, 'global.anthropic.claude-opus-5-5');
  s = vm.reduce(s, { type: 'ui.model', model: SONNET_ROW }, 2);
  assert.equal(s.model.resolvedModel, 'us.anthropic.claude-sonnet-4-6[1m]');
  s = vm.reduce(s, { type: 'ui.model', model: { id: 'claude/claude-x-1', name: 'claude-x-1' } }, 3);
  assert.equal(s.model.resolvedModel, undefined, 'a model outside the list has none');
});

test("the model pill a program's own model names passes on its list row's resolved model", () => {
  const panel = createFakePanel();
  const conversation = { engine: 'claude', on: () => () => {}, send() {}, abort() {}, setModel: async () => {}, setOption: async () => {}, dispose() {} };
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  try {
    chat.models = [OPUS_ROW, SONNET_ROW];
    chat.showModel(OPUS_ROW.id);
    assert.deepEqual([chat.state.model.id, chat.state.model.resolvedModel], [OPUS_ROW.id, 'global.anthropic.claude-opus-5-5']);
  } finally { chat.dispose(); }
});

/* The program's get_context_usage answers for a model with a million window that the program fills to 400,000 before
   compacting, as Claude Code 2.1.348 gives them before the first turn and after it; figures made up. */
const CATS = [{ id: 'messages', name: 'Messages', tokens: 7929, kind: 'used' }, { id: 'free_space', name: 'Free space', tokens: 945863, kind: 'free' }];
const AHEAD = { categories: CATS, totalTokens: 13035, maxTokens: 1000000, rawMaxTokens: 1000000, autocompactSource: 'model-default',
  autoWindowAhead: 400000, percentage: 1, autoCompactThreshold: 967000, isAutoCompactEnabled: true, model: 'global.anthropic.claude-opus-5-5' };
const LOWERED = { categories: CATS, totalTokens: 17837, maxTokens: 400000, rawMaxTokens: 400000, autocompactSource: 'experiment',
  autoWindow: 400000, percentage: 4, autoCompactThreshold: 367000, isAutoCompactEnabled: true, model: 'global.anthropic.claude-opus-5-5' };
const OWN = { categories: CATS, totalTokens: 21137, maxTokens: 1000000, rawMaxTokens: 1000000, percentage: 2, autoCompactThreshold: 967000,
  isAutoCompactEnabled: true, model: 'global.anthropic.claude-opus-5-5' };

test("the engine's account gives the model's window beside a lower one it counts in, 0 once the program lowered it, and nothing when it is the model's", () => {
  assert.deepEqual([contextOf(AHEAD).maxTokens, contextOf(AHEAD).modelWindow], [400000, 1000000], 'to be lowered: the share is of 400,000, the model has a million');
  assert.deepEqual([contextOf(LOWERED).maxTokens, contextOf(LOWERED).modelWindow], [400000, 0], "lowered: the answer's raw window is the lowered one");
  assert.deepEqual([contextOf(OWN).maxTokens, 'modelWindow' in contextOf(OWN)], [1000000, false]);
  const raised = contextOf({ ...LOWERED, maxTokens: 1000000, rawMaxTokens: 1000000, loadRaise: { fromWindow: 400000 } });
  assert.equal(raised.modelWindow, 0, 'a lowered window the program raised for a load is still the lowered one, as the panel tells it');
});

test("a reply's share is of the model's window the account gives beside its lower one, and of the turn's once the account gives none", () => {
  const ev = (u) => ({ type: 'context', used: u.totalTokens, window: contextOf(u).maxTokens, modelWindow: contextOf(u).modelWindow, autoCompactAt: 1 });
  const run = (account) => vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'ui.model', model: { ...OPUS_ROW, contextWindow: 0 } }, account,
    ...turn('t1', 'claude/claude-opus-5-5[1m]', 19726)], vm.initialState(), 6000);
  const ahead = run(ev(AHEAD));
  assert.deepEqual(rows(ahead), [['Read', 'ctx 2% · opus-5-5 medium'], ['reply', '4s · ctx 2% · cost $0.054 · opus-5-5 medium']],
    "the call has its share at once, of the model's million");
  assert.equal(U.ringShare(vm.head(ahead)), 5, "the ring's is of the 400,000 the program counts in");
  const lowered = run(ev(LOWERED));
  assert.deepEqual(rows(lowered), [['Read', 'ctx 2% · opus-5-5 medium'], ['reply', '4s · ctx 2% · cost $0.054 · opus-5-5 medium']],
    "the call waits for the turn's window, the million its result reports");
  const kept = vm.reduceAll([{ type: 'compaction', status: 'completed', at: 7000 }, ...turn('t2', 'claude/claude-opus-5-5[1m]', 30000)], ahead, 9000);
  assert.equal(rows(kept).pop()[1], '4s · ctx 3% · cost $0.108 · opus-5-5 medium', "a compaction keeps the account's model window");
});
