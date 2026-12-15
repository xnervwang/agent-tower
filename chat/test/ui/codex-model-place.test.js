// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the context ring, the model button and IDE context stand in the message box's toolbar: in the left group on
 * every agent's page, as the Claude Code panel has its ring and model there, IDE context where the other pages have
 * the editor's selection (src/ui/chat-panel.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');

/* The toolbar of the page a conversation of `engine` gets, as written: where its parts start. */
function toolbar(engine) {
  const panel = createFakePanel();
  const conversation = Object.assign(createFakeConversation({ turns: [] }), { engine });
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  try {
    const tools = /<div id="tools">([\s\S]*?)\n {6}<\/div>\n {4}<\/form>/.exec(panel.webview.html)[1];
    const at = (part) => tools.indexOf(part);
    const count = (part) => tools.split(part).length - 1;
    return { tools, ring: at('<button id="ring"'), model: at('<span class="pill model-pill">'), ide: at('<button id="ideCtx"'), spacer: at('<span class="spacer">'),
      channel: at('channel-pick'), send: at('<span class="send-group">'), counts: [count('id="ring"'), count('id="model"'), count('id="ideCtx"')] };
  } finally { chat.dispose(); }
}

test("on every agent's page they stand in the left group, before the gap", () => {
  for (const engine of ['claude', 'opencode', 'codex']) {
    const t = toolbar(engine);
    assert.deepEqual(t.counts, [1, 1, 1], engine);
    assert.ok(t.ring < t.model && t.model < t.ide && t.ide < t.spacer, engine);
  }
});
