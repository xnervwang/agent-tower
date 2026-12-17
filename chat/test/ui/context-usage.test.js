// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The breakdown of the context window in the box over the context ring, as the Claude Code panel shows it on hovering
 * its meter: the page asks for it when the box opens, the panel asks the conversation (contextUsage) at most once for
 * each size of the context in use and while its last answer is fresh, and gives the view its answer as a `context`
 * event; the box lists the categories, the memory files and the custom agents.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const C = require('../../media/composer.js');
const kit = require('../../media/kit.js');
const { ChatPanel, contextEventOf, CONTEXT_FRESH_MS } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
async function until(ok, what) {
  const end = Date.now() + 5000;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`gave up waiting for ${what}`);
    await settle(5);
  }
}

/* contextUsage()'s answer, shaped as the Claude engine gives it. */
const USAGE = {
  model: 'claude-opus-5-5', totalTokens: 41200, maxTokens: 400000, percentage: 10, autoCompactAt: 367000,
  categories: [{ id: 'system_prompt', name: 'System prompt', tokens: 2382, kind: 'used' }, { id: 'deferred', name: 'System tools (deferred)', tokens: 11850, kind: 'deferred' },
    { id: 'messages', name: 'Messages', tokens: 3989, kind: 'used' }, { id: 'buffer', name: 'Autocompact buffer', tokens: 33000, kind: 'buffer' },
    { id: 'free', name: 'Free space', tokens: 348266, kind: 'free' }],
  memoryFiles: [{ path: '/w/CLAUDE.md', type: 'Project', tokens: 190 }],
  agents: [{ name: 'reviewer', tokens: 120 }, { name: 'tester', tokens: 340 }],
};

function setup(contextUsage) {
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  if (contextUsage) conversation.contextUsage = contextUsage;
  let t = 1000;
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, now: () => t });
  panel.fromPage({ type: 'ready' });
  return { panel, chat, tick: (ms) => { t += ms; } };
}

test('the answer becomes a context event: categories by name with their ids, the remaining space marked free, the ones not loaded left out, and the agents', () => {
  assert.deepEqual(contextEventOf(USAGE), {
    type: 'context', used: 41200, window: 400000, autoCompactAt: 367000, model: 'claude-opus-5-5',
    categories: [{ label: 'System prompt', tokens: 2382, id: 'system_prompt' }, { label: 'Messages', tokens: 3989, id: 'messages' }, { label: 'Autocompact buffer', tokens: 33000, id: 'buffer' },
      { label: 'Free space', tokens: 348266, id: 'free', free: true }],
    parts: [],
    memoryFiles: [{ path: '/w/CLAUDE.md', tokens: 190 }],
    agents: [{ name: 'reviewer', tokens: 120 }, { name: 'tester', tokens: 340 }],
  });
  assert.equal(contextEventOf(null), null);
  assert.equal(contextEventOf({ totalTokens: 3 }), null, 'an answer without categories is none');
});

test('a part counted in another category already, the work plan\'s injections, is a section of its own, out of the bar and the rows', () => {
  const plan = { id: 'work_plan', name: 'Work plan', tokens: 1800, kind: 'part', count: 3, chars: 7200, since: 'compaction' };
  const ev = contextEventOf({ ...USAGE, categories: [...USAGE.categories, plan] });
  assert.deepEqual([ev.categories.some((c) => c.label === 'Work plan'), ev.parts], [false, [{ label: 'Work plan', tokens: 1800, count: 3, since: 'compaction' }]]);
  const s = vm.reduceAll([{ type: 'ui.model', model: { id: 'claude/claude-opus-5-5', name: 'claude-opus-5-5', contextWindow: 400000 } }, ev], vm.initialState(), 1);
  assert.deepEqual(vm.head(s).contextDetail.parts, [{ label: 'Work plan', tokens: 1800, count: 3, since: 'since the last compaction' }]);
  const box = C.contextBox({ ...vm.head(s), status: 'idle' }, { kfmt: kit.kfmt, pct: kit.pct });
  assert.deepEqual([box.parts, box.bar.some((b) => b.label === 'Work plan'), box.rows.some((r) => r.label === 'Work plan')],
    [[{ label: 'Work plan', since: 'since the last compaction', line: 'Injected 3 times', tokens: '1.8k', pct: '0.5%' }], false, false],
    'its section says how many times and since when, with its tokens and share of the window, as Claude Code Plus has it');
  const one = vm.head(vm.reduce(s, { ...ev, parts: [{ label: 'Work plan', tokens: 400, count: 1 }] }, 2)).contextDetail.parts;
  assert.deepEqual([one[0].since, C.contextBox({ contextDetail: { parts: one } }, { kfmt: kit.kfmt, pct: kit.pct }).parts[0].line],
    ['since the conversation began', 'Injected 1 time']);
  assert.match(PAGE, /for \(const p of m\.parts \|\| \[\]\) \{/, 'the page draws each part\'s section after the rows');
});

test('the view keeps the custom agents, and the box lists them largest first as Claude Code Plus does', () => {
  const s = vm.reduceAll([{ type: 'ui.model', model: { id: 'claude/claude-opus-5-5', name: 'claude-opus-5-5', contextWindow: 400000 } }, contextEventOf(USAGE)], vm.initialState(), 1);
  const d = vm.head(s).contextDetail;
  assert.deepEqual(d.agents, [{ name: 'reviewer', tokens: 120 }, { name: 'tester', tokens: 340 }]);
  const box = C.contextBox({ ...vm.head(s), status: 'idle' }, { kfmt: kit.kfmt, pct: kit.pct });
  assert.deepEqual(box.agents, [{ name: 'tester', tokens: '340' }, { name: 'reviewer', tokens: '120' }]);
  assert.deepEqual(C.contextBox({ status: 'idle' }, {}).agents, [], 'none without an account');
  const bad = vm.head(vm.reduce(vm.initialState(), { type: 'context', agents: [{ name: '', tokens: 3 }, { name: 'x', tokens: 0 }, null, { name: 'y', tokens: 4 }] }, 1)).contextDetail;
  assert.deepEqual(bad.agents, [{ name: 'y', tokens: 4 }], 'nameless agents and counts that are not positive are left out');
});

test('the panel asks the conversation when the page asks, once for each size of the context while its answer is fresh', async () => {
  const asked = [];
  const { panel, chat, tick } = setup(async (o) => { asked.push(o); return USAGE; });
  try {
    const caps = panel.posted.filter((m) => m.type === 'caps').pop();
    assert.equal(caps.contextUsage, true, 'the page is told it can ask');
    panel.fromPage({ type: 'contextUsage' });
    panel.fromPage({ type: 'contextUsage' });
    await until(() => vm.head(chat.state).contextDetail, 'the breakdown');
    assert.deepEqual(asked, [{ estimate: true }], 'one request at a time, for the quick count');
    assert.deepEqual(vm.head(chat.state).contextDetail.categories.map((c) => c.label), ['System prompt', 'Messages', 'Autocompact buffer', 'Free space']);
    panel.fromPage({ type: 'contextUsage' });
    await settle();
    assert.equal(asked.length, 1, 'the same size of the context, a fresh answer: not again');
    chat.dispatch({ type: 'usage', input: 5, output: 5, contextUsed: 52000 });
    panel.fromPage({ type: 'contextUsage' });
    await until(() => asked.length === 2, 'a second request');
    await settle();
    tick(CONTEXT_FRESH_MS);
    panel.fromPage({ type: 'contextUsage' });
    await until(() => asked.length === 3, 'a third request');
  } finally { panel.dispose(); }
});

test('a conversation with no answer gives the view nothing, and one without contextUsage is not asked', async () => {
  const { panel, chat } = setup(async () => null);
  try {
    panel.fromPage({ type: 'contextUsage' });
    await settle(40);
    assert.equal(vm.head(chat.state).contextDetail, null);
  } finally { panel.dispose(); }
  const none = setup(null);
  try {
    assert.equal(none.panel.posted.filter((m) => m.type === 'caps').pop().contextUsage, false);
    none.panel.fromPage({ type: 'contextUsage' });
    await settle(20);
    assert.equal(vm.head(none.chat.state).contextDetail, null);
  } finally { none.panel.dispose(); }
});

test('the page asks when the box opens, and the box has a Custom agents section with /agents when the agent offers it', () => {
  assert.match(PAGE, /askMeterInfo\(\);\n(?:\s*\/\*[\s\S]*?\*\/\n)?\s*if \(caps\.contextUsage && P\.ctxAsksOnOpen\(head, !!lastEntry\(\(e\) => e\.item && e\.item\.kind === 'user'\)\)\) api\.postMessage\(\{ type: 'contextUsage' \}\);/);
  assert.match(PAGE, /contextUsage: m\.contextUsage === true/);
  assert.match(PAGE, /sec\.append\(el\('span', 'ctx-section-name', 'Custom agents'\)\);\n\s*if \(agentHas\('agents'\)\) sec\.append\(el\('span', 'ctx-hint', '\/agents'\)\);/);
});

test('the head line and the shares of the categories are of the window the agent counts in, when it is less than the model\'s, and name its model', () => {
  const s = vm.reduceAll([{ type: 'ui.model', model: { id: 'claude/global.anthropic.claude-opus-5-5', name: 'claude/global.anthropic.claude-opus-5-5', contextWindow: 1000000 } },
    { type: 'usage', input: 2, output: 2, contextUsed: 22200 }, contextEventOf({ ...USAGE, model: 'global.anthropic.claude-opus-5-5', totalTokens: 22200, maxTokens: 400000 })], vm.initialState(), 1);
  const box = C.contextBox({ ...vm.head(s), status: 'idle' }, { kfmt: kit.kfmt, pct: kit.pct });
  assert.equal(box.figures, '22.2k / 400.0k tokens (6%)', 'the head line names the window the agent counts in, as Claude Code\'s panel does');
  assert.equal(box.remaining, '94% of context remaining until auto-compact.');
  assert.equal(box.model, 'global.anthropic.claude-opus-5-5', 'the model the agent names, without the engine in front');
  assert.equal(C.contextBox({ model: { id: 'claude/x', name: 'X 1' }, contextUsed: 10, contextWindow: 100 }).model, 'X 1', 'without an account of the agent\'s, the page\'s model');
  assert.equal(C.contextBox({ model: { id: 'claude/x' }, contextUsed: 10, contextWindow: 100 }).figures, '10 / 100 tokens (10%)', 'and its window');
  const free = box.rows.find((r) => r.free);
  assert.deepEqual([free.tokens, free.pct], ['348.3k', '87.1%'], 'free space is a share of the 400k the categories fill');
  assert.equal(box.bar.find((b) => b.label === 'Autocompact buffer').width, 33000 / 400000 * 100);
});
