// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The text left unsent in a Codex conversation's message box when its tab closes, back in the box when the
 * conversation opens again (src/host/kept-drafts.js): the page tells the panel its draft each time it saves it, the
 * panel keeps the latest, and the window puts it with the drafts the next page opens with. And Open Conversation run
 * with an argument that names no conversation, which answers at once instead of waiting on a pick.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const C = require('../../media/composer');
const { keepClosedDraft } = require('../../src/host/kept-drafts');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');

test('the page tells the panel its draft each time it saves it, and the panel keeps the latest', () => {
  const save = PAGE.slice(PAGE.indexOf('function saveDraft()'), PAGE.indexOf('function saveDraftSoon()'));
  assert.match(save, /api\.postMessage\(\{ type: 'draftKept', text: input\.value \}\)/, 'saveDraft() reports the text, which is empty once a message has gone');
  const conversation = createFakeConversation({ turns: [] });
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  try {
    assert.equal(chat.keptDraft, '');
    panel.fromPage({ type: 'draftKept', text: 'half a thought' });
    assert.equal(chat.keptDraft, 'half a thought');
    panel.fromPage({ type: 'draftKept', text: 7 });
    assert.equal(chat.keptDraft, '', 'anything but text keeps nothing');
  } finally { chat.dispose(); }
});

test("the last page of a Codex conversation to close leaves its draft for the next one; other agents' pages leave none", () => {
  const page = (id, keptDraft, disposed = false) => ({ conversation: { id }, keptDraft, disposed });
  const drafts = new Map();
  const a = page('cx1', 'unsent words');
  const twin = page('cx1', 'unsent words');
  assert.equal(keepClosedDraft({ chat: a, chats: new Set([a, twin]), drafts, engine: 'codex' }), false);
  assert.equal(drafts.has('cx1'), false, 'while another page of it stays open, that page keeps the box');
  assert.equal(keepClosedDraft({ chat: a, chats: new Set([a, page('cx1', '', true)]), drafts, engine: 'codex' }), true);
  assert.equal(drafts.get('cx1'), 'unsent words', 'the last page leaves its draft for the next page of the conversation');
  assert.equal(keepClosedDraft({ chat: page('cx1', '  '), chats: new Set(), drafts, engine: 'codex' }), false);
  assert.equal(drafts.has('cx1'), false, 'an empty box leaves nothing, and takes back what an earlier page left');
  assert.equal(keepClosedDraft({ chat: page('cc1', 'claude words'), chats: new Set(), drafts, engine: 'claude' }), false);
  assert.equal(keepClosedDraft({ chat: page('oc1', 'opencode words'), chats: new Set(), drafts, engine: 'opencode' }), false);
  assert.equal(drafts.size, 0, "a Claude Code or OpenCode page leaves none, as before");
});

test('the window keeps the draft of a closing Codex page, and the next page of it opens with it', () => {
  const dispose = INDEX.slice(INDEX.indexOf('panel.onDidDispose(() => { off();'), INDEX.indexOf('panel.onDidDispose(() => { off();') + 400);
  assert.match(INDEX, /const keepDraft = \(text\) => keepClosedDraft\(\{ chat, chats, drafts, engine: conv\.engine, text \}\);/);
  assert.match(dispose, /keptDraft\.close\(keepDraft\(\), keepDraft\)/, 'its page closing hands the draft over before the page leaves the window\'s list');
  assert.ok(dispose.indexOf('keepDraft(') < dispose.indexOf('chats.delete(chat)'));
  assert.match(INDEX, /const draft = drafts\.get\(entry\.id\);\n\s+const pastes = restoredPastes\.get\(entry\.id\);\n\s+if \(draft \|\| pastes\) \{ drafts\.delete\(entry\.id\); restoredPastes\.delete\(entry\.id\); chat\.compose\(\{ draft: draft \|\| '', /,
    'a page that opens takes the draft left for it, with the Pasted text cards a restored tab held');
  assert.equal(C.appendDraft('unsent words', 'unsent words'), 'unsent words', 'a box VS Code restored with the same text gets it once');
  assert.equal(C.appendDraft('', 'unsent words'), 'unsent words');
  assert.equal(C.appendDraft('typed', 'unsent words'), 'typed\n\nunsent words');
});

test('Open Conversation answers at once when its argument names no conversation, and picks one when run with none', () => {
  const at = INDEX.indexOf('registerCommand(`${brand.prefix}.openConversation`');
  const body = INDEX.slice(at, at + 600);
  assert.match(body, /if \(arg !== undefined && !id\) return false;/, 'null, an empty id or an object without one answers false');
  assert.ok(body.indexOf('return false;') < body.indexOf('pickConversation()'), 'before the pick that waits for the user');
});
