// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the Copy menu under a reply, as Codex's own page has Copy as Markdown and Copy working directory: the
 * reply as Markdown or as plain text, the whole conversation as Markdown (media/chat.js conversationMarkdown), and the
 * conversation's folder, which the extension copies (copyCwd).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));

test('the conversation as Markdown: your messages and the replies under who wrote them, without narration and calls', () => {
  const items = [
    { kind: 'user', text: 'Add a budget check.' },
    { kind: 'text', phase: 'commentary', text: 'Looking at report.py first.' },
    { kind: 'tool', name: 'shell', summary: 'cat report.py' },
    { kind: 'reasoning', text: 'thinking' },
    { kind: 'text', text: 'Added `budget.py`.' },
    { kind: 'text', text: 'It returns the categories over their limit.' },
    { kind: 'user', text: 'Thanks', sender: { title: 'other' } },
    { kind: 'user', text: '  ' },
    { kind: 'user', text: 'Run the tests.' },
    null,
  ];
  assert.equal(P.conversationMarkdown(items, 'Codex'),
    '## You\n\nAdd a budget check.\n\n## Codex\n\nAdded `budget.py`.\n\nIt returns the categories over their limit.\n\n## You\n\nRun the tests.');
  assert.equal(P.conversationMarkdown([], 'Codex'), '');
});

test('the menu offers the reply as Markdown or plain text, the conversation, and the folder only when there is one', () => {
  assert.deepEqual(P.copyMenuRows(true).map((r) => r.id), ['reply-md', 'reply-text', 'conv-md', 'cwd']);
  assert.deepEqual(P.copyMenuRows(false).map((r) => r.label), ['Copy as Markdown', 'Copy as plain text', 'Copy conversation as Markdown']);
  assert.match(PAGE, /host\.moreBtn = actButton\('reply-more', 'ellipsis', 'More actions'\);/);
  assert.match(PAGE, /host\.acts\.append\(host\.copyBtn, host\.moreBtn, host\.markBtn\);/);
  assert.match(PAGE, /if \(act\.classList\.contains\('reply-more'\)\) \{\n\s*if \(copyMenu && !copyMenu\.hidden && copyMenu\.btn === act\) closeCopyMenu\(\);\n\s*else openCopyMenu\(entry, act\);/);
  assert.match(PAGE, /copyMenu\.replaceChildren\(\.\.\.P\.copyMenuRows\(caps\.cwd === true, hooked\)/);
  assert.match(PAGE, /if \(what === 'cwd'\) \{ api\.postMessage\(\{ type: 'copyCwd' \}\); return; \}/);
  assert.match(PAGE, /what === 'reply-text' \? \(\(host\.body && host\.body\.innerText\) \|\| item\.text \|\| ''\)\.trim\(\)/);
  assert.match(PAGE, /: what === 'conv-md' \? P\.conversationMarkdown\(ordered\.map\(\(e\) => e\.item\), AGENT\) : item\.text \|\| '';/);
  assert.match(PAGE, /if \(e\.key === 'Escape'\) \{ e\.preventDefault\(\); e\.stopImmediatePropagation\(\); closeCopyMenu\(\); return; \}/, 'its Esc does not stop the turn');
  assert.match(CSS, /\.copy-menu \{[^}]*position: fixed;[^}]*border-radius: 6px;/);
});

test('the extension says whether it knows the folder, and copies it for Copy working directory', async () => {
  const vscode = createFakeVscode();
  const copied = [];
  vscode.env.clipboard = { writeText: async (t) => { copied.push(t); } };
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.cwd = '/w/app';
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  try {
    panel.fromPage({ type: 'ready' });
    await settle();
    assert.equal(panel.posted.filter((m) => m.type === 'caps').pop().cwd, true);
    panel.fromPage({ type: 'copyCwd' });
    await settle();
    assert.deepEqual(copied, ['/w/app']);
  } finally { chat.dispose(); }
});
