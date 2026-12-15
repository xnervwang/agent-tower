// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What a Codex conversation gives its chat tab's agent map (src/host/codex-map.js), with stand-ins for the conversation
   and the engine shaped like src/engines/codex/background.js, goals.js and wakeup.js give them. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { codexMap, GOAL_METHODS } = require('../../src/host/codex-map');

const THREAD = '01a27100-0000-7000-8000-00000000abcd';
const OTHER = '01a27100-0000-7000-8000-00000000ffff';

function emitter() {
  const fns = new Set();
  return { on(fn) { fns.add(fn); return { dispose: () => fns.delete(fn) }; }, fire(v) { for (const fn of [...fns]) fn(v); }, size: () => fns.size };
}
function fakes() {
  const calls = [];
  const goalFns = new Set();
  const conv = {
    id: THREAD, engine: 'codex',
    goal: () => ({ status: 'active', objective: 'x', actions: ['pause', 'clear'] }),
    onGoal(fn) { goalFns.add(fn); return () => goalFns.delete(fn); },
    pauseGoal: async () => { calls.push('pauseGoal'); return { status: 'paused' }; },
    resumeGoal: async () => { calls.push('resumeGoal'); return { status: 'active' }; },
    clearGoal: async () => { calls.push('clearGoal'); return true; },
    removeWakeup: async () => { calls.push('removeWakeup'); return true; },
    detached: async () => ({ detached: [{ pid: 777, command: 'setsid sleep 30', startedAt: 5 }], runs: [], codexExec: [] }),
    stopBackground: async (id) => { calls.push(['stopBackground', id]); return { ok: true, said: '' }; },
    stopDetached: async (e) => { calls.push(['stopDetached', e]); return { ok: false, signalled: [], killed: [], said: 'It has already ended.' }; },
  };
  const wakes = emitter();
  const left = emitter();
  const engine = {
    wakeups: (id) => [{ sessionId: id, prompt: 'Check', everyMinutes: 5 }, { sessionId: OTHER, prompt: 'Not this one' }],
    removeWakeup: async (id) => { calls.push(['engine.removeWakeup', id]); return true; },
    onDidChangeWakeups: (fn) => wakes.on(fn),
    onDidChangeLeftRunning: (fn) => left.on(fn),
  };
  return { conv, engine, calls, goalFns, wakes, left };
}

test('only a Codex conversation gets these', () => {
  assert.equal(codexMap({ conversation: { id: 'ses_a', engine: 'opencode' } }), null);
  assert.equal(codexMap({ conversation: { id: 'x', engine: 'claude' } }), null);
  assert.equal(codexMap({}), null);
  assert.equal(codexMap(), null);
});

test('the detached work, the goal and the wake-up come from the conversation and its engine', async () => {
  const { conv, engine } = fakes();
  const m = codexMap({ conversation: conv, engine });
  assert.deepEqual(await m.detached(), { detached: [{ pid: 777, command: 'setsid sleep 30', startedAt: 5 }], runs: [], codexExec: [] });
  assert.equal(m.mapExtras.engine, true);
  assert.equal(m.mapExtras.goal().status, 'active');
  assert.deepEqual(m.mapExtras.wakeups().map((w) => w.sessionId), [THREAD], "only this conversation's");
});

test('Stop: a command Codex still runs by its id, a detached command or a codex exec by its pid and start time', async () => {
  const { conv, engine, calls } = fakes();
  const { stop } = codexMap({ conversation: conv, engine });
  assert.deepEqual(await stop({ kind: 'command', id: 'item_7', pid: 0, startMs: 1 }), { ok: true, said: '' });
  assert.deepEqual(await stop({ kind: 'detached', id: '', pid: 777, startMs: 5 }), { ok: false, said: 'It has already ended.' });
  await stop({ kind: 'codexExec', id: '', pid: 920, startMs: 9 });
  assert.deepEqual(calls, [['stopBackground', 'item_7'], ['stopDetached', { pid: 777, startedAt: 5 }], ['stopDetached', { pid: 920, startedAt: 9 }]]);
  assert.equal((await stop({ kind: 'subagent', id: OTHER })).ok, false);
  assert.equal(calls.length, 3, 'nothing else is asked to stop');
});

test('Stop: a claude -p worker by its pid and start time, a claude --bg session by its pid and job', async () => {
  const { conv, engine, calls } = fakes();
  const { stop } = codexMap({ conversation: conv, engine });
  await stop({ kind: 'claudeWorker', id: '', pid: 931, startMs: 4 });
  await stop({ kind: 'claudeBg', id: '0a1b2c3d', pid: 932, startMs: 6, job: '0a1b2c3d' });
  assert.equal((await stop({ kind: 'claudeBg', id: '', pid: 933, startMs: 6, job: '' })).ok, false, 'a session with no job is not stopped');
  assert.deepEqual(calls, [['stopDetached', { pid: 931, startedAt: 4 }], ['stopDetached', { pid: 932, job: '0a1b2c3d' }]]);
  /* A Claude Code conversation's own workers and sessions (kinds worker and session) are on its map, not a Codex one's. */
  for (const kind of ['worker', 'session']) assert.equal((await stop({ kind, id: 'x', pid: 934, startMs: 6, job: '0a1b2c3d' })).ok, false, `${kind} is not a Codex map's`);
  assert.equal(calls.length, 2, 'nothing else is asked to stop');
});

test('a conversation that cannot stop its work offers no Stop; one without a goal or an engine without wake-ups gives none', () => {
  const { conv } = fakes();
  const bare = { id: THREAD, engine: 'codex' };
  const m = codexMap({ conversation: bare, engine: null });
  assert.deepEqual([m.stop, m.detached, m.mapExtras.engine, m.mapExtras.goal, m.mapExtras.wakeups], [undefined, undefined, false, undefined, undefined]);
  const only = codexMap({ conversation: { ...bare, stopBackground: conv.stopBackground } });
  assert.equal(typeof only.stop, 'function');
  assert.equal(only.mapExtras.engine, true);
});

test('the buttons: Pause, Resume and Clear go to the goal, Remove to the wake-up, and anything else is refused', async () => {
  const { conv, engine, calls } = fakes();
  const { mapExtras: x } = codexMap({ conversation: conv, engine });
  assert.deepEqual(GOAL_METHODS, { pause: 'pauseGoal', resume: 'resumeGoal', clear: 'clearGoal' });
  for (const a of ['pause', 'resume', 'clear']) await x.act({ kind: 'goal' }, a);
  await x.act({ kind: 'wakeup' }, 'remove');
  assert.deepEqual(calls, ['pauseGoal', 'resumeGoal', 'clearGoal', 'removeWakeup']);
  await assert.rejects(x.act({ kind: 'goal' }, 'remove'), /cannot do that/);
  await assert.rejects(x.act({ kind: 'wakeup' }, 'pause'), /cannot do that/);
  await assert.rejects(x.act(null, 'pause'), /cannot do that/);
  const viaEngine = codexMap({ conversation: { id: THREAD, engine: 'codex' }, engine }).mapExtras;
  await viaEngine.act({ kind: 'wakeup' }, 'remove');
  assert.deepEqual(calls.pop(), ['engine.removeWakeup', THREAD], "without the conversation's removeWakeup, the engine's");
  conv.pauseGoal = async () => { throw Object.assign(new Error('Not paused: another Codex process has this conversation open. Change its goal there.'), { code: 'elsewhere' }); };
  await assert.rejects(x.act({ kind: 'goal' }, 'pause'), /another Codex process/, "the engine's refusal reaches the panel as it is");
});

test("changes: the goal's and this conversation's wake-up redraw the map, its left-running work is looked for again, and dispose stops all three", () => {
  const { conv, engine, goalFns, wakes, left } = fakes();
  const { mapExtras: x } = codexMap({ conversation: conv, engine });
  const seen = [];
  const sub = x.onDidChange((what) => seen.push(what === undefined ? 'redraw' : what));
  for (const fn of goalFns) fn({ status: 'paused' });
  wakes.fire({ sessionId: THREAD });
  wakes.fire({ sessionId: OTHER });
  left.fire({ sessionId: THREAD.toLowerCase() });
  left.fire({ sessionId: OTHER });
  assert.deepEqual(seen, ['redraw', 'redraw', 'work']);
  sub.dispose();
  assert.deepEqual([goalFns.size, wakes.size(), left.size()], [0, 0, 0]);
  sub.dispose();
});

test('wake-ups an engine in the conversation host gives as a promise are this conversation\'s too', async () => {
  const m = codexMap({ conversation: { id: 'thread-a', engine: 'codex' }, engine: { wakeups: async (id) => [{ sessionId: id, prompt: 'Check' }, { sessionId: 'other', prompt: 'No' }] } });
  assert.deepEqual((await m.mapExtras.wakeups()).map((w) => w.sessionId), ['thread-a']);
});

test("the subagents come from the conversation, and a change of this conversation's redraws the map", async () => {
  const { conv, engine } = fakes();
  const subs = emitter();
  const rows = [{ id: 'thr_child', title: 'Kepler', dot: 'stopped', lastActiveMs: 9, createdMs: 3 }];
  conv.subagents = async () => rows;
  engine.onDidChangeSubagents = (fn) => subs.on(fn);
  const m = codexMap({ conversation: conv, engine });
  assert.deepEqual(await m.mapExtras.subagents(), rows);
  const heard = [];
  const d = m.mapExtras.onDidChange((what) => heard.push(what === undefined ? 'map' : what));
  subs.fire({ sessionId: OTHER });
  subs.fire({ sessionId: THREAD.toUpperCase() });
  assert.deepEqual(heard, ['map'], "another conversation's subagents change nothing here");
  d.dispose();
  assert.equal(subs.size(), 0);
  const { conv: older, engine: oldEngine } = fakes();
  assert.equal(codexMap({ conversation: older, engine: oldEngine }).mapExtras.subagents, undefined, 'a conversation that cannot list them gives none, and the map keeps the session manager\'s');
});

test('a sub-agent with a reply nobody has read is unseen, as the session list says, and the map is drawn again only when that changes', async () => {
  const { conv, engine } = fakes();
  const rows = [{ id: 'thr_a', title: 'Kepler', dot: 'stopped' }, { id: 'thr_b', title: 'Hubble', dot: 'working' }];
  conv.subagents = async () => rows;
  let unread = ['thr_b'];
  const asked = [];
  const list = emitter();
  const m = codexMap({ conversation: conv, engine, unread: { of: (ids) => { asked.push(ids.slice()); return unread; }, onDidChange: (fn) => list.on(fn) } });
  const got = await m.mapExtras.subagents();
  assert.deepEqual(got.map((x) => [x.id, x.unseen === true]), [['thr_a', false], ['thr_b', true]]);
  assert.deepEqual(asked, [['thr_a', 'thr_b']], 'it asks about the sub-agents it lists');
  assert.equal(rows[1].unseen, undefined, "the conversation's own rows are left as they are");
  const heard = [];
  const d = m.mapExtras.onDidChange((what) => heard.push(what === undefined ? 'map' : what));
  list.fire();
  assert.deepEqual(heard, [], 'a change of the session list that leaves the same ones unread draws nothing');
  unread = [];
  list.fire();
  assert.deepEqual(heard, ['map'], 'one read since is drawn again without its envelope');
  d.dispose();
  assert.equal(list.size(), 0);
  const plain = codexMap({ conversation: conv, engine, unread: { of: () => { throw new Error('gone'); } } });
  assert.deepEqual((await plain.mapExtras.subagents()).map((x) => x.unseen === true), [false, false], 'a session list that fails marks none');
});
