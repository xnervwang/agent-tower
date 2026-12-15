// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for two sizes and a row as Codex Plus has them: the list of your messages beside the rail is 280 pixels wide
 * with 44 characters a row, and the information box starts with the conversation's title.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));

test('the list of your messages is 280 pixels wide, a row of at most 44 characters', () => {
  assert.match(CSS, /#outline \{[^}]*width: min\(280px, calc\(100% - 60px\)\);/);
  const rows = C.outlineRows([{ id: 'i1', kind: 'user', text: 'y'.repeat(60), at: 1 }, { id: 'i2', kind: 'user', text: 'short', at: 2 }], []);
  assert.deepEqual(rows.map((r) => r.label), [`${'y'.repeat(43)}…`, 'short']);
});

test('the information box starts with the conversation\'s title, unless its rows name one', async () => {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.title = 'Import bank statements';
  let rows = [{ label: 'Session', value: 'thr_1' }];
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, info: async () => rows });
  try {
    panel.fromPage({ type: 'ready' });
    await settle();
    panel.fromPage({ type: 'info' });
    await settle();
    assert.deepEqual(panel.posted.filter((m) => m.type === 'info').pop().rows, [{ label: 'Title', value: 'Import bank statements' }, { label: 'Session', value: 'thr_1' }]);
    rows = [{ label: 'Title', value: 'Named' }];
    panel.fromPage({ type: 'info' });
    await settle();
    assert.deepEqual(panel.posted.filter((m) => m.type === 'info').pop().rows, [{ label: 'Title', value: 'Named' }]);
  } finally { chat.dispose(); }
});

test('on Codex\'s page the rail\'s buttons and its list\'s rows are described in a box the page draws, in Codex Plus\'s words', () => {
  assert.deepEqual({ ...C.CODEX_RAIL_WORDS }, { railTop: 'Top of the conversation', railPrev: 'Previous message',
    navBtn: 'Your messages in this conversation - click one to jump to it', railNext: 'Next message', railBottom: 'Bottom of the conversation' });
  assert.equal(C.RAIL_TIP_CHARS, 220);
  assert.deepEqual(C.railRowTip('10:02', 'short one'), [['cx-tip-sub', '10:02'], ['cx-tip-main', 'short one']]);
  const long = C.railRowTip('10:02', 'x'.repeat(300))[1][1];
  assert.equal(long, `${'x'.repeat(220)}…`, 'the first 220 characters');
  const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
  const part = PAGE.slice(PAGE.indexOf("if (AGENT === 'Codex') {\n    let tipBox = null"), PAGE.indexOf("outlineList.addEventListener('scroll', hideTip);"));
  assert.ok(part.length > 0, 'the page has that part');
  assert.match(part, /b\.removeAttribute\('title'\);\n\s+b\.setAttribute\('aria-label', C\.CODEX_RAIL_WORDS\[id\]\);/, 'no title of the browser\'s own');
  assert.match(part, /list\.left - b\.width - 4 >= 8 \? \{ left: list\.left - b\.width - 4, top: r\.top \} : \{ left: list\.left \+ 4, top: r\.bottom \+ 2 \}/,
    'a row\'s box left of the list at its height, else over the list under the row');
  assert.match(PAGE, /if \(AGENT === 'Codex'\) row\._tip = C\.railRowTip\(r\.at \? stamp\(r\.at\) : '', said\);\n\s+else row\.title = /, 'a row of the list has no title there');
  assert.match(PAGE, /if \(AGENT !== 'Codex'\) navBtn\.title = /);
  assert.match(CSS, /\.rail-tip \.cx-tip-main \{ white-space: pre-wrap; overflow-wrap: anywhere; \}/);
});

test('on Codex\'s page the list of your messages leaves 12px on its left in a narrow panel, as Codex Plus\'s', () => {
  assert.match(CSS, /#outline \{[^}]*right: calc\(var\(--sb, 0px\) \+ 36px\);/, 'its right edge 36px in, by the rail');
  assert.match(CSS, /body\[data-agent="Codex"\] #outline \{\n\s+width: min\(280px, calc\(100% - 48px\)\);\n\}/);
});
