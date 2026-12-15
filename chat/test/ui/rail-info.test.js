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
  assert.deepEqual(rows.map((r) => r.label), [`${'y'.repeat(44)}…`, 'short'], '44 characters and then the ellipsis');
});

test('a Codex conversation lists a completed compaction as a rule to the next of your messages, and no bookmarks', () => {
  const items = [{ id: 'u1', kind: 'user', text: 'first', at: 1 }, { id: 'c1', kind: 'compaction', status: 'completed', at: 5 },
    { id: 'c2', kind: 'compaction', status: 'running', at: 6 }, { id: 't1', kind: 'text', text: 'Why it failed', at: 7 },
    { id: 'u2', kind: 'user', text: 'second', at: 8 }, { id: 'c3', kind: 'compaction', status: 'completed', at: 9 }];
  const rows = C.outlineRows(items, new Set(['t1']), { rules: true, clock: (ms) => `14:0${ms}` });
  assert.deepEqual(rows.map((r) => [r.kind, r.label, r.target]), [['user', 'first', undefined],
    ['rule', 'Context compacted 14:05', 'u2'], ['user', 'second', undefined], ['rule', 'Context compacted 14:09', '']]);
  assert.deepEqual(C.outlineRows(items, new Set(['t1'])).map((r) => [r.kind, r.label]), [['user', 'first'], ['compaction', 'Compacted'],
    ['compaction', 'Compacting…'], ['bookmark', 'Why it failed'], ['user', 'second'], ['compaction', 'Compacted']], 'other agents as before');
  const JS = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
  assert.match(JS, /AGENT === 'Codex' \? \{ rules: true, clock: \(ms\) => \(KIT \? KIT\.stamp\(ms, false\)/);
  assert.match(JS, /if \(row\.classList\.contains\('outline-rule'\)\) \{\n\s*if \(row\.dataset\.target\) jumpTo\(nodes\.get\(row\.dataset\.target\)\);\n\s*else \{ scrollEnd\(\);/);
  assert.match(JS, /if \(AGENT !== 'Codex'\) \{\n\s*host\.markBtn = actButton\('reply-mark'/, 'a Codex reply has no Bookmark');
  assert.match(CSS, /\.outline-rule \.outline-line \{[^}]*height: 1px;/);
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
