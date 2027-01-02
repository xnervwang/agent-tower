// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for taking back a Claude Code message that has not been written to the program yet
 * (src/engines/claude/conversation.js waitToWrite(), takeBack()). Its held row keeps the `waiting` flag until the
 * message is reported held without it. The page offers Remove from queue on that row once the queue lists it, but never
 * Send now, since no program holds the message yet. The panel passes Remove to the agent's takeBack(). The last test
 * covers the agent map's text for a session-only prompt that no running program can deliver. Events are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const posted = (panel, type) => panel.posted.filter((m) => m.type === type);
const lastHead = (panel) => panel.posted.filter((m) => m.head).pop().head;

test('the waiting flag stays on a held row until an event holds the message without it', () => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduce(s, { type: 'userMessage', messageId: 'w1', text: 'waits', at: 2, held: true, waiting: true });
  assert.deepEqual(vm.head(s).held.map((x) => [x.messageId, x.waiting === true]), [['w1', true]]);
  s = vm.reduce(s, { type: 'userMessage', messageId: 'w1', text: 'waits', at: 3, held: true });
  assert.deepEqual(vm.head(s).held.map((x) => [x.messageId, x.waiting === true]), [['w1', false]], 'once written to the program, it is held like any other queued message');
});

test('Remove from queue appears on any row in the queue, waiting or not, but Send now only on rows the program already holds', () => {
  const at = PAGE.indexOf('function heldRows(h)');
  assert.ok(at > 0);
  const fn = PAGE.slice(at, PAGE.indexOf('\n  }\n', at));
  const buttons = PAGE.slice(PAGE.indexOf('function heldButtons('), PAGE.indexOf('\n  }\n', PAGE.indexOf('function heldButtons(')));
  assert.match(fn, /const acts = ids\.includes\(it\.messageId\);/, 'the queue buttons appear on every row the queue lists');
  assert.match(buttons, /if \(!state \|\| !buttons\) return;/);
  assert.match(fn, /const changeable = held\.filter\(\(it\) => ids\.includes\(it\.messageId\) && !it\.waiting\);/, 'Send now considers only rows the program already holds');
  assert.match(fn, /const can = acts && sends && changeable\.includes\(it\);/, 'Send now and Send all now only on those rows');
  assert.match(fn, /const all = can && changeable\.length > 1 && it === changeable\[changeable\.length - 1\];/, 'and Send all now goes on the last of them');
});

test('the panel passes Remove from queue on a waiting message to the agent, and the message is not restored', async () => {
  const c = createFakeConversation({ turns: [] });
  c.engine = 'claude';
  const calls = [];
  Object.assign(c, {
    queued: async () => [],
    queueActions: () => ({ takeBack: false, sendNow: false }),
    takeBack: async (id) => { calls.push(id); c.emit({ type: 'userMessageWithdrawn', messageId: id, reason: 'takenBack' }); return true; },
    sendNow: async () => false,
  });
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: c, listModels: async () => [], respond() {} });
  panel.fromPage({ type: 'ready' });
  try {
    await settle();
    c.emit({ type: 'userMessage', messageId: 'w1', text: 'waits for the old program', at: 2, held: true, waiting: true });
    c.emit({ type: 'queue', messageIds: ['w1'] });
    c.emit({ type: 'sendWait', reason: 'stale', waitsFor: 'turn', canSwitch: true, at: 3 });
    await settle(40);
    assert.deepEqual([lastHead(panel).heldActions, lastHead(panel).held.map((x) => [x.messageId, x.waiting === true])], [{ ids: ['w1'], sendNow: false }, [['w1', true]]]);
    panel.fromPage({ type: 'heldAction', action: 'remove', id: 'w1' });
    await settle(40);
    c.emit({ type: 'queue', messageIds: [] });
    c.emit({ type: 'sendWait', reason: '', at: 4 });
    await settle(100);
    assert.deepEqual(calls, ['w1']);
    assert.deepEqual([lastHead(panel).held, lastHead(panel).heldActions, lastHead(panel).sendWait], [[], null, null], 'the row, its buttons and the line above it are removed');
    assert.equal(posted(panel, 'unsent').length, 0, 'a message taken back is not put back in the message box');
    assert.equal(posted(panel, 'note').length, 0, 'and no error note is posted');
  } finally { chat.dispose(); }
});

test('the agent map says a session-only prompt is not delivered while no Claude Code process runs the conversation', () => {
  const at = PAGE.indexOf('function scheduledItem(x)');
  assert.ok(at > 0);
  const fn = PAGE.slice(at, PAGE.indexOf('\n  }\n', at));
  assert.match(fn, /: 'Not delivered while no Claude Code process runs this conversation: its next process takes it up again\.'/);
  assert.match(fn, /x\.durable \? 'Will not be delivered: no Claude Code runs in this project to deliver it\.'/, 'a durable prompt keeps its own reason');
});
