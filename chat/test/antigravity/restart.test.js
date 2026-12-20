// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Antigravity engine's agy process (src/antigravity/index.js), as the OpenCode engine keeps its own: one that exits
 * while conversations are open here starts again on its own, the wait doubling after each start that did not last; one
 * with no conversation open stops after idleStopMs; and in the conversation host it keeps a checkpoint with its runner,
 * from which a later host takes agy on (adopt()) and goes on with the same process. The stand-in agy
 * (test/fake-agy.js) runs in this process; ids are made up.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createAntigravity } = require('../../src/antigravity');
const { CWD, setup, until, fakeChild, record, types } = require('./helpers');

const waits = (lines) => lines.map((l) => /starting it again in (\d+) ms/.exec(l)).filter(Boolean).map((m) => Number(m[1]));

test('agy that exits while a conversation is open starts again on its own, and the next message goes to it', async (t) => {
  const { ag, agents } = setup(t);
  const conv = await ag.createSession(CWD);
  agents[0].exit(143);
  await until(() => agents.length === 2 && agents[1].initialized(), 'agy started again');
  assert.equal(conv.status, 'idle');
  const end = await conv.send('hello');
  assert.equal(end.reason, 'endTurn');
  assert.equal(agents.length, 2);
  assert.equal(agents[1].sent('session/prompt').length, 1);
});

test('a turn whose agy exits ends with an error, and the wait before the next start doubles while starts do not last', async (t) => {
  const clock = 1000;
  const { ag, agents, lines } = setup(t, { plans: [{}, { exitAfterInit: true }], restartMostMs: 40, stableMs: 60000, now: () => clock });
  const conv = await ag.createSession(CWD);
  const ending = conv.send('hold on');
  await until(() => agents[0].sent('session/prompt').length === 1, 'the prompt sent');
  agents[0].exit(143);
  const end = await ending;
  assert.equal(end.reason, 'error');
  assert.match(end.error.message, /Antigravity exited/);
  await until(() => waits(lines).length >= 6, 'six restarts');
  assert.deepEqual(waits(lines).slice(0, 6), [5, 10, 20, 40, 40, 40]);
});

test('agy with no conversation open stops once idleStopMs has gone by, and not while one is open', async (t) => {
  const { ag, agents } = setup(t, { idleStopMs: 30 });
  const conv = await ag.createSession(CWD);
  await ag.listSessions();
  assert.equal(agents[0].child.exitCode, null);
  conv.dispose();
  await until(() => agents[0].child.signalCode || agents[0].child.exitCode !== null, 'agy stopped');
  assert.equal(agents.length, 1, 'not started again');
});

test('listing the conversations, as each window does about once a minute, neither keeps agy with no conversation open from stopping nor starts it again', async (t) => {
  const { ag, agents } = setup(t, { idleStopMs: 40 });
  const conv = await ag.createSession(CWD);
  const id = conv.id;
  conv.dispose();
  const gone = () => agents[0].child.signalCode !== null || agents[0].child.exitCode !== null;
  /* A listing every few milliseconds, far more often than idleStopMs: each used to put the stop off again. */
  let listings = 0;
  while (!gone() && listings < 400) {
    await ag.listSessions({ cwd: CWD });
    listings += 1;
    await new Promise((r) => setTimeout(r, 5));
  }
  assert.equal(gone(), true, `agy stopped while the conversations were listed ${listings} times`);
  const rows = await ag.listSessions({ cwd: CWD });
  assert.equal(agents.length, 1, 'a listing after the stop does not start agy again');
  assert.deepEqual(rows.map((r) => r.id), [id], 'it answers with what the last listing of the folder returned');
  const again = await ag.openSession(id, { cwd: CWD });
  assert.equal(agents.length, 2, 'opening a conversation starts agy');
  again.dispose();
});

test('in the conversation host the engine keeps a checkpoint with its runner, and suspend() leaves agy running', async (t) => {
  const kept = [];
  let detached = 0;
  const store = new Map();
  const runners = [];
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-agy-host-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const host = createAntigravity({
    root, home: root, channels: () => [{ name: 'Antigravity', program: '', args: [], env: {} }], baseEnv: () => ({}), idleStopMs: 0, log: () => {},
    findAgy: () => ({ path: '/fake/bin/agy', version: { major: 1, minor: 5, patch: 32, text: '1.5.32' } }),
    startAcp: () => {
      const a = fakeChild(runners.length + 1, {}, store);
      a.child.checkpoint = (state) => kept.push(state);
      a.child.detach = () => { detached += 1; };
      runners.push(a);
      return { child: a.child, stderrTail: () => '' };
    },
  });
  const conv = await host.createSession(CWD);
  await conv.send('hello');
  const last = kept[kept.length - 1];
  assert.equal(last.engine, 'antigravity');
  assert.equal(last.format, 1);
  assert.deepEqual(Object.keys(last.sessions), [conv.id]);
  assert.equal(last.sessions[conv.id].cwd, CWD);
  assert.equal(last.info.agent.name, 'Antigravity ACP Server');
  await host.suspend();
  assert.equal(detached, 1);
  assert.equal(runners[0].child.exitCode, null, 'agy goes on for the next host');
  assert.equal(runners.length, 1);

  /* The next host takes the same agy on from that checkpoint. */
  const later = createAntigravity({
    root, home: root, channels: () => [{ name: 'Antigravity', program: '', args: [], env: {} }], baseEnv: () => ({}), idleStopMs: 0, log: () => {},
    findAgy: () => { throw new Error('a host that took agy on starts none'); },
    startAcp: () => { throw new Error('a host that took agy on starts none'); },
  });
  t.after(() => later.dispose());
  const runner = runners[0].child;
  runner.kept = kept[kept.length - 1];
  let followed = null;
  runner.follow = (from) => { followed = from; };
  runner.stop = () => runners[0].exit(143);
  const other = fakeChild(99, {}, new Map());
  other.child.kept = { ...runner.kept, engine: 'opencode' };
  let stopped = 0;
  other.child.stop = () => { stopped += 1; other.exit(143); };
  const taken = await later.adopt([other.child, runner]);
  assert.equal(stopped, 1, "another engine's runner is stopped");
  assert.deepEqual(taken.conversations.map((c) => [c.conv.id, c.replaysTurn]), [[conv.id, '']]);
  taken.start();
  assert.equal(typeof followed, 'number');
  const again = taken.conversations[0].conv;
  const events = record(again);
  const end = await again.send('hello again');
  assert.equal(end.reason, 'endTurn');
  assert.deepEqual(types(events).filter((x) => x === 'text'), ['text']);
  assert.equal(runners[0].sent('session/prompt').length, 2, 'the same agy took the message');
  assert.equal(runners[0].sent('session/resume').length + runners[0].sent('session/load').length, 0, 'it has the conversation loaded already');
});
