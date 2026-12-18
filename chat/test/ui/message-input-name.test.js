// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The message box's name for a screen reader: Message input, as the Claude Code panel names its own, on a Claude Code
 * and an OpenCode page; a Codex page keeps its box as Codex's own has it, named by nothing but its placeholder.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');

function boxOf(engine) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  try {
    const box = panel.webview.html.match(/<textarea id="input"[^>]*>/);
    assert.ok(box, `the ${engine} page has its message box`);
    return box[0];
  } finally { chat.dispose(); }
}

test('a Claude Code and an OpenCode page name the message box Message input', () => {
  for (const engine of ['claude', 'opencode']) {
    const box = boxOf(engine);
    assert.match(box, / aria-label="Message input"/, `${engine}: named as the Claude Code panel names its box`);
    /* The words the page writes in the empty, idle box once it runs (media/chat.js placeholder), so that they do not
       change as it starts. */
    assert.match(box, engine === 'claude' ? / placeholder="Ask Claude"/ : / placeholder="Ask OpenCode"/, `${engine}: the placeholder is the idle box's`);
  }
});

test('a Codex page leaves its box unnamed but for the placeholder', () => {
  const box = boxOf('codex');
  assert.doesNotMatch(box, /aria-label=/);
  assert.match(box, / placeholder="Ask Codex anything\. @ to use plugins or mention files"/);
});
