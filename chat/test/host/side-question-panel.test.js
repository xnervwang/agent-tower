// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the chat panel's side of a side question: the page is told it can ask one where the conversation answers
 * them, the panel asks with the history the page gives and a signal of its own, a newer question or Clear withdraws the
 * one waiting, each answer goes back with its id, and closing the tab withdraws one still waiting; Ask Side Question
 * About Reply Text opens the box with the words.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
async function until(ok, what) {
  const end = Date.now() + 5000;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`gave up waiting for ${what}`);
    await settle(5);
  }
}

function setup(sideQuestion) {
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  if (sideQuestion) conversation.sideQuestion = sideQuestion;
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, now: () => 1000 });
  panel.fromPage({ type: 'ready' });
  return { panel, chat };
}
/* What the panel posted, without the time it stamps on each. */
const bare = (m) => { const { now, ...rest } = m; return rest; };
const answers = (panel) => panel.posted.filter((m) => m.type === 'sideAnswer').map(bare);

test('the page is told it can ask, and an answer goes back with its id', async () => {
  const asked = [];
  const { panel } = setup(async (q, o) => { asked.push([q, o.history, o.signal && typeof o.signal.aborted]); return { response: `answer to ${q}`, synthetic: false }; });
  try {
    assert.equal(panel.posted.filter((m) => m.type === 'caps').pop().sideQuestion, true);
    panel.fromPage({ type: 'sideQuestion', id: 's1', question: 'Why?', history: [{ question: 'A?', response: 'a' }] });
    await until(() => answers(panel).length === 1, 'the answer');
    assert.deepEqual(asked, [['Why?', [{ question: 'A?', response: 'a' }], 'boolean']]);
    assert.deepEqual(answers(panel)[0], { type: 'sideAnswer', id: 's1', response: 'answer to Why?', synthetic: false });
  } finally { panel.dispose(); }
  const none = setup(null);
  try {
    assert.equal(none.panel.posted.filter((m) => m.type === 'caps').pop().sideQuestion, false, 'a conversation without side questions: none');
  } finally { none.panel.dispose(); }
});

test('a newer question withdraws the one waiting, as Clear does, and closing the tab withdraws it too', async () => {
  const signals = [];
  const waitFor = (signal) => new Promise((resolve) => signal.addEventListener('abort', () => resolve({ error: 'Side question cancelled', code: 'cancelled' }), { once: true }));
  const { panel } = setup(async (q, o) => { signals.push(o.signal); return waitFor(o.signal); });
  panel.fromPage({ type: 'sideQuestion', id: 's1', question: 'One?' });
  await until(() => signals.length === 1, 'the first');
  panel.fromPage({ type: 'sideQuestion', id: 's2', question: 'Two?' });
  await until(() => answers(panel).length === 1, 'the first withdrawn');
  assert.deepEqual([signals[0].aborted, answers(panel)[0].id, answers(panel)[0].code], [true, 's1', 'cancelled']);
  panel.fromPage({ type: 'cancelSideQuestion', id: 'nope' });
  await settle();
  assert.equal(signals[1].aborted, false, 'Clear names the one it withdraws');
  panel.fromPage({ type: 'cancelSideQuestion', id: 's2' });
  await until(() => answers(panel).length === 2, 'the second withdrawn');
  panel.fromPage({ type: 'sideQuestion', id: 's3', question: 'Three?' });
  await until(() => signals.length === 3, 'the third');
  panel.dispose();
  assert.equal(signals[2].aborted, true, 'the tab closed');
});

test('Ask Side Question About Reply Text tells the page to open the box with the words', () => {
  const { panel, chat } = setup(async () => ({ response: 'x' }));
  try {
    chat.askAbout('the picked words');
    chat.askAbout('   ');
    assert.deepEqual(panel.posted.filter((m) => m.type === 'askAbout').map(bare), [{ type: 'askAbout', text: 'the picked words' }]);
  } finally { panel.dispose(); }
});
