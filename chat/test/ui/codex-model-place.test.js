// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the context ring, the model button and IDE context stand in the message box's toolbar: on a Codex page at the
 * right end before the send button, in that order, where Codex's composer has them; on the other agents' pages in the
 * left group (src/ui/chat-panel.js).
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

test("on a Codex page the context ring, the model button and IDE context stand at the toolbar's right end, before the send button, as on Codex's composer", () => {
  const t = toolbar('codex');
  assert.deepEqual(t.counts, [1, 1, 1], 'each once');
  assert.ok(t.ring > t.spacer && t.ring > t.channel, 'right of the gap');
  assert.ok(t.ring < t.model && t.model < t.ide && t.ide < t.send, 'in that order, then the send button');
  assert.match(t.tools.slice(t.ring), /^<button id="ring"[^>]*>[\s\S]*?<\/button><span class="pill model-pill">[\s\S]*?<\/select><\/span><button id="ideCtx"[\s\S]*?<\/button><span class="send-group">/,
    'side by side');
});

test("on Claude Code's and OpenCode's pages they stay in the left group", () => {
  for (const engine of ['claude', 'opencode']) {
    const t = toolbar(engine);
    assert.deepEqual(t.counts, [1, 1, 1], engine);
    assert.ok(t.ring < t.model && t.model < t.ide && t.ide < t.spacer, engine);
  }
});
