// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The subagent filter's pill is named and hovered in the same words whatever it shows, after the whole title of a
 * subagent it shows, which the pill may cut; its menu is named the same way.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const NAME = 'Whose messages to show: the main conversation, or one of the subagents it ran';

test("the pill's hover and name are the same words in every choice, after a shown subagent's title", () => {
  assert.ok(PAGE.includes(`const SUB_FILTER_NAME = '${NAME}';`));
  assert.match(PAGE, /const tip = one \? `\$\{label\}\\n\$\{SUB_FILTER_NAME\}` : SUB_FILTER_NAME;\n\s*subBtn\.title = tip;\n\s*subBtn\.setAttribute\('aria-label', tip\);/,
    "the filter's words, after the chosen subagent's title, which the pill may cut");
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
