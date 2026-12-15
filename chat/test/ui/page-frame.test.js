// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The frame of a Claude Code or OpenCode page, as Claude Code's panel draws its own: the background of where the page
 * is, the header over the conversation and the title of its tab.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const MODEL = { id: 'us.xai.grok-4.7', name: 'Grok 4.7', vendor: 'xAI', contextWindow: 200000 };

function setup({ engine = 'claude', inSidebar = false } = {}) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  if (inSidebar) panel.inSidebar = true;
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [MODEL], model: MODEL,
    respond: () => {} });
  return { panel, chat };
}

test('a Claude Code or OpenCode page takes the background of where it is: the editor\'s in a tab, the side bar\'s in the sidebar', () => {
  for (const [inSidebar, place] of [[false, 'tab'], [true, 'sidebar']]) {
    for (const engine of ['claude', 'opencode', 'codex']) {
      const { panel, chat } = setup({ engine, inSidebar });
      assert.match(panel.webview.html, new RegExp(`<html lang="en" data-place="${place}"[ >]`), `${engine} in the ${place}`);
      chat.dispose();
    }
  }
  assert.match(CSS, /:root \{\n {2}--page-bg: var\(--vscode-sideBar-background, var\(--vscode-editor-background\)\);/, 'the side bar\'s by default');
  assert.match(CSS, /\n:root\[data-place="tab"\]:has\(> body:not\(\[data-agent="Codex"\]\)\) \{\n {2}--page-bg: var\(--vscode-editor-background, var\(--vscode-sideBar-background\)\);\n\}/,
    'the editor\'s in a tab, set on the root so that the colours worked out from it follow');
  assert.match(CSS, /\n {2}--at-bg: var\(--page-bg\);/, 'such as the surface of menus and dialogs');
});
