// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Antigravity engine in the conversation host, where each window has its own channels and environment and
 * ctx.inConversation(id, fn) runs fn() with those of the window conversation `id` is in (src/engines/contract.js). One
 * agy runs every conversation of the host. A start made for a conversation (its message, its loading for the model
 * list, a start again after agy exited) reads the channels and environment of that conversation's window; a
 * conversation whose window's channel would start agy otherwise runs on the agy running, and the log says once whose
 * channel that agy was started with. The stand-in agy (test/fake-agy.js) runs in this process for the engine core and
 * as a program of its own for the engine the router loads; ids are made up.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 30000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { AsyncLocalStorage } = require('async_hooks');
const { createAntigravity } = require('../../src/antigravity');
const { createEngine } = require('../../../src/engines/antigravity');
const { CWD, V, fakeChild, until } = require('./helpers');

const FAKE = path.join(__dirname, '..', '..', '..', 'test', 'fake-agy.js');

/* Each window's channels; `machine` is what is read outside any window's work. */
const CHANNELS = Object.freeze({
  A: [{ name: 'Alpha', program: '', args: ['--profile', 'alpha'], env: { WHO: 'alpha' } }],
  B: [{ name: 'Beta', program: '', args: ['--profile', 'beta'], env: { WHO: 'beta' } }],
  machine: [{ name: 'Antigravity', program: '', args: [], env: { WHO: 'machine' } }],
});

/*
 * A host's windows as the engine sees them: asWindow(w, fn) runs fn() as a request of window `w` does, and
 * inConversation(id, fn) runs it with the window `inWindow` names for conversation `id`, or with the machine's channels
 * when it names none. `calls` keeps the id of each inConversation() call.
 */
function hostSetup(t, opts = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-agy-inconv-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const scope = new AsyncLocalStorage();
  const current = () => { const s = scope.getStore(); return (s && s.window) || 'machine'; };
  const inWindow = new Map();
  const calls = [];
  const store = new Map();
  const agents = [];
  const lines = [];
  const ag = createAntigravity({
    root,
    home: root,
    channels: () => CHANNELS[current()],
    baseEnv: () => ({ PATH: '/usr/bin', WINDOW: current() }),
    inConversation: (id, fn) => { calls.push(id); return scope.run({ window: inWindow.get(id) || '' }, fn); },
    windowOfConversation: (id) => inWindow.get(id) || '',
    findAgy: () => ({ path: '/fake/bin/agy', version: V }),
    startAcp: (launch) => {
      const a = fakeChild(agents.length + 1, launch.env, store);
      a.launch = launch;
      agents.push(a);
      return { child: a.child, stderrTail: () => '' };
    },
    idleStopMs: 0,
    restartFirstMs: 5,
    log: (l) => lines.push(l),
    ...opts,
  });
  t.after(() => ag.dispose());
  const asWindow = (w, fn) => scope.run({ window: w }, fn);
  return { ag, agents, lines, calls, inWindow, asWindow };
}

/* What started agy `a`: the channel's own arguments, the channel's WHO and the base environment's WINDOW. */
const whose = (a) => [a.launch.args.slice(0, -2).join(' '), a.launch.env.WHO, a.launch.env.WINDOW];

test("a message starts agy with the channels and environment of its conversation's window, wherever it is sent from", async (t) => {
  const { ag, agents, calls, inWindow, asWindow, lines } = hostSetup(t);
  const conv = await asWindow('A', () => ag.createSession(CWD));
  inWindow.set(conv.id, 'A');
  assert.deepEqual(whose(agents[0]), ['--profile alpha', 'alpha', 'A'], "a new conversation starts agy with the asking window's");
  await ag.restart();
  /* Sent outside any window's work, as a wake-up is. */
  assert.equal((await conv.send('hello')).reason, 'endTurn');
  assert.equal(agents.length, 2);
  assert.deepEqual(whose(agents[1]), ['--profile alpha', 'alpha', 'A']);
  assert.equal(agents[1].sent('session/resume').length, 1);
  await ag.restart();
  /* Sent in another window's work. */
  assert.equal((await asWindow('B', () => conv.send('hello again'))).reason, 'endTurn');
  assert.deepEqual(whose(agents[2]), ['--profile alpha', 'alpha', 'A']);
  assert.ok(calls.includes(conv.id));
  assert.ok(lines.includes(`starting agy for ${conv.id} with the channel "Alpha" of window A`), lines.join('\n'));
  assert.ok(lines.includes('starting agy with the channel "Alpha" of the window that asked for it'), lines.join('\n'));
});

test("a conversation the host knows no window for starts agy with the machine's channels, and the log says so", async (t) => {
  const { ag, agents, asWindow, lines } = hostSetup(t);
  const conv = await asWindow('A', () => ag.createSession(CWD));
  await ag.restart();
  assert.equal((await asWindow('B', () => conv.send('hello'))).reason, 'endTurn');
  assert.deepEqual(whose(agents[1]), ['', 'machine', 'machine']);
  assert.ok(lines.includes(`starting agy for ${conv.id} with the channel "Antigravity" of the machine's settings, as no window is known for it`), lines.join('\n'));
});

test("a conversation loaded for the model list is loaded into an agy started with its window's channels", async (t) => {
  const { ag, agents, inWindow, asWindow } = hostSetup(t);
  const conv = await asWindow('B', () => ag.createSession(CWD));
  inWindow.set(conv.id, 'B');
  await ag.restart();
  await asWindow('A', () => ag.refreshModels());
  assert.equal(agents.length, 2);
  assert.deepEqual(whose(agents[1]), ['--profile beta', 'beta', 'B']);
  assert.equal(agents[1].sent('session/resume').length, 1);
});

test('agy that exits starts again with the channels of the window of the conversation it was started for, else of the first one open', async (t) => {
  const { ag, agents, inWindow, asWindow } = hostSetup(t);
  const first = await asWindow('A', () => ag.createSession(CWD));
  inWindow.set(first.id, 'A');
  const second = await asWindow('B', () => ag.createSession(CWD));
  inWindow.set(second.id, 'B');
  await ag.restart();
  assert.equal((await second.send('hello')).reason, 'endTurn');
  assert.deepEqual(whose(agents[1]), ['--profile beta', 'beta', 'B']);
  agents[1].exit(143);
  await until(() => agents.length === 3 && agents[2].initialized(), 'agy started again');
  assert.deepEqual(whose(agents[2]), ['--profile beta', 'beta', 'B']);
  /* The conversation it was started for is closed: the one opened first of those still open. */
  second.dispose();
  agents[2].exit(143);
  await until(() => agents.length === 4 && agents[3].initialized(), 'agy started again');
  assert.deepEqual(whose(agents[3]), ['--profile alpha', 'alpha', 'A']);
  assert.equal((await first.send('hello')).reason, 'endTurn');
  assert.equal(agents.length, 4);
});

test("a conversation of a window whose channel differs runs on the agy running, and the log says once whose channel that agy has", async (t) => {
  const { ag, agents, lines, inWindow, asWindow } = hostSetup(t);
  const first = await asWindow('A', () => ag.createSession(CWD));
  inWindow.set(first.id, 'A');
  await ag.restart();
  assert.equal((await first.send('hello')).reason, 'endTurn');
  const second = await asWindow('B', () => ag.createSession(CWD));
  inWindow.set(second.id, 'B');
  assert.equal((await second.send('hello')).reason, 'endTurn');
  assert.equal((await asWindow('B', () => second.send('hello again'))).reason, 'endTurn');
  assert.equal((await first.send('and you')).reason, 'endTurn');
  assert.equal(agents.length, 2, 'one agy for both windows');
  assert.equal(agents[1].sent('session/prompt').length, 4);
  const said = lines.filter((l) => l.includes(' runs on the agy started '));
  assert.deepEqual(said, [`${second.id} runs on the agy started with the channel "Alpha" of window A, not with the channel "Beta" of window B, which a start of agy for it would read`]);
  /* Started again for that window's conversation, agy has its channel. */
  await ag.restart();
  assert.equal((await second.send('and now')).reason, 'endTurn');
  assert.deepEqual(whose(agents[2]), ['--profile beta', 'beta', 'B']);
  assert.equal((await first.send('and you')).reason, 'endTurn');
  assert.deepEqual(lines.filter((l) => l.includes(' runs on the agy started ')).slice(1),
    [`${first.id} runs on the agy started with the channel "Beta" of window B, not with the channel "Alpha" of window A, which a start of agy for it would read`]);
});

test("the engine the router loads gives agy's starts ctx.inConversation and ctx.windowOfConversation", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-agy-engine-inconv-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const home = path.join(dir, 'home');
  fs.mkdirSync(home, { recursive: true });
  const state = path.join(dir, 'agy-state.json');
  const scope = new AsyncLocalStorage();
  const current = () => { const s = scope.getStore(); return (s && s.window) || ''; };
  const inWindow = new Map();
  const calls = [];
  const lines = [];
  const engine = createEngine({
    log: (l) => lines.push(l),
    /* Window Other's agy is not signed in. */
    channels: () => [current() === 'Other'
      ? { name: 'Signed out', program: process.execPath, args: [FAKE], env: { FAKE_AGY_STATE: state, FAKE_AGY_SIGNED_IN: '0' } }
      : { name: 'Fake', program: process.execPath, args: [FAKE], env: { FAKE_AGY_STATE: state } }],
    onDidChangeChannels: () => ({ dispose() {} }),
    inConversation: (id, fn) => { calls.push(id); return scope.run({ window: inWindow.get(id) || '' }, fn); },
    windowOfConversation: (id) => inWindow.get(id) || '',
    dataDir: path.join(dir, 'data'),
    storageDir: path.join(dir, 'storage'),
    env: { PATH: '' },
    home,
  });
  t.after(() => engine.dispose());
  const conv = await engine.createSession(CWD);
  inWindow.set(conv.id, 'Other');
  await engine.restart();
  const end = await conv.send('hello');
  assert.equal(end.reason, 'error');
  assert.equal(end.error.kind, 'auth');
  assert.ok(calls.includes(conv.id));
  assert.ok(lines.includes(`starting agy for ${conv.id} with the channel "Signed out" of window Other`), lines.join('\n'));
});
