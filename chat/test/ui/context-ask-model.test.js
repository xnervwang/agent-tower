// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When the chat panel asks the conversation again what fills its context (chat-panel.js askContextUsage): an answer
 * counts as fresh only for the model it was asked about. A switch of model leaves the size where it was, and the account
 * the engine gives for the new model's window has no categories, so the box over the ring or the dialog opened soon
 * after a switch asks again and gets the breakdown. Made-up models; the clock is the panel's own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const vm = require('../../src/ui/view-model');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const BASE = 'claude-fake-1';
const LONG = `${BASE}[1m]`;
const PLAIN = { type: 'ui.model', model: { id: `claude/${BASE}`, name: 'Fake 1', contextWindow: 200000 } };
const MARKED = { type: 'ui.model', model: { id: `claude/${LONG}`, name: 'Fake 1 (1M context)', contextWindow: 200000 } };
const windowOf = (m) => (/\[1m\]$/.test(m) ? 1000000 : 200000);

/* A panel whose conversation answers contextUsage for the model it runs on now, counting the questions. */
function panelOn() {
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  let model = BASE;
  const asked = [];
  conversation.contextUsage = async (o) => {
    asked.push({ ...o, model });
    const w = windowOf(model);
    return { model, totalTokens: 19900, maxTokens: w, percentage: 0, autoCompactAt: w - 33000,
      categories: [{ id: 'messages', name: 'Messages', tokens: 19900, kind: 'used' }, { id: 'free', name: 'Free space', tokens: w - 19900, kind: 'free' }], memoryFiles: [], agents: [] };
  };
  let t = 1000;
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, now: () => t });
  panel.fromPage({ type: 'ready' });
  return { panel, chat, asked, on: (m) => { model = m; }, tick: (ms) => { t += ms; } };
}
/* Turns of the event loop until `ok()`: the panel's request and its answer are promises with no timer. */
async function settled(ok, what) {
  for (let i = 0; i < 200; i++) {
    if (ok()) return;
    await new Promise((r) => setImmediate(r));
  }
  throw new Error(`gave up waiting for ${what}`);
}
const categories = (chat) => { const d = vm.head(chat.state).contextDetail; return d && Array.isArray(d.categories) ? d.categories.map((c) => c.label) : []; };

test('an answer is fresh only for the model it was asked about: right after a switch the box asks again and gets the breakdown', async () => {
  const t = panelOn();
  try {
    t.chat.dispatch(PLAIN);
    t.chat.dispatch({ type: 'usage', input: 2, cacheRead: 18000, cacheWrite: 1886, output: 12, contextUsed: 19900 });
    t.panel.fromPage({ type: 'contextUsage' });
    await settled(() => t.asked.length === 1 && categories(t.chat).includes('Messages'), 'the first answer');
    await settled(() => !t.chat.contextAsking, 'the first request to end');
    t.tick(1000);
    t.panel.fromPage({ type: 'contextUsage' });
    await settled(() => !t.chat.contextAsking, 'nothing asked');
    assert.equal(t.asked.length, 1, 'same size, same model, a second later: the answer stands');

    /* The switch, and the engine's account of the new window with no categories (conversation.js readWindow()). */
    t.on(LONG);
    t.chat.dispatch(MARKED);
    t.chat.dispatch({ type: 'context', window: 1000000, autoCompactAt: 967000, model: LONG, modelId: `claude/${LONG}` });
    assert.equal(vm.head(t.chat.state).contextUsed, 19900, 'the switch leaves the size as it was');
    t.tick(1000);
    t.panel.fromPage({ type: 'contextUsage' });
    await settled(() => t.asked.length === 2, 'the question about the new model');
    assert.equal(t.asked[1].model, LONG, 'asked once the program runs on the new model');
    await settled(() => categories(t.chat).includes('Messages') && vm.head(t.chat.state).contextDetail.window === 1000000, 'the new model\'s breakdown');
    await settled(() => !t.chat.contextAsking, 'the second request to end');

    t.tick(1000);
    t.panel.fromPage({ type: 'contextUsage' });
    await settled(() => !t.chat.contextAsking, 'nothing asked');
    assert.equal(t.asked.length, 2, 'and that answer is fresh for the new model in its turn');

    t.on(BASE);
    t.chat.dispatch(PLAIN);
    t.tick(1000);
    t.panel.fromPage({ type: 'contextUsage' });
    await settled(() => t.asked.length === 3, 'the question after switching back');
    assert.equal(t.asked[2].model, BASE, 'switching back asks again too');
  } finally { t.panel.dispose(); }
});

test('an answer asked about one model and given after a switch is not taken for the new model\'s', async () => {
  const t = panelOn();
  let release = null;
  const slow = t.chat.conversation.contextUsage;
  t.chat.conversation.contextUsage = (o) => new Promise((resolve) => { release = () => resolve(slow(o)); });
  try {
    t.chat.dispatch(PLAIN);
    t.chat.dispatch({ type: 'usage', input: 2, cacheRead: 18000, cacheWrite: 1886, output: 12, contextUsed: 19900 });
    t.panel.fromPage({ type: 'contextUsage' });
    await settled(() => typeof release === 'function', 'the question to be sent');
    t.on(LONG);
    t.chat.dispatch(MARKED);
    release();
    await settled(() => t.asked.length === 1 && !t.chat.contextAsking, 'the late answer');
    t.chat.conversation.contextUsage = slow;
    t.tick(1000);
    t.panel.fromPage({ type: 'contextUsage' });
    await settled(() => t.asked.length === 2, 'the question about the new model');
    assert.equal(t.asked[1].model, LONG, 'the answer to the question asked before the switch does not stand for the model switched to');
  } finally { t.panel.dispose(); }
});
