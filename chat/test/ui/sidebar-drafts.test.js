// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A draft in the sidebar's conversation belongs to that conversation: the sidebar's pages share one saved state, so the
 * page saves its draft with the conversation it is for and takes back only its own (media/chat.js, the page's body
 * naming its conversation, src/ui/chat-panel.js), and the window keeps the draft of the conversation the sidebar leaves
 * for when it shows it again, for every agent (src/host/kept-drafts.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { keepClosedDraft } = require('../../src/host/kept-drafts');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

test('the page saves its draft with its conversation and takes back only a draft saved for it', () => {
  const save = PAGE.slice(PAGE.indexOf('function saveDraft()'), PAGE.indexOf('function saveDraftSoon()'));
  assert.match(save, /api\.setState\(\{ \.\.\.\(api\.getState\(\) \|\| \{\}\), draft: input\.value, heldLine, draftOf: document\.body\.dataset\.conversation \|\| '',\n\s*pastes: /);
  assert.match(PAGE, /const saved = api\.getState\(\);\n(?:\s*\/\*[\s\S]*?\*\/\n)?\s*if \(saved && typeof saved\.draft === 'string' && \(!saved\.draftOf \|\| saved\.draftOf === \(document\.body\.dataset\.conversation \|\| ''\)\)\) \{/,
    'a state saved before drafts named their conversation is still taken');
});

test('the page names its conversation', () => {
  const conversation = Object.assign(createFakeConversation({ turns: [] }), { id: 'ses_"one"' });
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  try {
    assert.ok(panel.webview.html.includes('data-conversation="ses_&quot;one&quot;"'), 'the body carries the id the page saves its draft with, escaped');
  } finally { chat.dispose(); }
});

test('the sidebar keeps the draft of the conversation it leaves for every agent; a tab keeps only a Codex one', () => {
  const page = (id, keptDraft, inSidebar) => ({ conversation: { id }, keptDraft, disposed: false, panel: { inSidebar } });
  const drafts = new Map();
  assert.equal(keepClosedDraft({ chat: page('oc1', 'for OpenCode', true), chats: new Set(), drafts, engine: 'opencode' }), true);
  assert.equal(keepClosedDraft({ chat: page('cc1', 'for Claude Code', true), chats: new Set(), drafts, engine: 'claude' }), true);
  assert.equal(keepClosedDraft({ chat: page('cx1', 'for Codex', true), chats: new Set(), drafts, engine: 'codex' }), true);
  assert.deepEqual([...drafts], [['oc1', 'for OpenCode'], ['cc1', 'for Claude Code'], ['cx1', 'for Codex']]);
  assert.equal(keepClosedDraft({ chat: page('oc2', 'in a tab', false), chats: new Set(), drafts, engine: 'opencode' }), false, 'a tab of another agent keeps none, as before');
  assert.equal(keepClosedDraft({ chat: page('oc1', '', true), chats: new Set(), drafts, engine: 'opencode' }), false);
  assert.equal(drafts.has('oc1'), false, 'an empty box in the sidebar takes back what it left');
});
