// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { hostConversations, watchHost } = require('../../src/host/host-states');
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

test('the time of the last reply comes along when the host gives one', () => {
  const dir = instances({ a: state(8, 1, { 'opencode:r': { engine: 'opencode', id: 'r', state: 'stopped', lastReplyAt: 1234 }, 'opencode:n': { engine: 'opencode', id: 'n', state: 'working', lastReplyAt: 0 } }) });
  assert.deepEqual(hostConversations({ instancesDir: dir, engine: 'opencode', readStates, alive: () => true }), [{ id: 'r', state: 'stopped', lastReplyAt: 1234 }, { id: 'n', state: 'working' }]);
});

test('no running instance, a missing folder, a broken file or a failing reader give none', () => {
  const dir = instances({ a: state(5, 100, { 'opencode:s': { engine: 'opencode', id: 's', state: 'working' } }), b: '{not json' });
  assert.deepEqual(hostConversations({ instancesDir: dir, engine: 'opencode', readStates, alive: () => false }), []);
  assert.deepEqual(hostConversations({ instancesDir: path.join(dir, 'none'), engine: 'opencode', readStates, alive: () => true }), []);
  assert.deepEqual(hostConversations({ instancesDir: dir, engine: 'opencode', readStates: () => { throw new Error('x'); }, alive: () => true }), []);
  const odd = instances({ c: state(7, 1, { x: null, y: { engine: 'opencode', id: '' }, z: { engine: 'opencode', id: 'ok', state: 'stopped' } }) });
  assert.deepEqual(hostConversations({ instancesDir: odd, engine: 'opencode', readStates, alive: () => true }), [{ id: 'ok', state: 'stopped' }]);
});

test('the watcher tells a change of what the conversations do or of the windows attached, and nothing else', () => {
  let file = { a: state(9, 1, { 'claude:c1': { engine: 'claude', id: 'c1', state: 'working', attached: 1, title: 'T', lastActiveAt: 1 } }) };
  const ticks = [];
  let stopped = null;
  const told = [];
  const w = watchHost({ instancesDir: '/x', readStates: () => Object.values(file), alive: () => true, everyMs: 2000, onChange: () => told.push(1),
    setInterval: (fn, ms) => { ticks.push([fn, ms]); return 7; }, clearInterval: (t) => { stopped = t; } });
  const tick = () => ticks[0][0]();
  assert.equal(ticks[0][1], 2000);
  tick();
  assert.equal(told.length, 0, 'nothing changed');
  file.a.conversations['claude:c1'].title = 'Renamed';
  file.a.conversations['claude:c1'].lastActiveAt = 5;
  tick();
  assert.equal(told.length, 0, 'a title or a time is not a change of what it does');
  file.a.conversations['claude:c1'].attached = 0;
  tick();
  assert.equal(told.length, 1, 'its tab closed: no window is attached');
  file.a.conversations['claude:c1'].state = 'stopped';
  tick();
  tick();
  assert.equal(told.length, 2, 'its turn ended, told once');
  file = {};
  tick();
  assert.equal(told.length, 3, 'the host went');
  w.dispose();
  assert.equal(stopped, 7);
});

test('a watcher whose reader throws keeps quiet until it reads again', () => {
  let fail = true;
  const ticks = [];
  const told = [];
  watchHost({ instancesDir: '/x', readStates: () => { if (fail) throw new Error('busy'); return [state(4, 1, {})]; }, alive: () => true, onChange: () => told.push(1),
    setInterval: (fn) => { ticks.push(fn); return 1; }, clearInterval: () => {} });
  ticks[0]();
  assert.equal(told.length, 0);
  fail = false;
  ticks[0]();
  assert.equal(told.length, 1, 'a host it can read again is a change');
});

test("a conversation whose last turn was not the user's keeps lastTurnByUser false; one whose last turn was has none", () => {
  const dir = instances({
    now: state(22, 200, {
      'codex:t1': { engine: 'codex', id: 't1', state: 'stopped', lastReplyAt: 500, lastTurnByUser: false },
      'codex:t2': { engine: 'codex', id: 't2', state: 'stopped', lastReplyAt: 600 },
    }),
  });
  assert.deepEqual(hostConversations({ instancesDir: dir, engine: 'codex', readStates, alive: (pid) => pid === 22 }),
    [{ id: 't1', state: 'stopped', lastReplyAt: 500, lastTurnByUser: false }, { id: 't2', state: 'stopped', lastReplyAt: 600 }]);
});
