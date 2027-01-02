// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The bar at the top of a temporary conversation's page (src/ui/chat-panel.js setTemporary, media/chat.js 'temporary'):
 * every agent's page has it, in a tab and in the sidebar, hidden until the host says the conversation is temporary;
 * the page is told once it has loaded and when it changes, and the bar says the conversation is temporary and when it
 * is deleted, drawn as the worktree bar is. The conversation is made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const CSS = chatText.style();
const PAGE = chatText.script();
const settle = () => new Promise((r) => setTimeout(r, 20));

function setup({ engine = 'claude', inSidebar = false } = {}) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  if (inSidebar) panel.inSidebar = true;
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  return { panel, chat };
}

test('every agent\'s page has the bar, hidden, in a tab and in the sidebar', () => {
  for (const inSidebar of [false, true]) {
    for (const engine of ['claude', 'codex', 'opencode', 'antigravity']) {
      const { panel, chat } = setup({ engine, inSidebar });
      assert.match(panel.webview.html, /<div id="worktreeBar" role="status" hidden><\/div><div id="tempBar" role="status" hidden><\/div>/, `${engine}${inSidebar ? ' in the sidebar' : ''}`);
      chat.dispose();
    }
  }
});

test('the page is told the minutes once it has loaded, again when they change, and 0 once the conversation is kept', async () => {
  const { panel, chat } = setup();
  const sent = () => panel.posted.filter((m) => m && m.type === 'temporary').map((m) => m.minutes);
  chat.setTemporary(10);
  assert.deepEqual(sent(), [], 'nothing before the page has loaded');
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual(sent(), [10]);
  chat.setTemporary(10);
  assert.deepEqual(sent(), [10], 'the same again is not sent');
  chat.setTemporary(0);
  assert.deepEqual(sent(), [10, 0]);
  chat.dispose();
});

test('the bar says the conversation is temporary and when it is deleted, in the worktree bar\'s look', () => {
  assert.deepEqual(P.tempBarWords(10), ['Temporary conversation', 'Deleted 10 minutes after you close it']);
  assert.deepEqual(P.tempBarWords(1), ['Temporary conversation', 'Deleted 1 minute after you close it']);
  assert.match(PAGE, /\} else if \(m\.type === 'temporary'\) \{\n\s*paintTempBar\(Number\(m\.minutes\) \|\| 0\);/);
  assert.match(CSS, /#worktreeBar, #tempBar \{/, 'the same bar in a Codex page');
  const GAPS = fs.readFileSync(path.join(ROOT, 'media', 'claude-log-gaps.css'), 'utf8');
  assert.match(GAPS, /body\[data-look="panel"\] #worktreeBar, body\[data-look="panel"\] #tempBar \{/, 'and the same card on the other pages');
  assert.match(CSS, /#worktreeBar\[hidden\], #tempBar\[hidden\] \{\s*display: none;/);
});

test('the bar\'s hourglass is drawn with the Conversations list\'s strokes, not the emoji a machine may show as a box', () => {
  const paint = PAGE.slice(PAGE.indexOf('function paintTempBar('), PAGE.indexOf('function paintPageHead('));
  assert.ok(paint.includes('bar.append(tempSign(), '), 'the bar starts with the drawn sign');
  assert.ok(!/\\u23F3|\u23F3/.test(paint), 'and has no emoji');
  const strokes = (src, re) => JSON.parse(src.match(re)[1].replace(/'/g, '"'));
  const LIST = fs.readFileSync(path.join(ROOT, '..', 'src', 'page', 'session-list-page.js'), 'utf8');
  assert.deepEqual(strokes(PAGE, /const TEMP_SIGN = (\[[^\]]*\]);/), strokes(LIST, /\n\s*hourglass: (\[[^\]]*\]),/));
  assert.match(CSS, /#tempBar \.temp-sign \{[^}]*fill: none;[^}]*stroke: currentColor;/, 'in the colour of the bar\'s words');
});
