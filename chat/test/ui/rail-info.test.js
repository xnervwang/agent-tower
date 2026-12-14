// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for two sizes and a row as Codex Plus has them: the list of your messages beside the rail is 280 pixels wide
 * with 44 characters a row, and the information box starts with the conversation's title.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));

test('the list of your messages is 280 pixels wide, a row of at most 44 characters', () => {
  assert.match(CSS, /#outline \{[^}]*width: min\(280px, calc\(100% - 60px\)\);/);
  const rows = C.outlineRows([{ id: 'i1', kind: 'user', text: 'y'.repeat(60), at: 1 }, { id: 'i2', kind: 'user', text: 'short', at: 2 }], []);
  assert.deepEqual(rows.map((r) => r.label), [`${'y'.repeat(43)}…`, 'short']);
});

test('the information box starts with the conversation\'s title, unless its rows name one', async () => {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.title = 'Import bank statements';
  let rows = [{ label: 'Session', value: 'thr_1' }];
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, info: async () => rows });
  try {
    panel.fromPage({ type: 'ready' });
    await settle();
    panel.fromPage({ type: 'info' });
    await settle();
    assert.deepEqual(panel.posted.filter((m) => m.type === 'info').pop().rows, [{ label: 'Title', value: 'Import bank statements' }, { label: 'Session', value: 'thr_1' }]);
    rows = [{ label: 'Title', value: 'Named' }];
    panel.fromPage({ type: 'info' });
    await settle();
    assert.deepEqual(panel.posted.filter((m) => m.type === 'info').pop().rows, [{ label: 'Title', value: 'Named' }]);
  } finally { chat.dispose(); }
});
