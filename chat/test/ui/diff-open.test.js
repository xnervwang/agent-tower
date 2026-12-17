// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for how a permission request's diff opens: View diff opens it with the focus, so that VS Code shows its title
 * bar's Allow Once, Allow in This Project and Deny (it shows editor actions only in the editor group in front); a
 * Claude Code request to edit a file opens its diff by itself, in front and with the focus left in the conversation, as
 * Claude Code's panel does, while the conversation's tab is shown.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel, OPEN_DIFFS_KEY } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const settle = () => new Promise((r) => setTimeout(r, 30));
const REQUEST = { kind: 'edit', tool: 'Edit', title: 'Allow Edit?', path: '/w/notes.txt', diff: { path: '/w/notes.txt', before: 'one\ntwo\n', after: 'one\nTWO\n' } };

function setup(engine, visible = true) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  panel.visible = visible;
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  panel.fromPage({ type: 'ready' });
  return { vscode, panel, conversation, chat, diffs: () => vscode.rec.commands.filter((c) => c[0] === 'vscode.diff') };
}

test('View diff opens the diff with the focus, and its right side goes into the key that shows the title bar answers', async () => {
  const { vscode, panel, conversation, chat, diffs } = setup('opencode');
  try {
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'permission', requestId: 'r1', request: REQUEST });
    await settle();
    assert.equal(diffs().length, 0, 'an OpenCode request does not open one by itself');
    /* VS Code shows the diff in the second group. */
    vscode.window.tabGroups = { all: [{ viewColumn: 1, isActive: true, tabs: [] }, { viewColumn: 2, isActive: false, tabs: [] }] };
    const shown = (uri) => { vscode.window.tabGroups.all[1].tabs = [{ input: { modified: uri } }]; };
    const run = vscode.commands.executeCommand;
    vscode.commands.executeCommand = async (...args) => { if (args[0] === 'vscode.diff') shown(args[2]); return run(...args); };
    panel.fromPage({ type: 'viewDiff', requestId: 'r1' });
    await settle();
    const [, , right, title, opts] = diffs().pop();
    assert.equal(title, 'notes.txt (proposed change)');
    assert.equal(opts.preserveFocus, false);
    assert.deepEqual(vscode.rec.commands.slice(-1)[0], ['workbench.action.focusSecondEditorGroup'], 'and its group is made the active one, where VS Code draws editor actions');
    assert.deepEqual(vscode.rec.commands.filter((c) => c[0] === 'setContext' && c[1] === OPEN_DIFFS_KEY).pop()[2], [right.path]);
  } finally { chat.dispose(); }
});

test('a Claude Code request to edit a file opens its diff by itself, in front, the focus left in the conversation', async () => {
  const { vscode, conversation, chat, diffs } = setup('claude');
  try {
    vscode.window.tabGroups = { all: [{ viewColumn: 1, isActive: true, tabs: [] }, { viewColumn: 2, isActive: false, tabs: [] }] };
    const run = vscode.commands.executeCommand;
    vscode.commands.executeCommand = async (...args) => { if (args[0] === 'vscode.diff') vscode.window.tabGroups.all[1].tabs = [{ input: { modified: args[2] } }]; return run(...args); };
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'permission', requestId: 'r1', request: REQUEST });
    await settle();
    assert.equal(diffs().length, 1);
    assert.equal(diffs()[0][4].preserveFocus, true, 'the diff leaves the focus in the conversation, as Claude Code\'s panel opens it');
    assert.equal(vscode.rec.commands.filter((c) => /^workbench\.action\.focus\w+EditorGroup$/.test(c[0])).length, 0, 'and no group takes it: with no column of its own, the diff opens in the active group');
    conversation.emit({ type: 'permission', requestId: 'r2', request: { kind: 'command', tool: 'Bash', title: 'Allow Bash?', command: 'ls' } });
    await settle();
    assert.equal(diffs().length, 1, 'a request with no diff opens none');
  } finally { chat.dispose(); }
  const hidden = setup('claude', false);
  try {
    hidden.conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    hidden.conversation.emit({ type: 'permission', requestId: 'r1', request: REQUEST });
    await settle();
    assert.equal(hidden.diffs().length, 0, 'nor one in a tab that is not shown');
  } finally { hidden.chat.dispose(); }
});
