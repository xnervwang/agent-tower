// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code subagent run in the background asks for permission while the turns of its conversation begin and end.
 * The conversation's row in the list (src/host/session-manager.js snapshot()), what this window reports of it to Agent
 * Tower's core for the status bar and the notices (src/host/engine-source.js toConversation()) and the words of the
 * notice (src/wait-reason.js) say it waits for the user's approval until the request is answered, whatever turns end
 * meanwhile; once it is answered with no turn running, the conversation has stopped, or runs work in the background.
 * Another engine's requests end with their turn, as before.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const { vscode } = fake.create();
fake.install(vscode);
const { createLocks } = require('../../src/host/locks');
const { createSessionManager } = require('../../src/host/session-manager');
const { toConversation } = require('../../src/host/engine-source');
const { predicate, description } = require('../../../src/wait-reason');

const A = '7d3e9b2a-0000-4000-8000-0000000000e1';

function fakeConversation(engine) {
  const listeners = new Set();
  return {
    engine,
    on(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    fire(ev) { for (const fn of [...listeners]) fn(ev); },
    send() { return Promise.resolve(); }, abort() {}, dispose() {},
  };
}

/* A manager with conversation A of `engine` open, and the snapshot it gave with each change. */
async function opened(engine) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'na-aaw-'));
  const made = [];
  const manager = createSessionManager({
    locks: createLocks({ dir, pid: 1000, alive: () => true }),
    info: async (id) => ({ id, cwd: '/w', status: 'idle', title: 'Bump the versions' }),
    makeConversation: async ({ id }) => { const c = fakeConversation(engine); c.id = id; made.push(c); return c; },
    isLooking: () => false, keepInterrupted: () => {}, keepUnsent: () => {}, now: () => 5000,
  });
  await manager.open(A);
  const changes = [];
  manager.onDidChange(({ sessionId }) => { if (sessionId === A) changes.push(manager.snapshot(A)); });
  return { manager, c: made[0], changes, row: () => manager.snapshot(A) };
}
const edit = (requestId, file) => ({ type: 'permission', requestId, toolId: `toolu-sub-${requestId}`, request: { kind: 'edit', tool: 'Edit', path: file } });
const reason = { kind: 'permission', tool: 'Edit', input: '/w/alpha.txt' };

test('a background subagent\'s request keeps the conversation waiting for approval once its turn is over, in its row, in what the core reads and in the notice', async () => {
  const { c, changes, row } = await opened('claude');
  c.fire({ type: 'turnStart', turnId: 't1', at: 1 });
  c.fire({ type: 'subagent', childId: 'toolu-agent-1', title: 'Bump alpha.txt', status: 'running', at: 1 });
  c.fire(edit('p1', '/w/alpha.txt'));
  c.fire({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 2 });
  assert.deepEqual([row().activity, row().waitingFor], ['waiting', reason], 'its row still waits for approval of the edit');
  assert.deepEqual(changes.pop().waitingFor, reason, 'and the change the list and the notices hear at the turn\'s end says so');
  const told = toConversation(row());
  assert.deepEqual([told.state, told.activity, told.waitingFor], ['prompt', 'waiting', reason], 'what this window reports to the core for the status bar and the notices');
  assert.deepEqual([`"${row().title}" ${predicate(told.waitingFor)}.`, description(told.waitingFor)],
    ['"Bump the versions" is waiting for you to approve Edit.', 'waiting for you to approve Edit: /w/alpha.txt'], 'the notice\'s words, and the list\'s');

  /* Another turn, such as the one the program begins when another subagent ends, runs and ends while it waits. */
  c.fire({ type: 'turnStart', turnId: 't2', at: 3 });
  assert.deepEqual([row().activity, row().waitingFor], ['waiting', reason], 'a turn that starts meanwhile leaves it waiting');
  c.fire({ type: 'turnEnd', turnId: 't2', reason: 'endTurn', at: 4 });
  assert.deepEqual([row().activity, row().waitingFor], ['waiting', reason], 'and so does its end');

  /* Answered with no turn running: the subagent goes on in the background, then ends. */
  c.fire({ type: 'permissionSettled', requestId: 'p1', decision: 'allowOnce' });
  assert.deepEqual([row().activity, row().waitingFor], ['background', undefined], 'answered, it no longer waits: its subagent works in the background, and no turn runs');
  c.fire({ type: 'subagent', childId: 'toolu-agent-1', title: 'Bump alpha.txt', status: 'done', at: 5 });
  assert.deepEqual([row().activity, toConversation(row()).state], ['stopped', 'unread'], 'once the subagent has ended, the conversation has stopped');
});

test('a request that comes between turns waits until it is answered, then the conversation has stopped; a request open when a turn starts keeps it waiting through that turn', async () => {
  const { c, row } = await opened('claude');
  c.fire({ type: 'turnStart', turnId: 't1', at: 1 });
  c.fire({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 2 });
  c.fire(edit('p2', '/w/beta.txt'));
  assert.deepEqual([row().activity, row().waitingFor], ['waiting', { kind: 'permission', tool: 'Edit', input: '/w/beta.txt' }]);
  c.fire({ type: 'question', requestId: 'q2', message: 'Which version?', toolId: 'toolu-sub-q2' });
  c.fire({ type: 'turnStart', turnId: 't2', at: 3 });
  c.fire({ type: 'turnEnd', turnId: 't2', reason: 'endTurn', at: 4 });
  assert.deepEqual([row().activity, row().waitingFor], ['waiting', { kind: 'question' }], 'the one asked last is what it waits for');
  c.fire({ type: 'questionSettled', requestId: 'q2', action: 'accept' });
  assert.deepEqual([row().activity, row().waitingFor], ['waiting', { kind: 'permission', tool: 'Edit', input: '/w/beta.txt' }], 'then the one still open');
  c.fire({ type: 'permissionSettled', requestId: 'p2', decision: 'deny' });
  assert.deepEqual([row().activity, row().waitingFor], ['stopped', undefined], 'answered with no turn running, the conversation has stopped, not working');
  /* While a turn runs, an answered request leaves it working, as before. */
  c.fire({ type: 'turnStart', turnId: 't3', at: 5 });
  c.fire(edit('p3', '/w/gamma.txt'));
  c.fire({ type: 'permissionSettled', requestId: 'p3', decision: 'allowOnce' });
  assert.equal(row().activity, 'working');
});

test('another engine\'s requests end with their turn, as before', async () => {
  const { c, row } = await opened('opencode');
  c.fire({ type: 'turnStart', turnId: 't1', at: 1 });
  c.fire(edit('p4', '/w/alpha.txt'));
  assert.equal(row().activity, 'waiting');
  c.fire({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 2 });
  assert.deepEqual([row().activity, row().waitingFor], ['stopped', undefined]);
  c.fire({ type: 'turnStart', turnId: 't2', at: 3 });
  assert.equal(row().activity, 'working', 'the next turn does not wait on it');
});
