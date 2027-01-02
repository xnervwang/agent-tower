// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the line under a turn that failed, on all three kinds of conversation, as the Claude Code panel draws it:
 * Copy error, Try again, which sends what P.againWords gives (turn-error-latest.test.js), and Show logs, in the words of
 * the Claude Code panel's banner.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const P = require('../../media/chat.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();

test('a turn that ends in an error leaves a notice marked for its buttons; other notices are not', () => {
  let s = vm.initialState();
  for (const ev of [{ type: 'userMessage', text: 'Fix the build', at: 1 }, { type: 'turnStart', turnId: 'r1', at: 1 },
    { type: 'turnEnd', reason: 'error', error: { message: 'Model unavailable' }, at: 2 }]) s = vm.reduce(s, ev, 2);
  const notice = s.items.find((i) => i.kind === 'notice' && i.level === 'error');
  assert.equal(notice.turnError, true);
  const user = s.items.find((i) => i.kind === 'user');
  assert.equal(P.turnMessage(s.items, notice.turn), 'Fix the build', 'Try again sends the turn\'s message');
  assert.equal(user.turn, notice.turn);
  let t = vm.initialState();
  for (const ev of [{ type: 'turnStart', turnId: 'r1', at: 1 }, { type: 'turnEnd', reason: 'aborted', at: 2 }]) t = vm.reduce(t, ev, 2);
  assert.ok(t.items.every((i) => !i.turnError), 'a stopped turn has no such buttons');
});

test("Try again takes your own message of that turn, not another conversation's or a wake-up's", () => {
  const items = [{ kind: 'user', turn: 't1', text: 'from a peer', sender: { title: 'x' } }, { kind: 'user', turn: 't1', text: 'mine' },
    { kind: 'user', turn: 't2', text: 'wake', wakeup: true }];
  assert.equal(P.turnMessage(items, 't1'), 'mine');
  assert.equal(P.turnMessage(items, 't2'), '');
  assert.equal(P.turnMessage(items, null), '');
});

test('the page draws the three buttons, and the panel shows the logs', () => {
  assert.match(PAGE, /if \(time\) stampIn\(time, item\);\n\s*if \(item\.turnError === true\) entry\.el\.append\(errorActions\(item\)\);/);
  assert.match(PAGE, /row\.append\(btn\('Copy error', \(b\) => \{\n\s*api\.postMessage\(\{ type: 'copy', text: String\(item\.text \|\| ''\) \}\);/);
  assert.match(PAGE, /if \(asked\) row\.append\(btn\('Try again', \(\) => \{ if \(!head \|\| head\.status === 'idle'\) api\.postMessage\(\{ type: 'send', text: P\.againWords\(ordered\.map\(\(x\) => x\.item\)\) \}\); \}\)\);/, 'Try again sends what againWords gives (turn-error-latest.test.js)');
  assert.match(PAGE, /row\.append\(btn\('Show logs', \(\) => api\.postMessage\(\{ type: 'showLogs' \}\)\)\);/);
  const vscode = createFakeVscode();
  const ran = [];
  vscode.commands.executeCommand = async (id) => { ran.push(id); };
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }), listModels: async () => [], respond: () => {}, now: () => 1 });
  try {
    panel.fromPage({ type: 'ready' });
    panel.fromPage({ type: 'showLogs' });
    assert.ok(ran.includes('agentTower.chat.showLogs'));
  } finally { panel.dispose(); }
  void chat;
});
