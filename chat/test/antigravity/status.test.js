// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Antigravity engine's lines for Show Status (src/antigravity/index.js statusRows(), read by src/engine-status.js):
 * the agy a channel would run, whether one runs in this window, and whether agy asked for a sign-in. Asking starts no
 * agy. The stand-in agy (test/fake-agy.js) runs in this process.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const { EngineError } = require('../../../src/engines/contract');
const { CWD, setup } = require('./helpers');

test('the lines name the agy a channel would run and that none runs, and asking starts none', async (t) => {
  const { ag, agents } = setup(t);
  assert.deepEqual(ag.statusRows(), ['Antigravity program: /fake/bin/agy, version 1.5.32', 'Antigravity agy acp: not running in this window']);
  assert.equal(agents.length, 0);
  await ag.start();
  assert.deepEqual(ag.statusRows()[1], `Antigravity agy acp: running as process ${agents[0].child.pid}, channel Antigravity`);
});

test('they say when agy asked for a sign-in, and when no agy is found', async (t) => {
  const { ag } = setup(t, { env: { FAKE_AGY_SIGNED_IN: '0' } });
  await assert.rejects(ag.listSessions({ cwd: CWD }), (e) => e.code === 'auth');
  assert.equal(ag.statusRows()[2], 'Antigravity sign-in: agy asks for one; run Sign In to Claude Code or Codex and pick Antigravity');
  const none = setup(t, { findAgy: () => { throw new EngineError('notFound', 'Antigravity is not installed: no agy program on PATH.'); } });
  assert.deepEqual(none.ag.statusRows(), ['Antigravity program: Antigravity is not installed: no agy program on PATH.', 'Antigravity agy acp: not running in this window']);
});
