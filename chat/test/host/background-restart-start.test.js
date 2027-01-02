// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Restart Background Process while no background process runs (chat/src/host/background.js restartBackground): as when
 * the user stopped the background conversations, it starts one as opening a conversation does (its `start`, which
 * chat/index.js gives it while conversations run in the background) and says so; one that does not come up is said so
 * too; with no way to start one, it says none runs, as before. A background process that runs is restarted as before,
 * and nothing is started beside it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const background = require('../../src/host/background');

const noHost = (sent) => async (m) => { sent.push(m); return null; };

test('with no background process, Restart Background Process starts one and says so', async () => {
  const sent = [], told = [];
  let started = 0;
  const done = await background.restartBackground({ confirm: async () => true, tell: (t) => told.push(t), askHost: noHost(sent), start: async () => { started++; return true; } });
  assert.deepEqual([done, started, sent, told], [true, 1, ['conversations'], ['Started the background process.']]);
});

test('one that does not come up is said so, and nothing else is asked', async () => {
  const sent = [], told = [];
  const done = await background.restartBackground({ confirm: async () => true, tell: (t) => told.push(t), askHost: noHost(sent), start: async () => false });
  assert.deepEqual([done, sent, told], [false, ['conversations'], ['The background process did not start. Open a conversation to start it.']]);
  const failed = [];
  assert.equal(await background.restartBackground({ confirm: async () => true, tell: (t) => failed.push(t), askHost: noHost([]), start: async () => { throw new Error('no entry'); } }), false);
  assert.deepEqual(failed, ['The background process did not start. Open a conversation to start it.'], 'nor does one whose start fails');
});

test('with no way to start one, it says that none runs, as before', async () => {
  const told = [];
  assert.equal(await background.restartBackground({ confirm: async () => true, tell: (t) => told.push(t), askHost: noHost([]) }), false);
  assert.deepEqual(told, ['No background process runs. One starts when a conversation needs it.']);
});

test('a background process that runs is restarted, and none is started beside it', async () => {
  const sent = [], told = [];
  let started = 0;
  const askHost = async (m) => { sent.push(m); return m === 'conversations' ? [] : {}; };
  assert.equal(await background.restartBackground({ confirm: async () => true, tell: (t) => told.push(t), askHost, start: async () => { started++; return true; } }), true);
  assert.deepEqual([sent, started], [['conversations', 'yield'], 0]);
});
