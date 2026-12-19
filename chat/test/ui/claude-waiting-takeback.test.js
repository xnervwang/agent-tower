// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for taking back a Claude Code message that waits to be written at all (src/engines/claude/conversation.js
 * waitToWrite(), takeBack()): its held row keeps that it waits (`waiting`) until it is given held again without it,
 * the page offers Remove from queue on it once the queue names it but never Send now, which no program could act on,
 * and the panel takes Remove to the agent's takeBack(); taken back, its words do not come back to the box. And the
 * agent map's words for a prompt of its session that no program delivers now. Events are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const posted = (panel, type) => panel.posted.filter((m) => m.type === type);
const lastHead = (panel) => panel.posted.filter((m) => m.head).pop().head;

test('a held row keeps that its message waits to be written until the message is given held again without it', () => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduce(s, { type: 'userMessage', messageId: 'w1', text: 'waits', at: 2, held: true, waiting: true });
  assert.deepEqual(vm.head(s).held.map((x) => [x.messageId, x.waiting === true]), [['w1', true]]);
  s = vm.reduce(s, { type: 'userMessage', messageId: 'w1', text: 'waits', at: 3, held: true });
  assert.deepEqual(vm.head(s).held.map((x) => [x.messageId, x.waiting === true]), [['w1', false]], 'written to the program, it is held as any queued message is');
});

test('the page offers Remove from queue on a waiting row the queue names, and Send now only on rows the program holds', () => {
  const at = PAGE.indexOf('function heldRows(h)');
  assert.ok(at > 0);
  const fn = PAGE.slice(at, PAGE.indexOf('\n  }\n', at));
  assert.match(fn, /if \(!state \|\| !ids\.includes\(it\.messageId\)\) return row;/, 'the buttons come on any row the queue names');
  assert.match(fn, /const changeable = held\.filter\(\(it\) => ids\.includes\(it\.messageId\) && !it\.waiting\);/, 'Send now counts only the rows the program has');
  assert.match(fn, /if \(h\.heldActions\.sendNow && it === changeable\[changeable\.length - 1\]\) \{/, 'and goes on the last of those');
});

test('the panel takes Remove from queue on a waiting message to the agent, and its words stay gone', async () => {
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
    assert.deepEqual([lastHead(panel).held, lastHead(panel).heldActions, lastHead(panel).sendWait], [[], null, null], 'its row, its buttons and the line over it go');
    assert.equal(posted(panel, 'unsent').length, 0, 'taken back, its words do not come back to the message box');
    assert.equal(posted(panel, 'note').length, 0, 'and nothing says it could not be taken back');
  } finally { chat.dispose(); }
});

test('the agent map says a prompt of the session alone is not delivered while no Claude Code process runs the conversation', () => {
  const at = PAGE.indexOf('function scheduledItem(x)');
  assert.ok(at > 0);
  const fn = PAGE.slice(at, PAGE.indexOf('\n  }\n', at));
  assert.match(fn, /: 'Not delivered while no Claude Code process runs this conversation: its next process takes it up again\.'/);
  assert.match(fn, /x\.durable \? 'Will not be delivered: no Claude Code runs in this project to deliver it\.'/, 'a durable one keeps its own words');
});
