// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the queue a Claude Code conversation's requests wait in, as Claude Code's panel has it: only the request
 * at the head of the queue opens its diff by itself; the next one's opens once the one before it is answered, allowed,
 * denied or cancelled, 250 ms later and only if it is at the head still. A request to use another tool or a question at
 * the head holds the diffs behind it. View diff opens that of any request at any time. Each conversation has its own
 * queue. Codex and OpenCode requests open no diff by themselves. The panel's timers are replaced, so nothing here waits
 * on the clock; a vscode.diff call is counted as it is made, which openDiff does before it first awaits.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel, DIFF_SCHEME, OPEN_DIFFS_KEY, PROPOSED_DIFFS_KEY, answerFromDiff } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
/* answerFromDiff answers in the next microtask. */
const tick = () => Promise.resolve();

const edit = (file) => ({ kind: 'edit', tool: 'Edit', title: 'Allow Edit?', path: file, diff: { path: file, before: 'a\n', after: 'b\n' } });
const write = (file) => ({ kind: 'write', tool: 'Write', title: 'Allow Write?', path: file, diff: { path: file, before: '', after: 'new\n' } });
const bash = (command) => ({ kind: 'exec', tool: 'Bash', title: 'Allow Bash?', command });

/* Timers the panel sets, run when the test says so. */
function fakeTimers() {
  const list = [];
  return {
    list,
    setTimer: (fn, ms) => { const t = { fn, ms, cleared: false, ran: false }; list.push(t); return t; },
    clearTimer: (t) => { if (t) t.cleared = true; },
    waiting: () => list.filter((t) => !t.cleared && !t.ran),
    /* Runs the timers due; returns their delays. */
    run() {
      const due = list.filter((t) => !t.cleared && !t.ran);
      for (const t of due) { t.ran = true; t.fn(); }
      return due.map((t) => t.ms);
    },
  };
}

/* The ids of the requests vscode.diff was called for, in order: a request's right side is /<id>/after/<file>. */
const opened = (vscode) => vscode.rec.commands.filter((c) => c[0] === 'vscode.diff').map((c) => c[2].path.split('/')[1]);
const context = (vscode, key) => { const c = vscode.rec.commands.filter((x) => x[0] === 'setContext' && x[1] === key).pop(); return c ? c[2] : undefined; };
const rightOf = (requestId, file) => Uri.from({ scheme: DIFF_SCHEME, path: `/${requestId}/after/${path.basename(file)}` });

function open(engine = 'claude', vscode = createFakeVscode()) {
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  const timers = fakeTimers();
  const responses = [];
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [],
    respond: (...a) => { responses.push(a); }, setTimer: timers.setTimer, clearTimer: timers.clearTimer });
  panel.fromPage({ type: 'ready' });
  conversation.emit({ type: 'turnStart', turnId: 'turn-1', at: 1 });
  const ask = (requestId, request, extra = {}) => conversation.emit({ type: 'permission', requestId, request, ...extra });
  const settle = (requestId, decision = 'allowOnce') => conversation.emit({ type: 'permissionSettled', requestId, decision });
  return { vscode, panel, conversation, chat, timers, responses, ask, settle };
}

test('of three requests that come together only the first opens its diff; each next one opens 250 ms after the one before it is answered', () => {
  const c = open();
  try {
    c.ask('q7m1', edit('/w/app.py'));
    c.ask('q7m2', write('/w/notes.md'));
    c.ask('q7m3', edit('/w/setup.cfg'));
    assert.deepEqual(opened(c.vscode), ['q7m1'], 'the head opens at once, the other two wait');
    assert.equal(c.timers.waiting().length, 0);
    /* Allowed from its card. */
    c.settle('q7m1', 'allowOnce');
    assert.deepEqual(opened(c.vscode), ['q7m1'], 'not at once');
    assert.deepEqual(c.timers.run(), [250]);
    assert.deepEqual(opened(c.vscode), ['q7m1', 'q7m2'], 'the next one, 250 ms later');
    assert.deepEqual(context(c.vscode, PROPOSED_DIFFS_KEY), [rightOf('q7m2', '/w/notes.md').path], 'with Accept and Reject Proposed Changes');
    /* Denied from its diff's title bar. */
    assert.equal(answerFromDiff(rightOf('q7m2', '/w/notes.md'), 'deny'), true);
    c.settle('q7m2', 'deny');
    assert.deepEqual(c.timers.run(), [250]);
    assert.deepEqual(opened(c.vscode), ['q7m1', 'q7m2', 'q7m3']);
    c.settle('q7m3');
    assert.equal(c.timers.waiting().length, 0, 'an empty queue opens nothing');
  } finally { c.chat.dispose(); }
});

test('a request to run a command or a question at the head holds the diffs behind it; one answered before its turn never opens', () => {
  const c = open();
  try {
    c.ask('k2b1', bash('npm test'));
    c.ask('k2b2', edit('/w/a.js'));
    c.ask('k2b3', edit('/w/b.js'));
    assert.deepEqual(opened(c.vscode), [], 'the head has no diff, the two behind it wait');
    /* The second is answered while it waits, from its card: the head is still the first. */
    c.settle('k2b2', 'deny');
    assert.equal(c.timers.waiting().length, 0);
    c.settle('k2b1', 'allowOnce');
    c.timers.run();
    assert.deepEqual(opened(c.vscode), ['k2b3'], 'the one answered before its turn never opened');
    c.settle('k2b3');
    /* AskUserQuestion's question is in the same queue. */
    c.conversation.emit({ type: 'question', requestId: 'k2b4', message: 'Which file?', schema: { type: 'object', properties: { q0: { type: 'string', enum: ['a', 'b'] } } } });
    c.ask('k2b5', write('/w/c.txt'));
    c.timers.run();
    assert.deepEqual(opened(c.vscode), ['k2b3'], 'not while the question waits');
    c.conversation.emit({ type: 'questionSettled', requestId: 'k2b4', action: 'accept', answer: { q0: 'a' } });
    assert.deepEqual(c.timers.run(), [250]);
    assert.deepEqual(opened(c.vscode), ['k2b3', 'k2b5']);
  } finally { c.chat.dispose(); }
});

test('View diff opens a request waiting behind the head, with its answers; the head keeps its place', async () => {
  const c = open();
  try {
    c.ask('v4n1', edit('/w/one.go'));
    c.ask('v4n2', edit('/w/two.go'));
    c.panel.fromPage({ type: 'viewDiff', requestId: 'v4n2' });
    assert.deepEqual(opened(c.vscode), ['v4n1', 'v4n2']);
    assert.deepEqual(context(c.vscode, OPEN_DIFFS_KEY), [rightOf('v4n1', '/w/one.go').path, rightOf('v4n2', '/w/two.go').path], 'both answer from their title bars');
    assert.equal(answerFromDiff(rightOf('v4n2', '/w/two.go'), 'allowOnce'), true);
    await tick();
    assert.deepEqual(c.responses.pop(), ['v4n2', 'allowOnce']);
    c.settle('v4n2');
    assert.equal(c.timers.waiting().length, 0, 'the head did not change');
    assert.deepEqual(context(c.vscode, OPEN_DIFFS_KEY), [rightOf('v4n1', '/w/one.go').path]);
  } finally { c.chat.dispose(); }
});

test('a head answered while the next one waits its 250 ms: that one never opens; the one after it waits its own; nothing opens after the tab closes', () => {
  const c = open();
  try {
    c.ask('w9p1', edit('/w/x.rs'));
    c.ask('w9p2', edit('/w/y.rs'));
    c.ask('w9p3', edit('/w/z.rs'));
    c.ask('w9p4', edit('/w/w.rs'));
    c.settle('w9p1');
    const first = c.timers.waiting()[0];
    /* Allowed without its diff, as "Yes, allow all edits" lets Claude Code answer the next ones. */
    c.settle('w9p2');
    assert.equal(first.cleared, true, 'the wait for the one answered goes');
    assert.deepEqual(c.timers.run(), [250]);
    assert.deepEqual(opened(c.vscode), ['w9p1', 'w9p3']);
    c.settle('w9p3');
    assert.equal(c.timers.waiting().length, 1);
    c.chat.dispose();
    c.timers.run();
    assert.deepEqual(opened(c.vscode), ['w9p1', 'w9p3'], 'a closed tab opens no diff');
  } finally { c.chat.dispose(); }
});

test('the end of a turn cancels the head; a subagent\'s request that outlives it opens next, and one at the head keeps its diff', async () => {
  const c = open();
  try {
    const sub = { subagent: { childId: 'agent-5fd2', title: 'Explore' } };
    c.ask('t3c1', edit('/w/main.c'));
    c.ask('t3c2', edit('/w/util.c'), sub);
    c.conversation.emit({ type: 'turnEnd', turnId: 'turn-1', reason: 'aborted' });
    assert.deepEqual(c.timers.run(), [250], 'the cancelled head lets the subagent\'s request through');
    assert.deepEqual(opened(c.vscode), ['t3c1', 't3c2']);
    assert.deepEqual(context(c.vscode, OPEN_DIFFS_KEY), [rightOf('t3c2', '/w/util.c').path]);
    /* Another turn ends while it waits: its diff stays, with its answers. */
    c.conversation.emit({ type: 'turnStart', turnId: 'turn-2', at: 2 });
    c.conversation.emit({ type: 'turnEnd', turnId: 'turn-2', reason: 'endTurn' });
    assert.deepEqual(context(c.vscode, OPEN_DIFFS_KEY), [rightOf('t3c2', '/w/util.c').path], 'still answered from its title bar');
    assert.equal(answerFromDiff(rightOf('t3c2', '/w/util.c'), 'deny'), true);
    await tick();
    assert.deepEqual(c.responses.pop(), ['t3c2', 'deny']);
  } finally { c.chat.dispose(); }
});

test('each conversation\'s head opens its own diff; answering one moves only its own queue', () => {
  const vscode = createFakeVscode();
  const a = open('claude', vscode);
  const b = open('claude', vscode);
  try {
    a.ask('a6r1', edit('/w/a1.ts'));
    b.ask('b6r1', edit('/w/b1.ts'));
    a.ask('a6r2', edit('/w/a2.ts'));
    b.ask('b6r2', edit('/w/b2.ts'));
    assert.deepEqual(opened(vscode), ['a6r1', 'b6r1']);
    a.settle('a6r1');
    assert.equal(b.timers.waiting().length, 0);
    a.timers.run();
    assert.deepEqual(opened(vscode), ['a6r1', 'b6r1', 'a6r2']);
    b.settle('b6r1');
    b.timers.run();
    assert.deepEqual(opened(vscode), ['a6r1', 'b6r1', 'a6r2', 'b6r2']);
  } finally { a.chat.dispose(); b.chat.dispose(); }
});

test('a history drawn when a tab opens opens the diff of its first waiting request by itself, as the panel does after a reload; once it is answered, the next one opens', () => {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'claude';
  const timers = fakeTimers();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {},
    setTimer: timers.setTimer, clearTimer: timers.clearTimer });
  try {
    chat.replay([
      { type: 'turnStart', turnId: 'turn-1', at: 1000 },
      { type: 'userMessage', text: 'change both', at: 1000 },
      { type: 'permission', requestId: 'h8d1', request: edit('/w/p.txt'), at: 1001 },
      { type: 'permission', requestId: 'h8d2', request: edit('/w/q.txt'), at: 1002 },
    ], null);
    panel.fromPage({ type: 'ready' });
    assert.deepEqual(opened(vscode), [], 'not while the history is drawn');
    assert.deepEqual(timers.run(), [250], 'a moment after it, as a request that comes to the head of the queue');
    assert.deepEqual(opened(vscode), ['h8d1'], 'the first waiting request alone');
    conversation.emit({ type: 'permissionSettled', requestId: 'h8d1', decision: 'allowOnce' });
    assert.deepEqual(timers.run(), [250]);
    assert.deepEqual(opened(vscode), ['h8d1', 'h8d2']);
  } finally { chat.dispose(); }
});

test('a tab out of sight opens no diff by itself', () => {
  const c = open();
  try {
    c.panel.hide();
    c.ask('s1x1', edit('/w/hidden.txt'));
    c.ask('s1x2', edit('/w/later.txt'));
    c.settle('s1x1');
    c.timers.run();
    assert.deepEqual(opened(c.vscode), []);
    c.panel.fromPage({ type: 'viewDiff', requestId: 's1x2' });
    assert.deepEqual(opened(c.vscode), ['s1x2'], 'View diff opens it');
  } finally { c.chat.dispose(); }
});

for (const engine of ['codex', 'opencode']) {
  test(`${engine}: a request opens no diff by itself, before or after the one ahead of it is answered; View diff opens any`, () => {
    const c = open(engine);
    try {
      c.ask('e5g1', edit('/w/first.txt'));
      c.ask('e5g2', edit('/w/second.txt'));
      c.settle('e5g1');
      assert.equal(c.timers.list.length, 0, 'no wait either');
      assert.deepEqual(opened(c.vscode), []);
      c.panel.fromPage({ type: 'viewDiff', requestId: 'e5g2' });
      assert.deepEqual(opened(c.vscode), ['e5g2']);
    } finally { c.chat.dispose(); }
  });
}
