// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What Up and Down go through on a Claude Code or OpenCode page after the conversation's own messages
   (media/prompt-recall.js), and how the page and the panel ask for it. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/prompt-recall.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const files = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

test("the other conversations' messages come before the conversation's own, without those it has and the slash commands the page lacks", () => {
  const known = (n) => n === 'compact';
  assert.deepEqual(P.history(['Fix it', 'Then test it'], ['Older one', 'Fix it', '/compact', '/models', '/compact now', ''], known),
    ['Older one', '/compact', '/compact now', 'Fix it', 'Then test it']);
  assert.deepEqual(P.history([], ['A', '/x'], () => false), ['A'], 'a new conversation: the others alone');
  assert.deepEqual(P.history(['Mine'], null, known), ['Mine'], 'none come yet: its own');
  assert.equal(P.slashName('/review main'), 'review');
  assert.equal(P.slashName('/path/to/file is here'), 'path');
  assert.equal(P.slashName('no slash'), '');
  const many = Array.from({ length: P.MAX + 5 }, (_, n) => `m${n}`);
  assert.equal(P.history([], many, known).length, P.MAX);
});

test('the list is asked for once, an Up pressed while it is on its way is acted on when it arrives, and an answer to an older ask is not', () => {
  const posted = [];
  const later = [];
  const r = P.create({ post: (m) => posted.push(m), later: (fn, ms) => later.push({ fn, ms }) });
  assert.equal(r.list(), null);
  const got = [];
  r.ask((t) => got.push(['first', t]));
  r.ask((t) => got.push(['second', t]));
  assert.deepEqual(posted, [{ type: 'promptHistory', seq: 1 }], 'one ask while one waits');
  assert.equal(r.take({ type: 'other' }), false);
  assert.equal(r.take({ type: 'promptHistory', seq: 0, texts: ['stale'] }), true);
  assert.equal(r.list(), null, 'not an answer to this ask');
  r.take({ type: 'promptHistory', seq: 1, texts: ['one', 2, 'two'] });
  assert.deepEqual(r.list(), ['one', 'two']);
  assert.deepEqual(got, [['first', ['one', 'two']], ['second', ['one', 'two']]]);
  later[0].fn();
  assert.deepEqual(r.list(), ['one', 'two'], 'the wait timing out after the list came changes nothing');
  r.ask((t) => got.push(['third', t]));
  assert.equal(posted.length, 1, 'asked once a page');
  assert.equal(got.length, 3);
  const quiet = P.create({ post: () => {}, later: (fn, ms) => later.push({ fn, ms }) });
  const none = [];
  quiet.ask((t) => none.push(t));
  later[later.length - 1].fn();
  assert.equal(later[later.length - 1].ms, P.ASK_MS);
  assert.deepEqual([none, quiet.list()], [[[]], []], 'no answer in ASK_MS: none');
});

test('only a Claude Code or OpenCode page goes on to them; Up past the oldest message asks for them, and the Codex page is as it was', () => {
  assert.match(PAGE, /const PR = \(AGENT === 'Claude Code' \|\| AGENT === 'OpenCode'\) && window\.PromptRecall \? window\.PromptRecall\.create\(\{ post: \(m\) => api\.postMessage\(m\) \}\) : null;/);
  assert.match(PAGE, /function sentTexts\(\) \{\n\s*if \(PR\) return window\.PromptRecall\.history\(ownTexts\(\), PR\.list\(\) \|\| \[\], slashKnown\);/);
  assert.match(PAGE, /const before = none && AGENT === 'Codex' && CH && typeof CH\.prompts === 'function' \? CH\.prompts\(\) : \[\];\n\s*return before\.length \? \[\.\.\.before, \.\.\.ownTexts\(\)\]\.slice\(-200\) : ownTexts\(\);/);
  assert.match(PAGE, /if \(recallStep\(e\.key === 'ArrowUp' \? -1 : 1\)\) \{\n\s*e\.preventDefault\(\);\n\s*return;\n\s*\}/);
  assert.match(PAGE, /if \(e\.key === 'ArrowUp' && PR && !PR\.list\(\) && recallGoesOn\(\)\) \{/);
  assert.match(PAGE, /if \(recall\.at >= 0\) recall\.at \+= sentTexts\(\)\.length - was\.count;\n\s*recallStep\(-1\);/,
    'the position of the message shown shifts by the messages put before it');
  assert.match(PAGE, /\} else if \(m\.type === 'promptHistory'\) \{\n\s*if \(PR\) PR\.take\(m\);/);
  const order = files.SCRIPTS.map((f) => f[1]);
  assert.ok(order.indexOf('prompt-recall.js') >= 0 && order.indexOf('prompt-recall.js') < order.indexOf('chat.js'), 'loaded before chat.js');
});

test('the panel answers the page with the list its promptHistory gives, and a panel without one says nothing', async () => {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }), listModels: async () => [],
    promptHistory: async () => ['one', 7, 'two'] });
  const bare = createFakePanel();
  const other = new ChatPanel({ vscode, panel: bare, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }), listModels: async () => [] });
  try {
    panel.fromPage({ type: 'promptHistory', seq: 3 });
    bare.fromPage({ type: 'promptHistory', seq: 1 });
    await new Promise((r) => setTimeout(r, 30));
    assert.deepEqual(panel.posted.filter((m) => m.type === 'promptHistory').map(({ now, ...m }) => m), [{ type: 'promptHistory', seq: 3, texts: ['one', 'two'] }]);
    assert.deepEqual(bare.posted.filter((m) => m.type === 'promptHistory'), []);
  } finally { chat.dispose(); other.dispose(); }
});
