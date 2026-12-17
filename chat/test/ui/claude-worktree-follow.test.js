// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The In worktree bar at the top of a conversation's page follows the conversation into a worktree it entered with
 * EnterWorktree, as the Claude Code panel follows it: the panel asks for the folder its last message was written in
 * (a Claude Code conversation's workingFolder(), from its transcript), else the one it started in, when the page is
 * ready and again at the end of each turn; leaving the worktree takes the bar away.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const CONV = fs.readFileSync(path.join(ROOT, '..', 'src', 'engines', 'claude', 'conversation.js'), 'utf8');
const until = async (done) => { for (let i = 0; i < 100 && !done(); i++) await new Promise((r) => setTimeout(r, 30)); };

test('the bar follows the folder the conversation\'s last message was written in, at the end of each turn', async () => {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  let folder = '';
  const conversation = Object.assign(createFakeConversation({ turns: [] }), { cwd: '/w/repo', workingFolder: () => folder });
  const asked = [];
  const trees = { '/w/repo/.claude/worktrees/wt-a': { name: 'wt-a', dir: '/w/repo/.claude/worktrees/wt-a' } };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {},
    worktreeOf: async (cwd) => { asked.push(cwd); return trees[cwd] || null; } });
  const bars = () => panel.posted.filter((m) => m.type === 'worktree').map(({ now, ...m }) => m);
  try {
    panel.fromPage({ type: 'ready' });
    await until(() => bars().length === 1);
    assert.deepEqual([asked, bars()], [['/w/repo'], [{ type: 'worktree' }]], 'before a message, the folder it started in: no bar');

    folder = '/w/repo/.claude/worktrees/wt-a';
    conversation.emit({ type: 'turnEnd', reason: 'endTurn' });
    await until(() => bars().length === 2);
    assert.deepEqual(bars()[1], { type: 'worktree', name: 'wt-a' }, 'a turn that entered a worktree ends with the bar');
    assert.equal(asked[1], '/w/repo/.claude/worktrees/wt-a');

    folder = '/w/repo';
    conversation.emit({ type: 'turnEnd', reason: 'endTurn' });
    await until(() => bars().length === 3);
    assert.deepEqual(bars()[2], { type: 'worktree' }, 'and one that left it, without');
  } finally { chat.dispose(); }
});

test('a Claude Code conversation reads its working folder from its transcript\'s last message', () => {
  assert.match(CONV, /conv\.workingFolder = \(\) => \{\n\s*const file = transcript\(\);\n\s*const s = file \? sessions\.summarize\(file\) : null;\n\s*return s && typeof s\.cwd === 'string' \? s\.cwd : '';\n\s*\};/);
});
