// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A new OpenCode conversation's first message while agentTower.chat.model is empty waits for a model to be picked
 * (src/host/model-choice.js). Dismissing the picker sends nothing, and the message's words go back to the box.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { withModelChoice } = require('../../src/host/model-choice');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));

test("a message whose model picker was dismissed is not sent, and its words go back to the box", async () => {
  const inner = createFakeConversation({ turns: [] });
  inner.engine = 'opencode';
  const sent = [];
  inner.send = async (text) => { sent.push(text); return { type: 'turnEnd', turnId: 't1', reason: 'endTurn' }; };
  const told = [];
  const conversation = withModelChoice(inner, { needsChoice: true, choose: async () => null, tell: (t) => told.push(t) });
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  try {
    panel.fromPage({ type: 'ready' });
    await settle();
    panel.fromPage({ type: 'send', text: 'hello there' });
    await settle(150);
    assert.deepEqual(sent, [], 'nothing reaches OpenCode');
    assert.deepEqual(told, ["Couldn't send the message: choose a model first."]);
    assert.deepEqual(panel.posted.filter((m) => m.type === 'unsent').map((m) => m.texts), [['hello there']], 'the words go back to the box');
    assert.equal(chat.state.items.filter((it) => it.kind === 'user' && !it.hidden).length, 0, 'no row of it stays in the conversation');
  } finally { chat.dispose(); }
});
