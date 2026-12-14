// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { hostConversations } = require('../../src/host/host-states');
const { readStates } = require('../../../src/agent-host/state');

function instances(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-hs-'));
  for (const [id, state] of Object.entries(files)) {
    fs.mkdirSync(path.join(dir, id));
    fs.writeFileSync(path.join(dir, id, 'state.json'), typeof state === 'string' ? state : JSON.stringify(state));
  }
  return dir;
}

const state = (pid, startedAt, conversations) => ({ format: 1, instanceId: `i${pid}`, pid, startedAt, at: startedAt, conversations });

test("the newest running instance's conversations of the engine asked for", () => {
  const dir = instances({
    old: state(11, 100, { 'opencode:ses_old': { engine: 'opencode', id: 'ses_old', state: 'working' } }),
    now: state(22, 200, {
      'opencode:ses_a': { engine: 'opencode', id: 'ses_a', state: 'working', title: 'A' },
      'opencode:ses_q': { engine: 'opencode', id: 'ses_q', state: 'waiting', waitingFor: { kind: 'question', tool: '' } },
      'claude:c1': { engine: 'claude', id: 'c1', state: 'working' },
    }),
    gone: state(33, 300, { 'opencode:ses_gone': { engine: 'opencode', id: 'ses_gone', state: 'working' } }),
  });
  const alive = (pid) => pid === 11 || pid === 22;
  assert.deepEqual(hostConversations({ instancesDir: dir, engine: 'opencode', readStates, alive }),
    [{ id: 'ses_a', state: 'working' }, { id: 'ses_q', state: 'waiting', waitingFor: { kind: 'question', tool: '' } }]);
  assert.equal(hostConversations({ instancesDir: dir, engine: '', readStates, alive }).length, 3, 'every engine without one asked for');
});

test('no running instance, a missing folder, a broken file or a failing reader give none', () => {
  const dir = instances({ a: state(5, 100, { 'opencode:s': { engine: 'opencode', id: 's', state: 'working' } }), b: '{not json' });
  assert.deepEqual(hostConversations({ instancesDir: dir, engine: 'opencode', readStates, alive: () => false }), []);
  assert.deepEqual(hostConversations({ instancesDir: path.join(dir, 'none'), engine: 'opencode', readStates, alive: () => true }), []);
  assert.deepEqual(hostConversations({ instancesDir: dir, engine: 'opencode', readStates: () => { throw new Error('x'); }, alive: () => true }), []);
  const odd = instances({ c: state(7, 1, { x: null, y: { engine: 'opencode', id: '' }, z: { engine: 'opencode', id: 'ok', state: 'stopped' } }) });
  assert.deepEqual(hostConversations({ instancesDir: odd, engine: 'opencode', readStates, alive: () => true }), [{ id: 'ok', state: 'stopped' }]);
});
