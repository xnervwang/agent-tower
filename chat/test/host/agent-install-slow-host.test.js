// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/host/agent-install.js and src/host/new-engine.js with the engines in the conversation host
 * (src/agent-host/remote.js), where a host the window has reached does not answer where an engine's program is, as one
 * whose event loop is held up would not. What tells whether the program is there (each engine's askProgram()) waits
 * for the answer as long as a host the window reached has to say it took a message (15 s), counted from when the
 * connection is up, and then takes it as an engine that could not say: a new conversation goes on, no agent is drawn
 * grey, and the agent is looked for again at the next change of the host's state. What starts the program (program())
 * waits as before. The host is a stand-in connection whose connecting and answers the test gives, on mocked timers.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const remote = require('../../../src/agent-host/remote');
const { dirs } = require('../../../src/agent-host/dirs');
const { createAgentInstall } = require('../../src/host/agent-install');
const newEngine = require('../../src/host/new-engine');

/* Each step of the window's work runs before the next check: a turn of the event loop drains the promises it chains. */
const flush = () => new Promise((r) => setImmediate(r));
/* Whether `p` has settled, and how, without waiting for it. */
const watch = (p) => { const s = { settled: false, value: undefined, error: null }; p.then((v) => { s.settled = true; s.value = v; }, (e) => { s.settled = true; s.error = e; }); return s; };

/* A window's backend over a stand-in connection to the host. The connection is up once the test says so (connect()),
   or at once with `up`; each `program` request then waits until the test answers it (answer(engine, value)). */
function setUp(t, { up = true, programMs } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'at-slow-host-'));
  const asked = [];
  let connect = null;
  let connected = up ? Promise.resolve() : new Promise((r) => { connect = r; });
  const fake = {
    connected: false, hello: {},
    ensure: () => connected,
    request: (method, params) => connected.then(() => (method !== 'program' ? null
      : new Promise((resolve, reject) => { asked.push({ engine: params.engine, resolve, reject }); }))),
    notify() {},
    onNotification() { return { dispose() {} }; },
    onReconnect() { return { dispose() {} }; },
    onDisconnect() { return { dispose() {} }; },
    nudge() {}, close() {},
  };
  const named = (name) => ({ channels: () => [{ name, program: '', args: [], env: {} }], storageDir: base });
  const backend = remote.createBackend({ dirs: dirs(base), version: 't', build: '', installed: 0, makeClient: () => fake, ...(programMs ? { programMs } : {}),
    engines: { claude: named('Claude Code'), codex: named('Codex'), antigravity: named('Antigravity'), opencode: named('OpenCode') } });
  const shown = [];
  const vscode = {
    env: { language: 'en', clipboard: { writeText: async () => {} }, openExternal: async () => true },
    Uri: { parse: (s) => ({ toString: () => s }) },
    window: { showWarningMessage: async (message) => { shown.push(message); return undefined; } },
  };
  const installs = createAgentInstall({ vscode, engines: () => backend.engines(), platform: 'linux' });
  /* The newest `program` request of `engine` not answered yet, answered with `value`: one the window gave up on stays
     unanswered, as the held-up host leaves it. */
  const answer = (engine, value) => {
    const i = asked.map((a) => a.engine).lastIndexOf(engine);
    assert.ok(i >= 0, `a program request of ${engine} waits`);
    asked.splice(i, 1)[0].resolve(value);
  };
  const engine = (id) => backend.engines().find((e) => e.id === id);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const done = async () => { t.mock.timers.reset(); installs.dispose(); await backend.dispose(); fs.rmSync(base, { recursive: true, force: true }); };
  return { installs, shown, answer, engine, asked, connect: () => connect(), backend, done };
}

test('a new Claude Code conversation goes on, not told it is not installed, once a host that was reached has not said where the program is for 15 s', async (t) => {
  const s = setUp(t);
  try {
    const ready = watch(s.installs.ready('claude'));
    await flush();
    assert.equal(s.asked.length, 1, 'the host was asked where Claude Code\'s program is');
    t.mock.timers.tick(14999);
    await flush();
    assert.equal(ready.settled, false, 'within 15 s the window waits for the answer');
    t.mock.timers.tick(1);
    await flush();
    await flush();
    assert.deepEqual([ready.settled, ready.value, s.shown, s.installs.missing('claude')], [true, true, [], false],
      'then the conversation goes on, to say what keeps the host from starting it: no dialog says Claude Code is not installed, and its icon is not grey');
    s.installs.hostChanged();
    await flush();
    s.answer('claude', '');
    await flush();
    await flush();
    assert.equal(s.installs.missing('claude'), true, 'the next change of the host\'s state looks again, and the answer it gets then counts');
  } finally { await s.done(); }
});

test('the 15 s are counted from when the connection is up, however long connecting takes', async (t) => {
  const s = setUp(t, { up: false });
  try {
    const claude = s.engine('claude');
    const first = watch(claude.askProgram());
    await flush();
    t.mock.timers.tick(60000);
    await flush();
    assert.equal(first.settled, false, 'while the window connects, as when it starts a host, nothing is counted');
    s.connect();
    await flush();
    t.mock.timers.tick(14999);
    await flush();
    s.answer('claude', '/opt/claude/bin/claude');
    await flush();
    assert.deepEqual([first.settled, first.value, first.error], [true, '/opt/claude/bin/claude', null], 'an answer within 15 s of the connection is the answer');
    const second = watch(claude.askProgram());
    await flush();
    t.mock.timers.tick(15000);
    await flush();
    assert.equal(second.settled && second.error && second.error.code, 'timeout', 'one not answered within 15 s is rejected, as a look that could not say');
  } finally { await s.done(); }
});

test('the time limit can be given, and every agent is looked for alike: one whose answer does not come is not drawn grey', async (t) => {
  const s = setUp(t, { programMs: 50 });
  try {
    const look = watch(s.installs.look());
    await flush();
    s.answer('codex', '');
    s.answer('opencode', '/opt/opencode/bin/opencode');
    await flush();
    t.mock.timers.tick(50);
    await flush();
    await flush();
    assert.equal(look.settled, true, 'the look is over once the limit passed for the two the host did not answer');
    assert.deepEqual(['claude', 'codex', 'antigravity', 'opencode'].map((id) => s.installs.missing(id)), [false, true, false, false],
      'Codex, which the host said it found none of, is missing; Claude Code and Antigravity, whose answers did not come, are not');
  } finally { await s.done(); }
});

test('at auto, a host that does not answer leaves the agent of a new conversation as it was', async (t) => {
  const s = setUp(t);
  try {
    const pick = watch(newEngine.pick(s.backend.engines()));
    await flush();
    t.mock.timers.tick(15000);
    await flush();
    await flush();
    assert.deepEqual([pick.settled, pick.value], [true, ''], 'no agent is picked, OpenCode least of all: Claude Code, the first of the order, may be there');
  } finally { await s.done(); }
});

test('what starts the program (program()) has no such limit: it waits for the host\'s answer', async (t) => {
  const s = setUp(t);
  try {
    const got = watch(s.engine('claude').program());
    await flush();
    t.mock.timers.tick(120000);
    await flush();
    assert.equal(got.settled, false, 'a terminal or a sign-in still waits for the program the host finds');
    s.answer('claude', '/opt/claude/bin/claude');
    await flush();
    assert.deepEqual([got.settled, got.value], [true, '/opt/claude/bin/claude']);
  } finally { await s.done(); }
});
