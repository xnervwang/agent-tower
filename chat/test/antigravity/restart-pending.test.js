// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A channel change that comes while an Antigravity turn runs: agy starts again on it once the turn is over, and
 * restartState() says meanwhile that it waits, onDidChangeRestart() telling each change, so that the windows can say so.
 * The channel changed back to the way the running agy was started drops the wait; a restart asked while the channel is
 * as it was (after a sign-in) is not one to tell of. restartNow() stops the running turn and starts agy again at once on
 * the channel as it is. The stand-in agy (test/fake-agy.js) runs in this process; ids are made up.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const { CWD, setup, until } = require('./helpers');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* A conversation whose turn holds until it is cancelled, on a channel with FAKE_AGY_MARK=one. */
async function holding(t) {
  const s = setup(t, { env: { FAKE_AGY_MARK: 'one' } });
  const states = [];
  s.ag.onDidChangeRestart((st) => states.push(st.pending));
  const conv = await s.ag.createSession(CWD);
  const turn = conv.send('hold on');
  await until(() => s.agents[0].sent('session/prompt').length === 1, 'the prompt sent');
  return { ...s, conv, turn, states, mark: (v) => { s.channels[0].env = { FAKE_AGY_MARK: v }; } };
}

test('a channel changed while a turn runs and then changed back: agy waits, says so, and then goes on', async (t) => {
  const { ag, agents, conv, states, mark } = await holding(t);
  mark('two');
  const r = ag.restart();
  assert.deepEqual(ag.restartState(), { pending: true });
  mark('one');
  await ag.restart();
  await r;
  assert.deepEqual(ag.restartState(), { pending: false });
  assert.deepEqual(states, [true, false]);
  conv.abort();
  await sleep(50);
  assert.equal(agents.length, 1);
  assert.equal(agents[0].child.exitCode, null, 'the agy started on that channel goes on');
});

test('a restart asked while the channel is as it was waits for the turn without being told of', async (t) => {
  const { ag, agents, conv, states } = await holding(t);
  const r = ag.restart();
  assert.deepEqual(ag.restartState(), { pending: false });
  conv.abort();
  await r;
  await until(() => agents[0].child.exitCode !== null || agents[0].child.signalCode, 'agy stopped after the turn');
  assert.deepEqual(states, []);
});

test('restartNow() stops the running turn and starts agy again at once on the new channel', async (t) => {
  const { ag, agents, turn, mark } = await holding(t);
  mark('two');
  ag.restart();
  assert.equal(ag.restartState().pending, true);
  assert.equal(await ag.restartNow(), true);
  const end = await turn;
  assert.notEqual(end && end.reason, 'endTurn', 'the turn is cut off');
  assert.equal(agents.length, 2, 'agy runs again before any message');
  assert.equal(agents[1].launch.env.FAKE_AGY_MARK, 'two');
  assert.deepEqual(ag.restartState(), { pending: false });
  assert.equal(await ag.restartNow(), false, 'with nothing waiting it does nothing');
});
