// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the model button stands in the message box's toolbar: on a Codex page at the right end before the send button,
 * where Codex's composer has it; on the other agents' pages after the context ring in the left group
 * (src/ui/chat-panel.js).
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
    return { tools, ring: at('<button id="ring"'), model: at('<span class="pill model-pill">'), spacer: at('<span class="spacer">'), channel: at('channel-pick'), send: at('<span class="send-group">'),
      count: tools.split('id="model"').length - 1 };
  } finally { chat.dispose(); }
}

test("on a Codex page the model button stands at the toolbar's right end, before the send button, as on Codex's composer", () => {
  const t = toolbar('codex');
  assert.equal(t.count, 1, 'once');
  assert.ok(t.model > t.spacer && t.model > t.channel, 'right of the gap');
  assert.ok(t.tools.slice(t.model).match(/^<span class="pill model-pill">[\s\S]*?<\/select><\/span><span class="send-group">/), 'right before the send button');
});

test("on Claude Code's and OpenCode's pages it stays after the context ring, in the left group", () => {
  for (const engine of ['claude', 'opencode']) {
    const t = toolbar(engine);
    assert.equal(t.count, 1, engine);
    assert.ok(t.model > t.ring && t.model < t.spacer, engine);
  }
});
