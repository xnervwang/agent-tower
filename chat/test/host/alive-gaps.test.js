// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Differences from Codex Plus and Claude Code Plus in what the window reports and refuses for conversations of any agent:
 * the reason a conversation waits (src/host/session-manager.js) for an MCP server's url request and an approval
 * question that names no tool.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSessionManager } = require('../../src/host/session-manager');
const { predicate } = require('../../../src/wait-reason');

const A = '01a20000-0000-7000-8000-0000dddd0001';

function fakeConversation() {
  const listeners = new Set();
  return { on(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; }, fire(ev) { for (const fn of [...listeners]) fn(ev); }, send() { return Promise.resolve(); }, abort() {}, dispose() {} };
}
async function opened() {
  const made = [];
  const manager = createSessionManager({ info: async (id) => ({ id, cwd: '/w', status: 'idle' }), makeConversation: async () => { const c = fakeConversation(); made.push(c); return c; }, now: () => 5000 });
  await manager.open(A);
  return { manager, conv: made[0] };
}

test("an MCP server's request to open a page waits for the user to choose, as Codex Plus reports it", async () => {
  const { manager, conv } = await opened();
  conv.fire({ type: 'permission', requestId: 'r1', request: { url: 'https://example.com/login', tool: 'github', title: 'Action required' } });
  assert.deepEqual(manager.snapshot(A).waitingFor, { kind: 'choice' });
  assert.equal(predicate(manager.snapshot(A).waitingFor), 'is waiting for you to choose');
});

test('an approval question that names no tool waits for approval of no named tool, not of "mcp"', async () => {
  const { manager, conv } = await opened();
  conv.fire({ type: 'question', requestId: 'q1', approval: {}, questions: [] });
  assert.deepEqual(manager.snapshot(A).waitingFor, { kind: 'permission' });
  assert.equal(predicate(manager.snapshot(A).waitingFor), 'is waiting for your approval');
  conv.fire({ type: 'question', requestId: 'q2', approval: { tool: 'mcp__docs__search' }, questions: [] });
  assert.deepEqual(manager.snapshot(A).waitingFor, { kind: 'permission', tool: 'mcp__docs__search' });
});
