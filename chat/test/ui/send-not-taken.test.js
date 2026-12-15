// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message the conversation did not take, with nothing of it in the conversation: its send() ended with null, a turn
 * that ended in error or was stopped, or failed, and the conversation gave no userMessage and withdrew none meanwhile.
 * The page gives its words back as not sent (giveBack, 'unsent'), and its own row of it goes, as when the engine
 * withdraws a message it did not send. A Codex conversation keeps its own handling of a refused send.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const posted = (panel, type) => panel.posted.filter((m) => m.type === type);
const unsent = (panel) => posted(panel, 'unsent').map(({ texts, queued }) => ({ texts, queued }));

function setup(engine, send) {
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  conversation.send = send;
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  panel.fromPage({ type: 'ready' });
  return { conversation, panel, chat };
}

test('an OpenCode message whose send() ends with null and nothing of it in the conversation goes back to the page as not sent', async () => {
  const { panel, chat } = setup('opencode', async () => null);
  try {
    await settle();
    panel.fromPage({ type: 'send', text: 'hello there' });
    await settle(100);
    assert.deepEqual(unsent(panel), [{ texts: ['hello there'], queued: false }]);
  } finally { chat.dispose(); }
});

test('a Claude Code message the conversation did not take goes back as not sent, and the row the page drew as it sent it goes', async () => {
  let end = null;
  const { panel, chat } = setup('claude', () => new Promise((r) => { end = r; }));
  try {
    await settle();
    panel.fromPage({ type: 'send', text: 'hello there' });
    await settle(40);
    assert.equal(chat.state.items.filter((it) => it.kind === 'user' && !it.hidden).length, 1, 'shown as it is sent');
    end({ type: 'turnEnd', turnId: '', reason: 'error', error: { kind: 'failed', message: 'the conversation was closed in this window' } });
    await settle(100);
    assert.deepEqual(unsent(panel), [{ texts: ['hello there'], queued: false }]);
    assert.equal(chat.state.items.filter((it) => it.kind === 'user' && !it.hidden).length, 0, 'its row goes');
  } finally { chat.dispose(); }
});

test('a message sent while a turn runs that the conversation did not take goes back as a queued one, and leaves the queue', async () => {
  const { conversation, panel, chat } = setup('opencode', async () => null);
  try {
    await settle();
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'userMessage', text: 'first', at: 1 });
    await settle(40);
    panel.fromPage({ type: 'send', text: 'second' });
    await settle(100);
    assert.deepEqual(unsent(panel), [{ texts: ['second'], queued: true }]);
    assert.deepEqual(vm.head(chat.state).queued, [], 'its queued row goes');
  } finally { chat.dispose(); }
});

test('a send() that fails gives the words back as not sent too', async () => {
  const { panel, chat } = setup('opencode', async () => { throw new Error('the conversation host is not running'); });
  try {
    await settle();
    panel.fromPage({ type: 'send', text: 'hello there' });
    await settle(100);
    assert.deepEqual(unsent(panel), [{ texts: ['hello there'], queued: false }]);
  } finally { chat.dispose(); }
});

test('nothing goes back for a message the conversation gave, nor for one it withdrew, which the withdrawal gives back once', async () => {
  let end = null;
  const { conversation, panel, chat } = setup('opencode', () => new Promise((r) => { end = r; }));
  try {
    await settle();
    panel.fromPage({ type: 'send', text: 'taken' });
    await settle(20);
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'userMessage', text: 'taken', at: 1 });
    conversation.emit({ type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 2 });
    end({ type: 'turnEnd', turnId: 't1', reason: 'aborted' });
    await settle(100);
    assert.deepEqual(unsent(panel), [], 'it is in the conversation');
    conversation.emit({ type: 'turnStart', turnId: 't2', at: 3 });
    conversation.emit({ type: 'userMessage', text: 'first', at: 3 });
    await settle(20);
    panel.fromPage({ type: 'send', text: 'held' });
    await settle(20);
    conversation.emit({ type: 'userMessage', messageId: 'h1', ownId: true, text: 'held', at: 4, held: true });
    conversation.emit({ type: 'userMessageWithdrawn', messageId: 'h1', reason: 'discarded' });
    end(null);
    await settle(100);
    assert.deepEqual(unsent(panel), [{ texts: ['held'], queued: true }], 'once, from the withdrawal');
  } finally { chat.dispose(); }
});

test('a send() that ends with nothing at all counts as sent', async () => {
  const { panel, chat } = setup('opencode', async () => undefined);
  try {
    await settle();
    panel.fromPage({ type: 'send', text: 'hello there' });
    await settle(100);
    assert.deepEqual(unsent(panel), []);
  } finally { chat.dispose(); }
});

test('a Codex conversation keeps its own handling of a send it did not take', async () => {
  const { panel, chat } = setup('codex', async () => null);
  try {
    await settle();
    panel.fromPage({ type: 'send', text: 'hello there' });
    await settle(100);
    assert.deepEqual(unsent(panel), []);
  } finally { chat.dispose(); }
});
