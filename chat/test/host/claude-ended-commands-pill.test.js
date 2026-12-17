// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The pill of a Claude Code conversation once the commands it left in the background have ended, as Claude Code's panel
 * draws it: the panel's pill counts the subagents the conversation ran, finished ones too, and the background tasks that
 * still run, so with only commands that ended there is no pill and no map; with a subagent that ended as well, the pill
 * says "Agents" and its map lists the subagent and none of the commands. Ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSessionManager } = require('../../src/host/session-manager');
const { mapOf, NO_MAP } = require('../../src/host/agent-map');
const MX = require('../../media/agent-map-detail.js');

const A = '3f2b6c1e-0000-4000-8000-0000000000f7';
const T = 1700000000000;

async function open() {
  let fire = null;
  const manager = createSessionManager({
    info: async (id) => ({ id, cwd: '/work/folder', status: 'idle' }),
    makeConversation: async ({ id }) => ({ id, engine: 'claude', on(fn) { fire = fn; return { dispose() {} }; }, send: () => Promise.resolve(), abort() {}, dispose() {} }),
    now: () => T + 100000,
  });
  await manager.open(A);
  return { manager, fire: (ev) => fire(ev) };
}
const command = (id, status, at) => ({ type: 'background', id, kind: 'shell', title: 'Sleep for 12 seconds', command: 'sleep 12', status, at, ...(status === 'done' ? { outcome: 'completed' } : {}) });

test('with only commands that ended in the background there is no map, and so no pill', async () => {
  const { manager, fire } = await open();
  fire({ type: 'turnStart', turnId: 't1', at: T });
  fire(command('toolu_c1', 'running', T + 10));
  fire({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T + 100 });
  const running = mapOf(manager.snapshot(A), null);
  assert.equal(MX.pillWords(running, 0, 0), '1 task', 'while it runs the pill counts it');
  fire(command('toolu_c1', 'done', T + 12010));
  const m = mapOf(manager.snapshot(A), null);
  assert.equal(m, NO_MAP, 'once it ended the conversation has no map');
  assert.equal(MX.pillWords(m, 0, 0), '', 'and the pill has no words');
});

test('with a subagent that ended as well, the pill says Agents and the map lists the subagent, not the commands', async () => {
  const { manager, fire } = await open();
  fire({ type: 'turnStart', turnId: 't1', at: T });
  fire({ type: 'subagent', childId: 'toolu_s1', title: 'List expense files', status: 'running', toolId: 'toolu_s1', startedAt: T + 10, at: T + 10 });
  fire({ type: 'subagent', childId: 'toolu_s1', title: 'List expense files', status: 'done', toolId: 'toolu_s1', at: T + 5000 });
  fire(command('toolu_c2', 'running', T + 6000));
  fire({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T + 6100 });
  fire(command('toolu_c2', 'done', T + 18000));
  const m = mapOf(manager.snapshot(A), null);
  assert.equal(m.shown, true);
  assert.equal(MX.pillWords(m, 0, 0), 'Agents');
  assert.deepEqual([m.subagents.map((x) => [x.title, x.ended]), m.background], [[['List expense files', true]], []]);
});
