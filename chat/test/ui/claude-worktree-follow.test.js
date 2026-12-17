// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The In worktree bar at the top of a conversation's page follows the conversation into a worktree it entered with
 * EnterWorktree, as the Claude Code panel follows it: the panel asks the host for its bar when the page is ready and
 * again at the end of each turn, and for a Claude Code conversation the host looks in the folder its transcript's last
 * message was written in, else the one it started in; leaving the worktree takes the bar away.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const until = async (done) => { for (let i = 0; i < 100 && !done(); i++) await new Promise((r) => setTimeout(r, 30)); };

test('the bar is asked for again at the end of each turn, and follows the folder the host finds', async () => {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  /* The folder the host finds the conversation in, as its transcript's last message has it ('' for none yet). */
  let folder = '';
  const conversation = Object.assign(createFakeConversation({ turns: [] }), { cwd: '/w/repo' });
  const asked = [];
  const trees = { '/w/repo/.claude/worktrees/wt-a': { name: 'wt-a', dir: '/w/repo/.claude/worktrees/wt-a' } };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {},
    worktreeOf: async (cwd) => { const at = folder || cwd; asked.push(at); return trees[at] || null; } });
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

test('the host looks for a Claude Code conversation\'s bar in the folder its transcript\'s last message was written in', () => {
  assert.match(INDEX, /worktreeOf: \(cwd\) => worktreeOf\(\(conv\.engine === 'claude' && claudeFolderNow\(entry\.id, cwd\)\) \|\| cwd\),/);
  assert.match(INDEX, /const file = S\.transcriptOf\(id, \{ cwd, env: \{ \.\.\.process\.env, CLAUDE_CONFIG_DIR: claude\.home\(process\.env, os\.homedir\(\)\) \} \}\);\n\s*const s = file \? S\.summarize\(file\) : null;\n\s*return s && typeof s\.cwd === 'string' \? s\.cwd : '';/);
});
