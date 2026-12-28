// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the window the context ring counts in comes from, and what the ring and the box over it say of it:
 *   - a page opened on a conversation replays its turns, whose usage gives the model's window under the name the
 *     replies give the model (claude/claude-opus-5-5[1m]); the model the conversation runs on, named by the model list
 *     (claude/global.anthropic.claude-opus-5-5[1m]), keeps that window, and a model with another window does not;
 *   - the window a usage event reports comes before the model list's on every agent's page;
 *   - a window the engine learns once the program starts reaches the head when the model list is read again;
 *   - an ask for the agent's account that is never answered fails in time, and the next ask goes;
 *   - the ring is a share of the point where the agent compacts, the box's first line its rest, and with no window
 *     known the line says only how many tokens are in use;
 *   - the head line of the box names the model as the Context usage dialog does.
 * With made-up ids.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const vm = require('../../src/ui/view-model');
const U = require('../../media/context-usage.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PICK = 'claude/global.anthropic.claude-stand-in-5[1m]';
const replayed = (n, model, window) => [
  { type: 'turnStart', turnId: `r${n}`, at: 1000 + n, modelId: model },
  { type: 'usage', input: 1, output: 1, cacheRead: 531000, cacheWrite: 300, contextUsed: 531300, contextWindow: window },
  { type: 'turnEnd', turnId: `r${n}`, reason: 'endTurn', at: 2000 + n },
];
const reduce = (engine, events) => vm.head(vm.reduceAll([{ type: 'ui.agent', engine }, ...events], null, () => 9000));

test('the model a conversation runs on keeps the window its replayed replies gave it under another name', () => {
  const list = { type: 'ui.model', model: { id: PICK, name: 'Stand-in 5 (1M context)', vendor: 'Anthropic', contextWindow: 0 } };
  const h = reduce('claude', [...replayed(1, 'claude/claude-stand-in-5[1m]', 1000000), list]);
  assert.deepEqual([h.model.id, h.contextWindow, h.contextPct], [PICK, 1000000, 53], 'the replay\'s million, not the list\'s window');
  const guessed = { type: 'ui.model', model: { ...list.model, contextWindow: 200000 } };
  assert.equal(reduce('claude', [...replayed(1, 'claude/claude-stand-in-5[1m]', 1000000), guessed]).contextWindow, 1000000, 'nor a window the list gives it');
  const other = reduce('claude', [...replayed(1, 'claude/claude-stand-in-5', 200000), list]);
  assert.equal(other.contextWindow, 0, 'the same model without the [1m] mark is another model with a window of its own');
});

test('the window a usage event reports comes before the model list\'s on every agent\'s page', () => {
  for (const engine of ['claude', 'codex', 'opencode']) {
    const h = reduce(engine, [{ type: 'ui.model', model: { id: 'm/stand-in', name: 'Stand-in', vendor: '', contextWindow: 997500 } },
      { type: 'turnStart', turnId: 't', at: 1, modelId: 'm/stand-in' },
      { type: 'usage', input: 100000, output: 10, cacheRead: 0, cacheWrite: 0, contextUsed: 100000, contextWindow: 361000 }]);
    assert.equal(h.contextWindow, 361000, `${engine}: the window reported, not the one the list kept`);
  }
});

const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
async function until(ok, what, ms = 5000) {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`gave up waiting for ${what}`);
    await settle(5);
  }
}
function panelWith({ listModels = async () => [], contextUsage = null, contextAskMs } = {}) {
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  if (contextUsage) conversation.contextUsage = contextUsage;
  let t = 1000;
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels, respond: () => {}, now: () => t,
    ...(contextAskMs ? { contextAskMs } : {}) });
  panel.fromPage({ type: 'ready' });
  return { panel, chat, conversation, tick: (ms) => { t += ms; } };
}

test('a window the engine learns after the page has the model reaches the head once the agent says its models changed', async () => {
  let window = 0;
  const { panel, chat, conversation } = panelWith({ listModels: async () => [{ id: PICK, name: 'Stand-in 5 (1M context)', vendor: 'Anthropic', contextWindow: window }] });
  try {
    chat.dispatch({ type: 'ui.model', model: { id: PICK, name: 'Stand-in 5 (1M context)', vendor: 'Anthropic', contextWindow: 0 } });
    await settle();
    assert.equal(vm.head(chat.state).contextWindow, 0, 'no window known yet');
    window = 1000000;
    conversation.emit({ type: 'modelsChanged' });
    await until(() => vm.head(chat.state).contextWindow === 1000000, 'the window the list now gives');
  } finally { panel.dispose(); }
});

test('an ask for the agent\'s account that is never answered fails in time, and the next one goes', async () => {
  let asked = 0;
  const { panel, chat, tick } = panelWith({ contextUsage: () => { asked += 1; return new Promise(() => {}); }, contextAskMs: 150 });
  try {
    chat.dispatch({ type: 'usage', input: 2, cacheRead: 531000, cacheWrite: 300, output: 12, contextUsed: 531300 });
    panel.fromPage({ type: 'contextUsage' });
    const said = () => panel.posted.filter((m) => m && m.type === 'contextUsage');
    await until(() => said().some((m) => m.state === 'failed'), 'the failure');
    assert.deepEqual(said().map((m) => m.state), ['loading', 'failed']);
    assert.match(said()[1].reason, /^no answer came in \d+ seconds$/);
    tick(60000);
    panel.fromPage({ type: 'contextUsage' });
    await settle(30);
    assert.equal(asked, 2, 'the next ask goes');
  } finally { panel.dispose(); }
});

test('the ring is a share of where the agent compacts, as the box\'s first line is, and with no window it says the count alone', () => {
  const at = (used, window, autoCompactAt, model = '') => ({ contextUsed: used, contextWindow: 200000, model: { id: PICK, name: 'Stand-in 5 (1M context)' },
    contextDetail: { used, window, autoCompactAt, categories: [], parts: [], memoryFiles: [], agents: [], ...(model ? { model } : {}) } });
  const h = at(531300, 1000000, 967000);
  assert.deepEqual([U.ringShare(h), U.remainingLine(h)], [55, '45% of context remaining until auto-compact.'], 'the ring and the line say the same share of the 967k');
  assert.equal(U.usageView(h).figures, '531.3k / 1M tokens (53%)', 'the head line counts in the window, as the Claude Code panel\'s dialog does');
  const lowered = at(300000, 400000, 367000);
  assert.deepEqual([U.ringShare(lowered), U.remainingLine(lowered)], [82, '18% of context remaining until auto-compact.']);
  const plain = { contextUsed: 150000, contextWindow: 200000 };
  assert.deepEqual([U.ringShare(plain), U.remainingLine(plain)], [75, '25% of context remaining.'], 'with no compaction point, of the window');
  const unknown = { contextUsed: 531300, contextWindow: 0 };
  assert.deepEqual([U.ringShare(unknown), U.remainingLine(unknown)], [null, '531.3k tokens in context.'], 'with no window known, the ring is empty and the line counts only');
});

test('the head line of the box over the ring names the model as the dialog does, before the account comes and after', () => {
  const before = { contextUsed: 531300, contextWindow: 1000000, model: { id: PICK, name: 'Stand-in 5 (1M context)' } };
  assert.equal(U.modelOf(before, []), 'Stand-in 5', 'without the window it is offered with, which the line counts');
  const after = { ...before, contextDetail: { used: 531300, window: 1000000, autoCompactAt: 967000, categories: [], parts: [], memoryFiles: [], agents: [], model: 'global.anthropic.claude-opus-5-5' } };
  assert.equal(U.modelOf(after, []), 'Opus 5.5', 'a Bedrock id named by its family and version');
  assert.equal(U.usageView(after).model, U.modelOf(after, []), 'as the dialog names it');
  assert.match(chatText.script(), /el\('span', 'ctx-model', CU \? CU\.modelOf\(head, models\.list\) : m\.model\)/, 'the box over the ring takes that name');
});
