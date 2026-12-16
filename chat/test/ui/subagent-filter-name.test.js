// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The subagent filter's pill is named and hovered in the words of the Claude Code panel's own filter, whatever it
 * shows; its menu is named the same way.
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
const NAME = 'Whose messages to show: the main conversation, or one of the subagents it ran';

test("the pill's hover and name are the Claude Code panel's words in every choice", () => {
  assert.ok(PAGE.includes(`const SUB_FILTER_NAME = '${NAME}';`));
  assert.match(PAGE, /subBtn\.title = SUB_FILTER_NAME;\n\s*subBtn\.setAttribute\('aria-label', SUB_FILTER_NAME\);/);
  assert.doesNotMatch(PAGE, /Whose rows to show/);
});

test('its menu is named as the pill is', () => {
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }),
    listModels: async () => [], respond: () => {} });
  try {
    assert.match(panel.webview.html, /<div id="subMenu" role="menu" aria-label="Whose messages to show" tabindex="-1" hidden><\/div>/);
  } finally { chat.dispose(); }
});
