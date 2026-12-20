// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn that a supervisor's message for the user started, the user typing nothing in it: still the user's turn
   (lastTurnByUser), and marked lastTurnBySupervisor from the turn's owner to the conversation a source lists, so that
   the notifications leave its reply out (src/attention.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

fake.install(fake.create().vscode);
const { createTurnOwner } = require('../../src/host/turn-owner');
const { createSessionManager } = require('../../src/host/session-manager');
const { hostConversations } = require('../../src/host/host-states');
const { readStates } = require('../../../src/agent-host/state');
const engineSource = require('../../src/host/engine-source');
const towerSource = require('../../src/host/agenttower-source');
const line = require('../../src/shared/message-line');

const relayed = 'Sent by the supervisor "Lead" (0a1b2c3d-0000-4000-8000-000000000001) for the user:\nRun the checks again.';
const peer = line.compose({ title: 'Peer', sourceId: 'codex', sessionId: '019a2b3c-0000-7000-8000-0000000c0de2', text: 'hello' });
const run = (o, events) => { for (const ev of events) o.event(ev); return [o.byUser(), o.bySupervisor()]; };

test("a turn a supervisor's message for the user started is the user's and the supervisor's; one the user also typed in is not the supervisor's", () => {
  const o = createTurnOwner();
  assert.deepEqual(run(o, [{ type: 'turnStart' }, { type: 'userMessage', text: relayed }, { type: 'turnEnd' }]), [true, true]);
  assert.deepEqual(run(o, [{ type: 'turnStart' }, { type: 'userMessage', text: 'mine' }, { type: 'turnEnd' }]), [true, false], 'the next turn the user starts');
  assert.deepEqual(run(o, [{ type: 'turnStart' }, { type: 'userMessage', text: relayed }, { type: 'userMessage', text: 'and this' }, { type: 'turnEnd' }]), [true, false]);
  assert.deepEqual(run(o, [{ type: 'userMessage', text: relayed }, { type: 'turnStart' }, { type: 'turnEnd' }]), [true, true], 'sent before its turnStart, as Codex sends it');
  assert.deepEqual(run(o, [{ type: 'turnStart' }, { type: 'userMessage', text: peer }, { type: 'turnEnd' }]), [false, false], "another conversation's message");
  assert.deepEqual(run(o, [{ type: 'turnStart' }, { type: 'turnEnd' }]), [true, false], 'a turn with no message');
  o.event({ type: 'turnStart' }); o.event({ type: 'userMessage', text: relayed }); o.answered(); o.event({ type: 'turnEnd' });
  assert.deepEqual([o.byUser(), o.bySupervisor()], [true, false], 'one in which the user answered a question card');
});

test("a chat page's snapshot has lastTurnBySupervisor after such a turn, and none after the user's own", async () => {
  const A = '3f2b6c1e-0000-4000-8000-00000000000a';
  const made = [];
  const manager = createSessionManager({
    info: async (id) => ({ id, cwd: '/work/folder', status: 'idle' }),
    makeConversation: async ({ id }) => {
      const listeners = new Set();
      const c = { id, on(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; }, fire(ev) { for (const fn of [...listeners]) fn(ev); },
        send: () => Promise.resolve(), abort() {}, dispose() {} };
      made.push(c);
      return c;
    },
    isLooking: () => false, now: () => 5000,
  });
  await manager.open(A);
  const c = made[0];
  c.fire({ type: 'turnStart', turnId: 't1', at: 10 });
  c.fire({ type: 'userMessage', text: relayed, at: 11 });
  c.fire({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 20 });
  const snap = manager.snapshot(A);
  assert.deepEqual([snap.lastTurnBySupervisor, 'lastTurnByUser' in snap], [true, false]);
  assert.equal(engineSource.toConversation(snap).lastTurnBySupervisor, true, 'and the conversation a chat page source lists from it');
  assert.equal(towerSource.toConversation(snap).lastTurnBySupervisor, true, 'and the one the Agent Tower source lists');
  c.fire({ type: 'turnStart', turnId: 't2', at: 30 });
  c.fire({ type: 'userMessage', text: 'Mine.', at: 31 });
  c.fire({ type: 'turnEnd', turnId: 't2', reason: 'endTurn', at: 40 });
  assert.equal('lastTurnBySupervisor' in manager.snapshot(A), false);
  assert.equal('lastTurnBySupervisor' in engineSource.toConversation(manager.snapshot(A)), false);
});

test("the conversation host's state keeps lastTurnBySupervisor for a conversation it runs", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-tbs-'));
  fs.mkdirSync(path.join(dir, 'now'));
  fs.writeFileSync(path.join(dir, 'now', 'state.json'), JSON.stringify({ format: 1, instanceId: 'i22', pid: 22, startedAt: 200, at: 200, conversations: {
    'codex:t1': { engine: 'codex', id: 't1', state: 'stopped', lastReplyAt: 500, lastTurnBySupervisor: true },
    'codex:t2': { engine: 'codex', id: 't2', state: 'stopped', lastReplyAt: 600 },
  } }));
  assert.deepEqual(hostConversations({ instancesDir: dir, engine: 'codex', readStates, alive: (pid) => pid === 22 }),
    [{ id: 't1', state: 'stopped', lastReplyAt: 500, lastTurnBySupervisor: true }, { id: 't2', state: 'stopped', lastReplyAt: 600 }]);
});
