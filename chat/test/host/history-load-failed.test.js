// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a conversation that opened but whose history could not be read: the page says so in a warning line at the
 * top of its log, as the Claude Code panel's new look says it, with Retry after the words; Retry reads the history again
 * and draws it, and the line goes, or comes back out of its wait when that read fails too. The extension keeps why the
 * first read failed on the conversation.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');
const chatText = require('../ui/page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
async function until(ok, what) {
  const end = Date.now() + 5000;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`gave up waiting for ${what}`);
    await settle(5);
  }
}

function setup(reloadHistory, failed = 'thread/read timed out') {
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.historyFailed = failed;
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {},
    now: () => 1000, reloadHistory });
  panel.fromPage({ type: 'ready' });
  return { panel, chat, conversation };
}
const bars = (panel) => panel.posted.filter((m) => m.type === 'historyFailed').map(({ now, ...m }) => m);
const REPLY = [
  { type: 'turnStart', turnId: 't1', at: 500 },
  { type: 'userMessage', text: 'hello', at: 500 },
  { type: 'text', delta: 'Hi there.', at: 600 },
  { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 700 },
];

test('a conversation whose history was not read shows the bar, and Retry draws the history and puts it away', async () => {
  let reads = 0;
  const { panel, conversation } = setup(async () => { reads += 1; return REPLY; });
  try {
    assert.deepEqual(bars(panel), [{ type: 'historyFailed', failed: true, busy: false }]);
    panel.fromPage({ type: 'reloadHistory' });
    await until(() => bars(panel).length === 3, 'the bar to go');
    assert.equal(reads, 1);
    assert.deepEqual(bars(panel).slice(1), [{ type: 'historyFailed', failed: true, busy: true }, { type: 'historyFailed', failed: false }]);
    const reset = panel.posted.filter((m) => m.type === 'reset').pop();
    assert.ok(reset.items.some((i) => i.kind === 'text' && /Hi there/.test(i.text)), 'the history is drawn');
    assert.equal(conversation.historyFailed, '');
    panel.fromPage({ type: 'ready' });
    assert.equal(bars(panel).length, 3, 'a page loaded again has no bar');
  } finally { panel.dispose(); }
});

test('a Retry that fails too brings the bar back out of its wait, and one Retry runs at a time', async () => {
  let reads = 0;
  let fail;
  const { panel } = setup(() => { reads += 1; return new Promise((_, reject) => { fail = reject; }); });
  try {
    panel.fromPage({ type: 'reloadHistory' });
    panel.fromPage({ type: 'reloadHistory' });
    await settle();
    assert.equal(reads, 1, 'a second click while it reads asks nothing');
    fail(new Error('still unreadable'));
    await until(() => bars(panel).length === 3, 'the bar back');
    assert.deepEqual(bars(panel).pop(), { type: 'historyFailed', failed: true, busy: false });
  } finally { panel.dispose(); }
});

test('a conversation whose history was read, or a page with nothing to read it again, has no bar', () => {
  const read = setup(async () => REPLY, '');
  try { assert.deepEqual(bars(read.panel), []); } finally { read.panel.dispose(); }
  const none = setup(undefined);
  try { assert.deepEqual(bars(none.panel), []); } finally { none.panel.dispose(); }
});

test('the page draws the Claude Code panel\'s warning line with Retry after it, and the extension keeps why the read failed', () => {
  assert.match(PAGE, /\} else if \(m\.type === 'historyFailed'\) \{\n\s*applyHistoryFailed\(m\);/);
  const draw = /function applyHistoryFailed\(m\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(draw, /if \(m\.failed !== true\) \{ if \(loadBar\) loadBar\.hidden = true; return; \}/);
  assert.match(PAGE, /const LOAD_FAILED = 'Couldn’t load this session’s earlier messages\.';/);
  assert.match(draw, /loadBar\.append\(icon\('warning'\), el\('b', 'warning-head', lead\), document\.createTextNode\(LOAD_FAILED\.slice\(lead\.length\)\), retry\);/);
  assert.match(draw, /el\('button', 'held-retry load-retry', 'Retry'\)/);
  assert.match(draw, /retry\.addEventListener\('click', \(\) => \{ retry\.disabled = true; api\.postMessage\(\{ type: 'reloadHistory' \}\); \}\);/);
  assert.match(draw, /loadBar\.querySelector\('\.load-retry'\)\.disabled = m\.busy === true;/);
  assert.match(INDEX, /catch \(e\) \{ historyFailed = String\(\(e && e\.message\) \|\| e \|\| 'unknown'\);/);
  assert.match(INDEX, /conv\.historyFailed = historyFailed;/);
  assert.match(INDEX, /reloadHistory: async \(\) => \{ conv\.saved = historyFor\(await conv\.reload\(\)\); return conv\.saved\.events; \},/);
});
