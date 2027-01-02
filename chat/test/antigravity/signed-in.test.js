// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Antigravity engine's answer to whether agy is signed in on a channel, for Sign In to an Agent
 * (src/antigravity/index.js signedIn): `agy login --status` run with the program, arguments and environment of the
 * channel of that name, signed in when it exits 0. The stand-in agy (test/fake-agy.js) is started as a program of its
 * own: `node test/fake-agy.js`. Asking starts no `agy acp`.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 30000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EngineError } = require('../../../src/engines/contract');
const { createEngine } = require('../../../src/engines/antigravity');
const { V, setup } = require('./helpers');

const FAKE = path.join(__dirname, '..', '..', '..', 'test', 'fake-agy.js');

/* An engine whose channels run the stand-in through node: `First` with `env`, then `Signed out`, which is not signed in. */
const onNode = (t, { env = {}, ...opts } = {}) => setup(t, {
  channels: [{ name: 'First', program: process.execPath, args: [FAKE], env }, { name: 'Signed out', program: process.execPath, args: [FAKE], env: { FAKE_AGY_SIGNED_IN: '0' } }],
  findAgy: () => ({ path: process.execPath, version: V }),
  ...opts,
});

test("it runs the named channel's agy with `login --status`, signed in when that exits 0", async (t) => {
  const { ag, agents } = onNode(t);
  assert.deepEqual(await ag.signedIn('First'), { signedIn: true, command: `${process.execPath} ${FAKE} login --status`, failed: '', account: 'tester@example.com' },
    'with the account its output names');
  assert.deepEqual(await ag.signedIn('Signed out'), { signedIn: false, command: `${process.execPath} ${FAKE} login --status`, failed: 'exited with code 1', account: '' },
    "the other channel's environment reached it");
  assert.equal(agents.length, 0, 'no agy acp is started for it');
});

test('a channel of no such name, or a run that does not end, is not taken for signed in', async (t) => {
  const { ag } = onNode(t, { env: { FAKE_AGY_LOGIN: 'hang' }, loginStatusMs: 300 });
  assert.deepEqual(await ag.signedIn('Nowhere'), { signedIn: false, command: '', failed: 'there is no channel named "Nowhere" here', account: '' });
  assert.deepEqual(await ag.signedIn('First'), { signedIn: false, command: `${process.execPath} ${FAKE} login --status`, failed: 'did not finish within 0.3 seconds', account: '' });
});

test('a program that cannot be started is not taken for signed in', async (t) => {
  const { ag } = onNode(t, { findAgy: () => ({ path: path.join(os.tmpdir(), 'agent-tower-no-such-agy-0'), version: V }) });
  const got = await ag.signedIn('First');
  assert.equal(got.signedIn, false);
  assert.match(got.failed, /^could not be started: /);
});

test('without an agy to run it rejects with the reason the engine gives, and starts nothing', async (t) => {
  const why = 'Antigravity is not installed: no agy program on PATH, in ~/.local/bin or in ~/.gemini/bin.';
  const { ag, agents } = setup(t, { findAgy: () => { throw new EngineError('notFound', why); } });
  await assert.rejects(ag.signedIn('Antigravity'), (e) => e.code === 'notFound' && e.message === why);
  assert.equal(agents.length, 0);
});

test('a window reaches it through the conversation host, as one of the engine\'s remote calls', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-agy-signed-in-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const engine = createEngine({
    channels: () => [{ name: 'Fake', program: process.execPath, args: [FAKE], env: {} }],
    onDidChangeChannels: () => ({ dispose() {} }),
    dataDir: path.join(dir, 'data'), env: { PATH: '' }, home: dir,
  });
  t.after(() => engine.dispose());
  assert.ok(engine.remoteCalls.includes('signedIn'));
  assert.equal((await engine.signedIn('Fake')).signedIn, true);
});
