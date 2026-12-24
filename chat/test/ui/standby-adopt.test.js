// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat panel of a conversation started for the first message of the sidebar's Codex conversation that waited
 * (src/host/chat-sidebar.js inPlaceOf), on a panel whose webview has that one's page (adoptsPage): as a Claude Code
 * conversation's page stays where it is with its first message, the page is not built again; it is told the
 * conversation it shows now ('adopt'), the message shows as it sends, and the page's 'ready' gets the whole view. The
 * page names that conversation and says its parts are there again, as on loading. A panel without adoptsPage builds its
 * page as before.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const drained = () => new Promise((r) => setImmediate(r));

/* A Codex conversation in /w/app with no message yet. */
function codexConversation(id) {
  return { id, engine: 'codex', cwd: '/w/app', on: () => () => {}, send: async () => ({}), abort() {}, setModel: async () => {} };
}
function setup({ adopt = null } = {}) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  if (adopt) panel.adoptsPage = adopt;
  const sets = [];
  let html = '';
  Object.defineProperty(panel.webview, 'html', { get: () => html, set: (v) => { sets.push(v); html = v; }, configurable: true });
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: codexConversation('01a20000-0000-7000-8000-00000000bb02'), listModels: async () => [], respond: () => {} });
  return { panel, chat, sets };
}

test('a panel that takes over the page of the conversation that waited builds no page: it tells the page which conversation it shows, which then gets the whole view with the message sending', async () => {
  const { panel, chat, sets } = setup({ adopt: { text: 'fix the parser' } });
  try {
    await drained();
    assert.deepStrictEqual([sets.length, panel.webview.options, panel.adoptsPage], [0, null, null], 'neither the page nor its options are set again, and the hint is taken');
    const told = panel.posted.filter((m) => m && m.type === 'adopt');
    assert.deepStrictEqual(told.map((m) => [m.conversation, m.cwd]), [['01a20000-0000-7000-8000-00000000bb02', '/w/app']], 'the page is told the conversation it shows now');
    panel.fromPage({ type: 'ready' });
    await drained();
    const reset = panel.posted.filter((m) => m && m.type === 'reset').pop();
    assert.ok(reset, 'the page\'s ready gets the whole view');
    assert.deepStrictEqual((reset.items || []).filter((i) => i.kind === 'user').map((i) => [i.text, i.sending === true]), [['fix the parser', true]],
      'with the first message shown as it sends');
  } finally { chat.dispose(); }
});

test('a panel without the hint builds its page as before', async () => {
  const { panel, chat, sets } = setup();
  try {
    assert.equal(sets.length, 1);
    assert.match(sets[0], /<body data-agent="Codex"/);
    assert.ok(panel.webview.options && panel.webview.options.enableScripts, 'its options are set');
    assert.deepStrictEqual(panel.posted.filter((m) => m && m.type === 'adopt'), []);
  } finally { chat.dispose(); }
});

test('the page told it shows another conversation names it and says its parts are there again, as on loading', () => {
  const at = PAGE.indexOf("} else if (m.type === 'adopt') {");
  assert.ok(at > 0, 'the page hears adopt');
  const body = PAGE.slice(at, PAGE.indexOf('} else if (', at + 10));
  assert.match(body, /document\.body\.dataset\.conversation = m\.conversation;/, 'its conversation, under which it keeps its state from now on');
  for (const type of ['cxTimelineReady', 'codexReady', 'codexCmdsReady', 'claudeReady', 'historyReady']) assert.ok(body.includes(`'${type}'`), type);
  assert.match(body, /api\.postMessage\(\{ type: 'ready', tz: zone, bookmarks: \[\.\.\.marked\], rows, tellsTaken: true \}\);/, 'and asks for the whole view, saying which rows it shows (standby-adopt-rows.test.js)');
  assert.match(body, /marked = new Set\(\);/, 'with none of the earlier one\'s bookmarks');
});
