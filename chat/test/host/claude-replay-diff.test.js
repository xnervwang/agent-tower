// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's page drawn from its history (ChatPanel replay), as after a reload of a window whose
 * conversations run in the background: the first request still waiting for its answer opens its diff by itself, as
 * Claude Code's panel opens it again after a reload, a moment later as a request that comes to the head of the queue
 * opens (followQueue); a request answered in the history opens none. The ids and paths are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const edit = (id, file, at) => ({ type: 'permission', requestId: id, at,
  request: { kind: 'edit', tool: 'Edit', title: `Make this edit to ${file}?`, diff: { path: `/w/${file}`, before: 'version = 1\n', after: 'version = 2\n' } } });

function replayed(events) {
  const timers = [];
  const panel = createFakePanel();
  const conv = createFakeConversation({ turns: [] });
  conv.engine = 'claude';
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], now: () => 1000,
    setTimer: (fn) => { timers.push(fn); return timers.length; }, clearTimer: () => {} });
  const opened = [];
  chat.openDiff = async (id, o = {}) => { opened.push([id, o.byItself === true]); };
  chat.dispatch({ type: 'ui.agent', engine: 'claude' });
  chat.replay(events);
  for (const fn of timers.splice(0)) fn();
  return { opened, dispose: () => panel.dispose() };
}

test('after its history is drawn, the first request still waiting opens its diff by itself', () => {
  const r = replayed([{ type: 'turnStart', turnId: 't1', at: 1 }, edit('req-a', 'alpha.txt', 2), edit('req-b', 'beta.txt', 3)]);
  try {
    assert.deepEqual(r.opened, [['req-a', true]], 'the head of the queue alone, as the queue opens it');
  } finally { r.dispose(); }
});

test('a request answered in the history opens no diff', () => {
  const r = replayed([{ type: 'turnStart', turnId: 't1', at: 1 }, edit('req-a', 'alpha.txt', 2), { type: 'permissionSettled', requestId: 'req-a', decision: 'allowOnce', at: 3 },
    { type: 'turnEnd', turnId: 't1', at: 4 }]);
  try {
    assert.deepEqual(r.opened, []);
  } finally { r.dispose(); }
});
