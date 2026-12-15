// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message sent in a Claude Code conversation shows in it at once, as on the Claude Code panel. Claude Code gives the
 * message back (its replay, the engine's userMessage) only once the model answers, so a turn whose provider fails and
 * retries would otherwise leave the page empty under its retry line. The page puts the message in the conversation as
 * it sends it (ui.sending), and the userMessage that brings it back takes that row's place.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const vm = require('../../src/ui/view-model');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

/* The user rows the page draws: an item is never removed, and one that went is hidden. */
const users = (s) => s.items.filter((i) => i.kind === 'user' && i.hidden !== true).map((i) => ({ text: i.text, sending: !!i.sending, turn: i.turn, messageId: i.messageId || null }));
const TEXT = 'E1C6: Reply with just the word E1C6.';
const RETRY = { type: 'retry', attempt: 3, waitMs: 3000, error: { kind: 'unavailable', message: 'unknown' } };

test('a message sent while the conversation is idle shows at once, through the retries before Claude Code gives it back', () => {
  let s = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'ui.sending', text: TEXT }], vm.initialState(), 1000);
  assert.deepEqual(users(s), [{ text: TEXT, sending: true, turn: null, messageId: null }], 'shown before the turn begins');
  s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 1200 }, RETRY], s, 1300);
  assert.deepEqual(users(s), [{ text: TEXT, sending: true, turn: 't1', messageId: null }], 'in the turn that begins for it, under the retry line');
  const before = s.items.find((i) => i.kind === 'user').id;
  s = vm.reduceAll([{ type: 'userMessage', text: TEXT, messageId: 'm-1', at: 5000 }, { type: 'text', delta: 'E1C6', at: 5100 }], s, 5200);
  assert.deepEqual(users(s), [{ text: TEXT, sending: false, turn: 't1', messageId: 'm-1' }], 'the message that comes back takes the row\'s place');
  assert.equal(s.items.find((i) => i.kind === 'user').id, before, 'in the same place');
  assert.equal(s.items.indexOf(s.items.find((i) => i.kind === 'user')) < s.items.findIndex((i) => i.kind === 'text'), true);
});

test('a turn that fails before Claude Code gives the message back keeps the message, as it was sent', () => {
  const s = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'ui.sending', text: TEXT }, { type: 'turnStart', turnId: 't1', at: 1200 }, RETRY,
    { type: 'turnEnd', turnId: 't1', reason: 'error', at: 9000, error: { kind: 'unavailable', message: 'Model unavailable' } }], vm.initialState(), 9100);
  assert.deepEqual(users(s), [{ text: TEXT, sending: false, turn: 't1', messageId: null }]);
  const again = vm.reduce(s, { type: 'userMessage', text: 'Something else', at: 9500 }, 9500);
  assert.deepEqual(users(again).map((u) => u.text), [TEXT, 'Something else'], 'a later message is a message of its own');
});

test('a message the page could not send goes again, and another agent\'s page leaves showing to its engine', () => {
  const s = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'ui.sending', text: TEXT }, { type: 'ui.unsent', text: TEXT }], vm.initialState(), 1000);
  assert.deepEqual(users(s), []);
  const other = vm.reduceAll([{ type: 'ui.agent', engine: 'opencode' }, { type: 'ui.sending', text: TEXT }], vm.initialState(), 1000);
  assert.deepEqual(users(other), []);
  const panelSource = require('fs').readFileSync(path.join(__dirname, '..', '..', 'src', 'ui', 'chat-panel.js'), 'utf8');
  assert.match(panelSource, /if \(blocked\) \{ this\.dispatch\(\{ type: 'ui\.unsent', text \}\);/, 'the panel takes back the row of a message the agent refused');
  assert.match(panelSource, /if \(it\.kind !== 'user' \|\| it\.hidden === true\) continue;/, 'and does not count it among the user\'s messages for a rewind or a fork');
});

test('the panel puts a Claude Code message in the conversation as it sends it, and the one that comes back replaces it', async () => {
  const conversation = createFakeConversation({ turns: [[
    { type: 'turnStart', turnId: 't1' }, RETRY, { wait: 150 },
    { type: 'userMessage', text: TEXT, messageId: 'm-1' }, { type: 'text', delta: 'E1C6' }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn' },
  ]] });
  conversation.engine = 'claude';
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(path.join(__dirname, '..', '..')), conversation,
    listModels: async () => [], respond: () => {}, model: { id: 'claude/default', name: 'Default', contextWindow: 200000 } });
  try {
    panel.fromPage({ type: 'ready' });
    panel.fromPage({ type: 'send', text: TEXT });
    const end = Date.now() + 5000;
    while (!(chat.state.retry && users(chat.state).length) && Date.now() < end) await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual(users(chat.state).map((u) => [u.text, u.sending]), [[TEXT, true]], 'the message shows while the turn retries');
    while (chat.state.status !== 'idle' && Date.now() < end) await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual(users(chat.state).map((u) => [u.text, u.sending, u.messageId]), [[TEXT, false, 'm-1']], 'once, as it came back');
  } finally { chat.dispose(); }
});
