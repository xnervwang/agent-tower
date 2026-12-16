// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Asks for OpenCode's folders (dataPaths) made while `opencode debug paths` runs share that one run, and a run that
 * fails is not kept.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const opencode = require('../../src/opencode');

const V2 = { major: 2, minor: 4, patch: 1, text: '2.4.1' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, what) {
  for (let i = 0; i < 500; i++) { if (cond()) return; await sleep(10); }
  throw new Error(`timed out waiting for ${what}`);
}

function setup(t, { execFile }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-data-paths-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const oc = opencode.createOpenCode({ root, findOpenCode: () => ({ path: '/fake/bin/opencode', version: V2 }), startAcp: () => { throw new Error('no acp here'); },
    idleStopMs: 0, baseEnv: () => ({ PATH: '/usr/bin' }), execFile, isAlive: () => false });
  t.after(() => oc.dispose());
  return { oc };
}

test('asks for OpenCode\'s folders made while one is read share that reading', async (t) => {
  const calls = [];
  let answer = null;
  const { oc } = setup(t, { execFile: (f, a, o, cb) => { calls.push(a); answer = () => cb(null, 'data   /work/xdg/data/opencode\ndb     /work/xdg/data/opencode/opencode.db\n', ''); } });
  const one = oc.dataPaths();
  const two = oc.dataPaths();
  await until(() => answer, 'the reading');
  answer();
  const [a, b] = await Promise.all([one, two]);
  assert.equal(calls.length, 1, 'one `opencode debug paths`');
  assert.equal(a.db, '/work/xdg/data/opencode/opencode.db');
  assert.deepEqual(a, b);
  a.db = 'changed';
  assert.equal((await oc.dataPaths()).db, '/work/xdg/data/opencode/opencode.db', 'each ask gets its own copy');
  assert.equal(calls.length, 1);
});

test('a reading of the folders that fails is not kept', async (t) => {
  let n = 0;
  const { oc } = setup(t, { execFile: (f, a, o, cb) => { n += 1; if (n === 1) cb(new Error('busy'), '', 'busy'); else cb(null, 'data   /d\n', ''); } });
  await assert.rejects(oc.dataPaths());
  assert.equal((await oc.dataPaths()).data, '/d');
  assert.equal(n, 2);
});
