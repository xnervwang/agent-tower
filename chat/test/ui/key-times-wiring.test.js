// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the key timing (media/key-times.js) is joined to the pages and the panel: the page loads it before chat.js, the
 * message box has a keydown listener that times the key and does nothing else, the box's settings ('composer') turn the
 * timing on and set its threshold, a hidden page lets its waiting keys go, and Show Typing Delay's question
 * ('keyTimes') is answered with the figures. On the panel's side (src/ui/chat-panel.js): the settings go with the box's
 * others, a slow key the page tells of is a line of the log, and keyTimes() resolves with the page's answer, or null.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFiles = require('../../src/ui/page-files');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

test('every page loads the key timing before chat.js', () => {
  const names = pageFiles.SCRIPTS.map((x) => x[1]);
  assert.ok(names.includes('key-times.js'), 'listed');
  assert.ok(names.indexOf('key-times.js') < names.indexOf('chat.js'), 'before chat.js');
});

test('a keydown listener of the message box times the key and does nothing else', () => {
  const at = PAGE.indexOf("input.addEventListener('keydown', (e) => { KT.key(e); });");
  assert.ok(at > 0, 'the box has it');
  assert.equal(PAGE.split("input.addEventListener('keydown', (e) => { KT.key(e); });").length, 2, 'once');
  const made = PAGE.indexOf('const KT = window.KeyTimes');
  assert.ok(made > 0 && made < at, 'made before it');
  const make = PAGE.slice(made, PAGE.indexOf('}) : null;', made));
  assert.match(make, /raf: \(fn\) => requestAnimationFrame\(fn\)/);
  assert.match(make, /channel: \(\) => new MessageChannel\(\)/);
  assert.match(make, /rows: \(\) => LB\.count\(\)/, 'the log\'s rows counted only for a slow key, those in its blocks too');
  assert.match(PAGE, /document\.addEventListener\('visibilitychange', \(\) => \{ if \(document\.hidden\) KT\.hidden\(\); \}\);/);
});

test('the box\'s settings turn the timing on and set its threshold; Show Typing Delay\'s question is answered with the figures', () => {
  const composer = PAGE.slice(PAGE.indexOf("} else if (m.type === 'composer') {"), PAGE.indexOf("} else if (m.type === 'marks') {"));
  assert.match(composer, /if \(KT\) KT\.set\(\{ on: m\.typingDelay === true, slowMs: m\.typingDelayLogAbove \}\);/);
  const asked = PAGE.slice(PAGE.indexOf("} else if (m.type === 'keyTimes') {"), PAGE.indexOf("} else if (m.type === 'focus') {"));
  assert.match(asked, /api\.postMessage\(\{ type: 'keyTimes', id: m\.id, \.\.\.\(KT \? KT\.figures\(\) : \{ on: false, count: 0 \}\) \}\);/);
});

function panelWith(composer) {
  const lines = [];
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.id = 'ses_typing_delay';
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, log: (l) => lines.push(l), composer });
  return { chat, panel, lines, conversation };
}

test('the panel sends the page the timing\'s settings with the box\'s others', () => {
  for (const [given, want] of [
    [{}, { typingDelay: true, typingDelayLogAbove: 50 }],
    [{ typingDelay: false, typingDelayLogAbove: 120 }, { typingDelay: false, typingDelayLogAbove: 120 }],
    [{ typingDelay: true, typingDelayLogAbove: -4 }, { typingDelay: true, typingDelayLogAbove: 50 }],
  ]) {
    const { chat, panel } = panelWith(() => given);
    try {
      chat.postComposer();
      const m = panel.posted.filter((x) => x.type === 'composer').pop();
      assert.deepEqual({ typingDelay: m.typingDelay, typingDelayLogAbove: m.typingDelayLogAbove }, want, JSON.stringify(given));
    } finally { chat.dispose(); }
  }
});

test('a slow key the page tells of is one line of the log, with the conversation, the kind of key, its time and the log\'s rows', () => {
  const { chat, panel, lines, conversation } = panelWith(() => ({}));
  try {
    panel.fromPage({ type: 'slowKey', kind: 'Shift+Enter', ms: 123, rows: 9365 });
    panel.fromPage({ type: 'slowKey', kind: 'hello world', ms: 80, rows: 1 });
    panel.fromPage({ type: 'slowKey', kind: 'letter' });
    const told = lines.filter((l) => /a key \(/.test(l));
    assert.equal(told.length, 2, 'one with no time is not a line');
    assert.equal(told[0], `the chat page of ${conversation.id}: a key (Shift+Enter) took 123 ms from key down to the end of the frame that showed it, with 9365 rows in its log`);
    assert.ok(!told[1].includes('hello'), 'a kind that is not one of the page\'s kinds is not written');
    assert.match(told[1], /a key \(other\) took 80 ms .*, with 1 row in its log$/);
  } finally { chat.dispose(); }
});

test('keyTimes() resolves with the page\'s answer, or with null when the page does not answer', async () => {
  const { chat, panel } = panelWith(() => ({}));
  try {
    assert.equal(await chat.keyTimes(50), null, 'a page not loaded is not asked');
    chat.ready = true;
    const asking = chat.keyTimes(1000);
    const q = panel.posted.filter((x) => x.type === 'keyTimes').pop();
    assert.match(q.id, /^k\d+$/);
    panel.fromPage({ type: 'keyTimes', id: q.id, on: true, slowMs: 50, total: 12, size: 300, count: 12, median: 6.2, p95: 14, slow: 1, slowest: [{ ms: 120, kind: 'Shift+Enter' }, { ms: 9, kind: 'secret text' }] });
    assert.deepEqual(await asking, { on: true, slowMs: 50, total: 12, size: 300, count: 12, median: 6.2, p95: 14, slow: 1, slowest: [{ ms: 120, kind: 'Shift+Enter' }, { ms: 9, kind: 'other' }] });
    assert.equal(await chat.keyTimes(30), null, 'no answer in time');
  } finally { chat.dispose(); }
});
