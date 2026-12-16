// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the diff of a request from a Claude Code subagent run in the background, which outlives the turn it came
 * in: its diff stays open over the turn's end, Accept Proposed Changes in its title bar answers it then, and the diff
 * closes only once the conversation has taken the answer. One the conversation turns away (the request no longer waits
 * there) leaves the diff open with its request, which its permissionSettled closes. Each step awaits what it waits for;
 * flush() lets the panel's pending promise callbacks run.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel, DIFF_SCHEME, OPEN_DIFFS_KEY, answerFromDiff } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const flush = () => new Promise((resolve) => setImmediate(resolve));

const edit = (file) => ({ kind: 'edit', tool: 'Edit', title: 'Allow Edit?', path: file, diff: { path: file, before: 'version = 1\n', after: 'version = 2\n' } });
const rightOf = (requestId, file) => Uri.from({ scheme: DIFF_SCHEME, path: `/${requestId}/after/${path.basename(file)}` });
const listed = (vscode) => { const c = vscode.rec.commands.filter((x) => x[0] === 'setContext' && x[1] === OPEN_DIFFS_KEY).pop(); return c ? c[2] : undefined; };

/* A Claude Code tab whose conversation answers each request with what `answer` gives. */
function open(answer) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'claude';
  const responses = [];
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [],
    respond: (...a) => { responses.push(a); return answer(...a); }, setTimer: () => ({}), clearTimer: () => {} });
  panel.fromPage({ type: 'ready' });
  conversation.emit({ type: 'turnStart', turnId: 'turn-1', at: 1 });
  return { vscode, conversation, chat, responses };
}

test('a background subagent\'s request answered from its diff after its turn ended: the diff closes once the conversation has taken the answer', async () => {
  let take = null;
  const c = open(() => new Promise((resolve) => { take = resolve; }));
  try {
    /* The call it asks about is the subagent's, not one of the turn's own. */
    c.conversation.emit({ type: 'permission', requestId: 'k3s1', toolId: 'toolu-sub-edit-1', request: edit('/w/alpha.txt') });
    const right = rightOf('k3s1', '/w/alpha.txt');
    assert.deepEqual(listed(c.vscode), [right.path], 'its diff opens');
    c.conversation.emit({ type: 'turnEnd', turnId: 'turn-1', reason: 'endTurn' });
    assert.deepEqual(listed(c.vscode), [right.path], 'and stays open once the turn is over: the subagent still waits for the answer');
    assert.equal(answerFromDiff(right, 'allowOnce'), true);
    await flush();
    assert.deepEqual(c.responses, [['k3s1', 'allowOnce']], 'Accept Proposed Changes answers it');
    assert.deepEqual(listed(c.vscode), [right.path], 'the diff stays while the conversation has not taken the answer yet');
    take(true);
    await flush();
    assert.deepEqual(listed(c.vscode), [], 'and closes once it has');
    assert.equal(answerFromDiff(right, 'deny'), false, 'it is not answered twice');
  } finally { c.chat.dispose(); }
});

test('an answer the conversation turns away leaves the diff open with its request; the request\'s end closes it', async () => {
  const c = open(() => false);
  try {
    c.conversation.emit({ type: 'permission', requestId: 'k3s2', toolId: 'toolu-sub-edit-2', request: edit('/w/beta.txt') });
    c.conversation.emit({ type: 'turnEnd', turnId: 'turn-1', reason: 'endTurn' });
    const right = rightOf('k3s2', '/w/beta.txt');
    assert.equal(answerFromDiff(right, 'allowOnce'), true);
    await flush();
    assert.deepEqual([c.responses, listed(c.vscode)], [[['k3s2', 'allowOnce']], [right.path]], 'the diff is still there, its title bar still answering');
    c.conversation.emit({ type: 'permissionSettled', requestId: 'k3s2', decision: 'allowOnce' });
    assert.deepEqual(listed(c.vscode), [], 'the request\'s end closes it');
  } finally { c.chat.dispose(); }
});

test('an answer the conversation takes at once closes the diff, as before', async () => {
  const c = open(() => true);
  try {
    c.conversation.emit({ type: 'permission', requestId: 'k3s3', toolId: 'toolu-sub-edit-3', request: edit('/w/gamma.txt') });
    const right = rightOf('k3s3', '/w/gamma.txt');
    assert.equal(answerFromDiff(right, 'deny'), true);
    await flush();
    assert.deepEqual([c.responses, listed(c.vscode)], [[['k3s3', 'deny']], []]);
  } finally { c.chat.dispose(); }
});
