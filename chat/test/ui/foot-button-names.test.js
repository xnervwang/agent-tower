// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The two buttons under the message box that show a sign alone, the chime's ♪ and the information box's ℹ, have a name
 * a screen reader reads, as Focus view beside them has: the sign itself is no name. Their hover text stays as it was.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();

test('the chime and information buttons have names, on every page', () => {
  for (const engine of ['claude', 'codex', 'opencode', 'antigravity']) {
    const vscode = createFakeVscode();
    const panel = createFakePanel();
    const conversation = createFakeConversation({ turns: [] });
    conversation.engine = engine;
    const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
    assert.match(panel.webview.html, /<button id="infoBtn" class="tool-btn" type="button" title="About this conversation: [^"]*" aria-label="About this conversation" hidden>/, engine);
    assert.match(panel.webview.html, /<button id="sound" class="tool-btn" type="button" aria-label="Turn-end chime" hidden><\/button>/, engine);
    chat.dispose();
  }
  assert.match(PAGE, /soundBtn\.title = C\.chimeTitle\(sound\.on, AGENT\);\n\s*soundBtn\.setAttribute\('aria-pressed', sound\.on \? 'true' : 'false'\);/,
    'whether the chime is on is its pressed state, under the same name');
});
