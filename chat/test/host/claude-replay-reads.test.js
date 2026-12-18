// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How much a Claude Code page's host part (src/host/claude-extras.js) reads from its conversation while the page's
 * history is replayed, and once the page is up. A conversation's options are slow to read (each reads the window's
 * Claude Code settings), and a long conversation's replay gives thousands of events before its page has loaded.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const X = require('../../src/host/claude-extras');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');

const ROOT = path.join(__dirname, '..', '..');

/* A Claude Code conversation with the engine's extras, counting how often its options and auto mode are read. */
function setup() {
  const vscode = createFakeVscode();
  vscode.workspace.textDocuments = [];
  vscode.window.tabGroups = { all: [], close: async () => {} };
  const panel = createFakePanel();
  const c = createFakeConversation();
  Object.assign(c, { engine: 'claude', id: 'conv-replay-1', cwd: '/w' });
  c.reads = { options: 0, autoMode: 0 };
  c.mode = 'default';
  c.sessionChanges = () => ({ count: 0, added: 0, removed: 0, at: 1 });
  c.readSessionChanges = async () => ({ files: [], added: 0, removed: 0, at: 1 });
  c.promptCache = () => null;
  c.auto = { nudge: '', noticeSeen: true, fromDefaultFallback: false, available: 'available' };
  c.autoMode = () => { c.reads.autoMode++; return c.auto; };
  c.options = () => { c.reads.options++; return [{ id: 'mode', value: c.mode }]; };
  let chat = null;
  const extras = X.createClaudeExtras({ vscode, conversation: c, engine: () => null, post: (m) => chat.post(m), title: () => 'Long work', active: () => true,
    modeLineFile: path.join(ROOT, 'no-such-dir', 'mode-lines.json') });
  chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: c, listModels: async () => [], respond() {}, claudeExtras: extras });
  const autos = () => panel.posted.filter((m) => m.type === 'claudeAuto').map(({ now, ...m }) => m);
  return { c, chat, extras, panel, autos };
}

/* `n` finished turns, each with its message, a reply and its figures, as a transcript's replay gives them. */
function turns(n, at = 1_700_000_000_000) {
  const out = [];
  for (let i = 1; i <= n; i++) {
    const t = at + i * 60000;
    out.push({ type: 'turnStart', turnId: `turn-${i}`, at: t },
      { type: 'userMessage', messageId: `msg-${i}`, text: `Step ${i}: tidy module${i}.js.`, at: t },
      { type: 'text', delta: `Step ${i} done.`, replyId: `reply-${i}` },
      { type: 'usage', input: 1000, output: 50, contextUsed: 1050, costUsd: 0.001 },
      { type: 'turnEnd', turnId: `turn-${i}`, reason: 'endTurn', at: t + 5000 });
  }
  return out;
}

test('a long history replayed before the page is up reads none of the conversation\'s options or auto mode for its events', () => {
  const s = setup();
  const before = { ...s.c.reads };
  s.chat.replay(turns(200));
  assert.deepEqual({ options: s.c.reads.options - before.options, autoMode: s.c.reads.autoMode - before.autoMode }, { options: 0, autoMode: 0 },
    'the replay\'s 600 turnStart, usage and turnEnd events read nothing');
  assert.deepEqual(s.autos(), [], 'nothing about auto mode is sent before the page is up');
  s.extras.dispose();
});

test('once the page is up it gets the auto mode line once, from one read of the options', () => {
  const s = setup();
  s.chat.replay(turns(50));
  const before = { ...s.c.reads };
  s.chat.onMessage({ type: 'claudeReady' });
  assert.deepEqual(s.autos(), [{ type: 'claudeAuto', auto: s.c.auto, mode: 'default' }]);
  assert.deepEqual({ options: s.c.reads.options - before.options, autoMode: s.c.reads.autoMode - before.autoMode }, { options: 1, autoMode: 1 });
  s.extras.dispose();
});

test('after the page is up, each event that may change the line reads the options once, and a change is sent once', () => {
  const s = setup();
  s.chat.onMessage({ type: 'claudeReady' });
  const before = { ...s.c.reads };
  s.c.emit({ type: 'turnStart', turnId: 'live-1', at: Date.now() });
  s.c.emit({ type: 'usage', input: 10, output: 2, contextUsed: 12, costUsd: 0 });
  s.c.mode = 'acceptEdits';
  s.c.emit({ type: 'turnEnd', turnId: 'live-1', reason: 'endTurn', at: Date.now() });
  assert.deepEqual({ options: s.c.reads.options - before.options, autoMode: s.c.reads.autoMode - before.autoMode }, { options: 3, autoMode: 3 });
  assert.deepEqual(s.autos().map((m) => m.mode), ['default', 'acceptEdits'], 'the line as the page loaded, then once for the new mode');
  s.extras.dispose();
});

test('a long history replayed before the page is up reads the settings no more often than a short one', () => {
  const readsFor = (n) => {
    const vscode = createFakeVscode();
    let reads = 0;
    vscode.workspace.getConfiguration = () => { reads++; return { get: () => undefined, inspect: () => undefined, has: () => false }; };
    vscode.workspace.textDocuments = [];
    vscode.window.tabGroups = { all: [], close: async () => {} };
    const panel = createFakePanel();
    const c = createFakeConversation();
    Object.assign(c, { engine: 'claude', id: `conv-replay-${n}`, cwd: '/w' });
    c.sessionChanges = () => ({ count: 0, added: 0, removed: 0, at: 1 });
    c.readSessionChanges = async () => ({ files: [], added: 0, removed: 0, at: 1 });
    c.promptCache = () => null;
    c.autoMode = () => ({ nudge: '', noticeSeen: true, fromDefaultFallback: false, available: 'available' });
    c.options = () => [{ id: 'mode', value: 'default' }];
    let chat = null;
    const extras = X.createClaudeExtras({ vscode, conversation: c, engine: () => null, post: (m) => chat.post(m), title: () => 'Long work', active: () => true,
      modeLineFile: path.join(ROOT, 'no-such-dir', 'mode-lines.json') });
    chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: c, listModels: async () => [], respond() {}, claudeExtras: extras });
    const before = reads;
    chat.replay(turns(n));
    const during = reads - before;
    extras.dispose();
    return during;
  };
  assert.equal(readsFor(200), readsFor(10), 'the 200 turnEnd events of a long replay read the settings as often as 10 do');
});

test('a sign-in failure in the last replayed turn shows the sign-in page once the page is up', () => {
  const s = setup();
  const failed = turns(3);
  failed[failed.length - 1] = { ...failed[failed.length - 1], reason: 'error', error: { kind: 'auth', message: 'Invalid API key' } };
  s.chat.replay(failed);
  assert.equal(s.panel.posted.filter((m) => m.type === 'claudeSignIn').length, 0, 'nothing about signing in before the page is up');
  s.chat.onMessage({ type: 'claudeReady' });
  const signIns = s.panel.posted.filter((m) => m.type === 'claudeSignIn');
  assert.equal(signIns.length, 1, 'one sign-in page once the page is up');
  assert.equal(signIns[0].needed, true);
  assert.equal(signIns[0].failed, true, 'it says the last turn failed for want of a sign-in');
  s.extras.dispose();
});
