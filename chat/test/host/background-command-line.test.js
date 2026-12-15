// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code background command is named by its call's description, and its `background` events carry the command
 * it runs: the session manager keeps that command, the agent map gives it to the page as `commandLine`, and the
 * command's card has it on its hover.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createSessionManager } = require('../../src/host/session-manager');
const { mapOf } = require('../../src/host/agent-map');

const A = '3f2b6c1e-0000-4000-8000-00000000000a';
const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

function fakeConversation() {
  const listeners = new Set();
  return { on(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; }, fire(ev) { for (const fn of [...listeners]) fn(ev); }, send: async () => {}, abort() {}, dispose() {} };
}

test("a background command's command line goes with it to the agent map, and none when the engine gives none", async () => {
  const made = [];
  const manager = createSessionManager({ info: async (id) => ({ id, cwd: '/w', status: 'idle' }),
    makeConversation: async () => { const c = fakeConversation(); made.push(c); return c; }, isLooking: () => false, now: () => 5000 });
  await manager.open(A);
  const c = made[0];
  c.fire({ type: 'turnStart', turnId: 't1', at: 100 });
  c.fire({ type: 'background', id: 'tu1', kind: 'shell', title: 'Run the whole unit check suite', status: 'running', taskId: 'b1', command: 'node test/check.js > check.log 2>&1', at: 110 });
  c.fire({ type: 'background', id: 'tu2', kind: 'shell', title: 'sleep 600', status: 'running', at: 111 });
  const bg = manager.snapshot(A).background;
  assert.deepEqual(bg.map((b) => [b.id, b.title, b.command]), [['tu1', 'Run the whole unit check suite', 'node test/check.js > check.log 2>&1'], ['tu2', 'sleep 600', undefined]]);
  const map = mapOf(manager.snapshot(A), [], { signals: false, engine: false });
  assert.deepEqual(map.background.map((e) => [e.command, e.commandLine]), [['Run the whole unit check suite', 'node test/check.js > check.log 2>&1'], ['sleep 600', undefined]]);
  manager.close(A);
});

test("the command's card has its command line on its hover", () => {
  assert.match(PAGE, /const notes = \[cutTo\(e\.kind === 'command' && e\.commandLine \? String\(e\.commandLine\) : cmd, CMD_HOVER\)\];/);
});
