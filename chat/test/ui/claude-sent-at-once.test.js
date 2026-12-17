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

test('the same words sent twice before the turn begins show twice: the one the agent holds takes its row\'s place, not a third row', () => {
  let s = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'ui.sending', text: TEXT }, { type: 'ui.sending', text: TEXT }], vm.initialState(), 1000);
  assert.deepEqual(users(s).map((u) => u.sending), [true, true], 'both shown as they are sent');
  const rows = s.items.filter((i) => i.kind === 'user').map((i) => i.id);
  s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 1200 }, { type: 'userMessage', text: TEXT, messageId: 'm-2', held: true, at: 1300 }], s, 1300);
  assert.deepEqual(users(s), [{ text: TEXT, sending: true, turn: 't1', messageId: null }], 'the held one leaves the log for its held row');
  assert.deepEqual(vm.head(s).held.map((h) => [h.messageId, h.text, h.at]), [['m-2', TEXT, 1000]], 'held, at the time the page sent it');
  assert.equal(s.items.find((i) => i.id === rows[0]).hidden, undefined, 'the first row stays');
  s = vm.reduceAll([{ type: 'userMessage', text: TEXT, messageId: 'm-1', at: 2000 }, { type: 'text', delta: 'E1C6', at: 2100 }, { type: 'turnEnd', turnId: 't1', reason: 'done', at: 2200 }], s, 2200);
  assert.deepEqual(users(s), [{ text: TEXT, sending: false, turn: 't1', messageId: 'm-1' }], 'the first comes back in its row');
  assert.equal(vm.head(s).held.length, 1);
  s = vm.reduceAll([{ type: 'turnStart', turnId: 't2', at: 2300 }, { type: 'userMessage', text: TEXT, messageId: 'm-2', at: 2300 }], s, 2300);
  assert.deepEqual(users(s).map((u) => [u.messageId, u.sending]), [['m-1', false], ['m-2', false]], 'two rows for the two the program got');
  assert.deepEqual(vm.head(s).held, [], 'and no held row left');
});

test('a message sent while the page thinks the conversation idle, that the agent holds, shows once', () => {
  let s = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'ui.sending', text: TEXT }], vm.initialState(), 1000);
  s = vm.reduce(s, { type: 'userMessage', text: TEXT, messageId: 'm-1', held: true, at: 1100 }, 1100);
  assert.deepEqual(users(s), [], 'its sending row gives way to the held row');
  assert.deepEqual(vm.head(s).held.map((h) => h.messageId), ['m-1']);
  assert.deepEqual(s.sending, []);
  const other = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'ui.sending', text: 'Other words' }, { type: 'userMessage', text: TEXT, messageId: 'm-9', held: true, at: 1100 }], vm.initialState(), 1100);
  assert.deepEqual(users(other).map((u) => [u.text, u.sending]), [['Other words', true]], 'a row of other words stays');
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

test('from the moment it sends, a Claude Code page is busy until the conversation has the message, as the Claude Code panel is', () => {
  let s = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'ui.sending', text: TEXT }], vm.initialState(), 1000);
  assert.deepEqual([vm.head(s).status, vm.head(s).sending, vm.head(s).turnStartedAt], ['working', true, 1000],
    'busy, its time counted from the send, while no turn has begun for it');
  const started = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1500 }, 1500);
  assert.deepEqual([vm.head(started).status, vm.head(started).sending], ['working', false], 'then the turn the conversation begins for it');
  s = vm.reduce(s, { type: 'ui.unsent', text: TEXT }, 2000);
  assert.deepEqual([vm.head(s).status, vm.head(s).sending, users(s)], ['idle', false, []],
    'a message the conversation did not take goes from the conversation, and the page is idle');
  const opencode = vm.reduceAll([{ type: 'ui.agent', engine: 'opencode' }, { type: 'ui.sending', text: TEXT }], vm.initialState(), 1000);
  const codex = vm.reduceAll([{ type: 'ui.agent', engine: 'codex' }, { type: 'ui.sending', text: TEXT }], vm.initialState(), 1000);
  assert.deepEqual([vm.head(opencode).status, vm.head(codex).status], ['idle', 'idle'], 'another agent\'s page goes by its engine, as before');
});

test('the panel shows a Claude Code page busy while the send waits on the conversation, and not once the send is over', async () => {
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'claude';
  let finish = null;
  conversation.send = () => new Promise((r) => { finish = r; });
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(path.join(__dirname, '..', '..')), conversation,
    listModels: async () => [], respond: () => {}, model: { id: 'claude/default', name: 'Default', contextWindow: 200000 } });
  try {
    panel.fromPage({ type: 'ready' });
    panel.fromPage({ type: 'send', text: TEXT });
    while (!finish) await new Promise((r) => setImmediate(r));
    assert.deepEqual([vm.head(chat.state).status, vm.head(chat.state).sending], ['working', true], 'busy while the conversation has not taken it');
    finish(null);
    while (vm.head(chat.state).sending) await new Promise((r) => setImmediate(r));
    assert.deepEqual([vm.head(chat.state).status, users(chat.state)], ['idle', []],
      'a send the conversation did not take leaves the page idle, the message gone from the conversation');
    while (!panel.posted.some((m) => m.type === 'unsent')) await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(panel.posted.filter((m) => m.type === 'unsent').map((m) => m.texts), [[TEXT]], 'and its words go back to the box');
  } finally { chat.dispose(); }
});
