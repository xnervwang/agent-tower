// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversations a reply may link to name the page's own conversation as `self` under the source that lists it
 * (src/ui/chat-panel.js postConversations): a Codex conversation under Codex's source, a Claude Code one under Claude
 * Code's, an OpenCode one under this window's own, so that the page (media/kit.js) does not link a mention of the
 * conversation to itself.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const ownId = require('../../src/host/source-id');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));

test('each agent\'s conversation is its own source\'s self in the conversations a reply may link to', async () => {
  const selfOf = async (engine) => {
    const vscode = createFakeVscode();
    const panel = createFakePanel();
    const conversation = { id: 'conv-1', engine, on: () => () => {}, send() {}, abort() {}, setModel: async () => {}, dispose() {},
      attachments: () => ({ images: false, files: false, selection: false }) };
    const links = { current: () => ({ rev: 1, list: [] }), onDidChange: () => ({ dispose() {} }), open() {} };
    const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {}, links });
    try {
      panel.fromPage({ type: 'ready' });
      for (let i = 0; i < 100 && !panel.posted.some((m) => m.type === 'conversations'); i++) await settle(30);
      const m = panel.posted.find((x) => x.type === 'conversations');
      return m && m.self;
    } finally { chat.dispose(); }
  };
  assert.deepEqual(await selfOf('codex'), { sourceId: 'codex', sessionId: 'conv-1' });
  assert.deepEqual(await selfOf('claude'), { sourceId: 'claude-code', sessionId: 'conv-1' });
  assert.deepEqual(await selfOf('opencode'), { sourceId: ownId.current(), sessionId: 'conv-1' });
});

test('the page has the conversations a reply may link to before the view, once, so that it draws the replies with their links the first time', async () => {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = { id: 'conv-1', engine: 'claude', on: () => () => {}, send() {}, abort() {}, setModel: async () => {}, dispose() {},
    attachments: () => ({ images: false, files: false, selection: false }) };
  const links = { current: () => ({ rev: 3, list: [{ sourceId: 'codex', sessionId: 'other', title: 'Port the parser' }] }), onDidChange: () => ({ dispose() {} }), open() {} };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {}, links });
  try {
    panel.fromPage({ type: 'ready' });
    for (let i = 0; i < 100 && !panel.posted.some((m) => m.type === 'reset'); i++) await settle(30);
    await settle(60);
    const types = panel.posted.map((m) => m.type);
    const lists = types.reduce((n, t) => n + (t === 'conversations' ? 1 : 0), 0);
    assert.ok(types.indexOf('conversations') >= 0 && types.indexOf('conversations') < types.indexOf('reset'), `the list comes before the view: ${types.join(', ')}`);
    assert.equal(lists, 1, 'and is not sent again after it while nothing in it changed');
  } finally { chat.dispose(); }
});
