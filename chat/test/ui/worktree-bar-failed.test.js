// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A page whose folder is not the workspace's waits to show its log until the host says whether the conversation is in a
 * worktree (chat.js opening 'worktree'). When git gives no answer, the host replies with no bar, so that the log shows
 * at once instead of when the page stops waiting.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const until = async (done) => { for (let i = 0; i < 100 && !done(); i++) await new Promise((r) => setTimeout(r, 30)); };

test('a worktree lookup that fails still tells the page, with no bar', async () => {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = Object.assign(createFakeConversation({ turns: [] }), { cwd: '/w/repo-wt' });
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {},
    worktreeOf: async () => { throw new Error('git worktree list failed'); } });
  const bars = () => panel.posted.filter((m) => m.type === 'worktree').map(({ now, ...m }) => m);
  try {
    panel.fromPage({ type: 'ready' });
    await until(() => bars().length === 1);
    assert.deepEqual(bars(), [{ type: 'worktree' }]);
    assert.equal(chat.worktree, null);
  } finally { chat.dispose(); }
});
