// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a window's Claude Code source (src/host/engine-source.js deliver()) answers for a message handed on (a
 * supervisor's word through steward-relay.js, another conversation's message) to a conversation that goes on in a
 * program an earlier conversation host left, which nothing here reaches and which does not end by itself: the
 * conversation says so through leftHeld(), a field a conversation the host runs gives the window. Nothing is sent, and
 * the answer is not received, with where it goes on and what the user can do; once leftHeld() says nothing, a message
 * goes as before. The same for one whose turn runs in another process the host follows, which wouldWait(), another such
 * field, names. Ids and words are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { registerAll } = require('../../src/host/engine-source');

const HOME = '/h';
const ID = 'a0000000-0000-4000-8000-0000000000e1';
const WHERE = 'Claude Code process 4242, which an earlier Agent Tower background process left running';

function windowWith(conv) {
  const registered = [];
  const one = registerAll({
    vscode: { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
      window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } },
    core: { registerSource: (s) => { registered.push(s); return { accepted: true, registration: { dispose() {} } }; } },
    backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: (id) => (id === conv.id ? 'claude' : '') },
    manager: { has: (id) => id === conv.id, snapshot: (id) => ({ sessionId: id, title: '', cwd: HOME, activity: 'idle' }), list: () => [], panelOf: () => null,
      send: (id, text) => conv.send(text), onDidChange: () => ({ dispose() {} }),
      get: (id) => (id === conv.id ? { conversation: conv } : null) },
    open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '', folders: () => [HOME], installed: () => false,
    log: () => {}, env: { CLAUDE_CONFIG_DIR: '/cfg' }, home: HOME, inbound: () => 'accept', trustHeld: () => false,
  });
  const source = registered.find((s) => s.id === 'claude-code');
  return { deliver: (text) => source.deliverAnswer(conv.id, text), dispose: () => one.dispose() };
}

test('a message handed on to a conversation that goes on in a program an earlier host left is not received, and nothing is sent', async () => {
  let held = { where: WHERE, pids: [4242] };
  const sent = [];
  const conv = { id: ID, engine: 'claude', cwd: HOME, on: () => () => {}, abort() {}, runsUnasked: () => false,
    leftHeld: () => held, send: (text) => { sent.push(text); return Promise.resolve(); } };
  const w = windowWith(conv);
  try {
    const r = await w.deliver('From a supervisor: carry on with the review.');
    assert.equal(r.outcome, 'notReceived');
    assert.match(r.reason, /Claude Code process 4242/, 'it names the process');
    assert.match(r.reason, /does not end by itself/, 'and says it does not end by itself');
    assert.match(r.reason, /Switch now|Stop/, 'and how the user stops it');
    assert.deepEqual(sent, [], 'nothing is sent');
    held = null;
    const again = await w.deliver('From a supervisor: carry on.');
    assert.deepEqual([again.outcome, sent], ['submitted', ['From a supervisor: carry on.']], 'once it says nothing, the message goes as before');
  } finally { w.dispose(); }
});

test('a message handed on to a conversation the host runs whose turn runs in another process is not received, and nothing is sent', async () => {
  let away = { reason: 'elsewhere', where: 'another Claude Code process' };
  const sent = [];
  const conv = { id: ID, engine: 'claude', cwd: HOME, on: () => () => {}, abort() {}, runsUnasked: () => false,
    leftHeld: () => null, wouldWait: () => away, send: (text) => { sent.push(text); return Promise.resolve(); } };
  const w = windowWith(conv);
  try {
    const r = await w.deliver('From a supervisor: carry on with the review.');
    assert.deepEqual([r.outcome, r.reason, sent], ['notReceived', 'it is open in another Claude Code process, which has to let it go first', []],
      'it is not received, and the answer says where it is open');
    away = null;
    const again = await w.deliver('From a supervisor: carry on.');
    assert.deepEqual([again.outcome, sent], ['submitted', ['From a supervisor: carry on.']], 'once it says nothing, the message goes as before');
  } finally { w.dispose(); }
});
