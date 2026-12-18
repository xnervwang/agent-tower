// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The send button of a Claude Code or OpenCode page is named and hovered "Send message", as the Claude Code panel's
 * new look names it, whichever key sends; a Codex page keeps Codex's own name for it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CODEX_CMDS = fs.readFileSync(path.join(ROOT, 'media', 'codex-cmds.js'), 'utf8');

const sendOf = (engine) => {
  const panel = createFakePanel();
  const conversation = Object.assign(createFakeConversation({ turns: [] }), { engine });
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  try { return panel.webview.html.match(/<button id="send"[^>]*>/)[0]; } finally { chat.dispose(); }
};

test('a Claude Code or OpenCode page is built with "Send message" on its send button', () => {
  for (const engine of ['claude', 'opencode']) {
    const send = sendOf(engine);
    assert.match(send, / title="Send message"/, engine);
    assert.match(send, / aria-label="Send message"/, engine);
  }
});

test("a Codex page is built with the same button, and names it as Codex's own page does once it paints", () => {
  assert.equal(sendOf('codex'), sendOf('claude'));
  assert.match(CODEX_CMDS, /setAttr\(btn, 'aria-label', sendWord\(\{ busy, followUp, resume \}\)\);[\s\S]{0,160}btn\.title = reading \? READING_WORDS : '';/,
    'Send, Queue or Steer, with no hover but Codex\'s "Loading…" while a new conversation\'s first message is held back');
});

test('the page keeps "Send message" whichever key sends, and lets the Codex page name its own', () => {
  assert.match(PAGE, /if \(AGENT !== 'Codex'\) \{\n\s*sendBtn\.title = 'Send message';\n\s*sendBtn\.setAttribute\('aria-label', 'Send message'\);\n\s*\}/);
  assert.doesNotMatch(PAGE, /sendBtn\.title = `Send \(/, 'no key in its hover');
});
