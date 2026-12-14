// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the slash menu before the agent's program lists its commands: the page offers those its agent listed last
 * (Claude Code lists them only once it runs), as Claude Code's panel offers them from the start, and the menu lists
 * every command that matches rather than the first thirty.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const C = require('../../media/composer.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const settle = () => new Promise((r) => setTimeout(r, 30));

function store(start = {}) {
  const kept = { ...start };
  return { kept, get: (engine) => kept[engine] || [], set: (engine, list) => { kept[engine] = list; } };
}

test('a conversation whose program has not listed its commands gets those its agent listed last', async () => {
  const s = store({ claude: [{ name: 'compact', description: 'Compact the conversation', extra: 1 }, { nope: true }] });
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'claude';
  conversation.commands = () => [];
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {}, commandsStore: s });
  try {
    panel.fromPage({ type: 'ready' });
    await settle();
    assert.deepEqual(panel.posted.filter((m) => m.type === 'commands').pop().commands, [{ name: 'compact', description: 'Compact the conversation' }]);
    conversation.emit({ type: 'commands', commands: [{ name: 'compact', description: 'Compact' }, { name: 'hooks', description: 'Hooks' }] });
    await settle();
    assert.deepEqual(panel.posted.filter((m) => m.type === 'commands').pop().commands.map((c) => c.name), ['compact', 'hooks'], "its program's own, once it lists them");
    assert.deepEqual(s.kept.claude.map((c) => c.name), ['compact', 'hooks'], 'kept for the next conversation');
  } finally { chat.dispose(); }
});

test('a program that lists its commands from the start keeps its own, and an agent without any kept shows none', () => {
  const s = store({ codex: [{ name: 'old', description: '' }] });
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'codex';
  conversation.commands = () => [{ name: 'review', description: 'Review' }];
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel: createFakePanel(), extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {}, commandsStore: s });
  try { assert.deepEqual(chat.commands.map((c) => c.name), ['review']); } finally { chat.dispose(); }
  const bare = createFakeConversation({ turns: [] });
  bare.engine = 'opencode';
  bare.commands = () => [];
  const other = new ChatPanel({ vscode: createFakeVscode(), panel: createFakePanel(), extensionUri: Uri.file(ROOT), conversation: bare, listModels: async () => [], respond() {}, commandsStore: s });
  try { assert.deepEqual(other.commands, []); } finally { other.dispose(); }
});

test('the slash menu lists every command that matches, up to COMMANDS_SHOWN', () => {
  const many = Array.from({ length: 80 }, (_, i) => ({ name: `cmd${i}`, description: '' }));
  assert.equal(C.filterCommands(many, '').length, 80);
  assert.equal(C.COMMANDS_SHOWN, 300);
});
