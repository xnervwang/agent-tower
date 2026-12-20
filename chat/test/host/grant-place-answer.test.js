// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What an allow of a permission request takes from the chat page to the conversation besides its decision
 * (src/host/model-choice.js allowExtras): where the second answer keeps its grant, the place picked on Claude Code's
 * card; that the user read the request's message to its end; and the call's input a review in its diff changed. The
 * chat panel answers with them, chat/index.js hands them to the window's wrapper of the conversation, and the wrapper
 * to the conversation, so that a grant picked for This session is kept for the session. A Deny's words go on as before.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');
const { withModelChoice, allowExtras } = require('../../src/host/model-choice');

const ROOT = path.join(__dirname, '..', '..');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
/* Runs what is queued now: the panel answers a page's message once a promise already resolved has run. */
const drain = () => new Promise((r) => setImmediate(r));

test('an allow passes on the place, the reading to the end and the input it was given, and nothing else', () => {
  assert.equal(allowExtras(undefined), null);
  assert.equal(allowExtras({}), null);
  assert.equal(allowExtras({ message: 'Use the other file.' }), null, "a Deny's words are not among them");
  assert.deepEqual(allowExtras({ destination: 'session' }), { destination: 'session' });
  assert.deepEqual(allowExtras({ readToEnd: true }), { readToEnd: true });
  assert.deepEqual(allowExtras({ input: { content: 'a' }, destination: 'projectSettings', readToEnd: true, other: 1 }),
    { input: { content: 'a' }, destination: 'projectSettings', readToEnd: true });
  assert.equal(allowExtras({ destination: '', readToEnd: 'yes', input: ['a'] }), null, 'only a place named, readToEnd true and an input object count');
});

test("the window's wrapper of a conversation hands an allow's place, its reading to the end and its input on", () => {
  const answered = [];
  const inner = { on: () => () => {}, respondPermission: (...a) => { answered.push(a); return true; } };
  const f = withModelChoice(inner, { needsChoice: false, choose: async () => null, tell() {} });
  f.respond('req-a1', 'allowSession', { destination: 'session' });
  f.respond('req-a2', 'allowOnce', { readToEnd: true });
  f.respond('req-a3', 'allowSession', { input: { content: 'a' }, destination: 'userSettings' });
  f.respond('req-a4', 'deny', { message: 'Use the other file.' });
  f.respond('req-a5', 'allowOnce');
  f.respondPermission('req-a6', 'allowSession', { destination: 'localSettings' });
  assert.deepEqual(answered, [
    ['req-a1', 'allowSession', { destination: 'session' }],
    ['req-a2', 'allowOnce', { readToEnd: true }],
    ['req-a3', 'allowSession', { input: { content: 'a' }, destination: 'userSettings' }],
    ['req-a4', 'deny', 'Use the other file.'],
    ['req-a5', 'allowOnce'],
    ['req-a6', 'allowSession', { destination: 'localSettings' }],
  ]);
});

test('the chat panel answers with the place the page picked, and chat/index.js hands it to the wrapper', async () => {
  const panel = createFakePanel();
  const asked = [];
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }),
    listModels: async () => [], respond: (...a) => { asked.push(a); }, now: () => 1000 });
  assert.ok(chat.respond, 'the panel answers through the respond it was given');
  try {
    panel.fromPage({ type: 'ready' });
    panel.fromPage({ type: 'permission', requestId: 'req-b1', decision: 'allowSession', destination: 'session' });
    panel.fromPage({ type: 'permission', requestId: 'req-b2', decision: 'allowOnce', readToEnd: true });
    panel.fromPage({ type: 'permission', requestId: 'req-b3', decision: 'allowSession', destination: 'nowhere' });
    await drain();
    assert.deepEqual(asked, [['req-b1', 'allowSession', { destination: 'session' }], ['req-b2', 'allowOnce', { readToEnd: true }], ['req-b3', 'allowSession']],
      'a place the program does not know is left out');
  } finally { panel.dispose(); }
  assert.match(INDEX, /respond: \(requestId, decision, opts\) => \(decision === 'deny' \|\| \(!!opts && typeof opts\.message === 'string'\) \? conv\.respond\(requestId, decision, opts\)\n\s+: saveEdited\(\)\.then\(\(\) => \{ const extras = allowExtras\(opts\); return extras \? conv\.respond\(requestId, decision, extras\) : conv\.respond\(requestId, decision\); \}\)\)/,
    'an allow reaches the wrapper with what it passes on, once an edited file is saved');
});
