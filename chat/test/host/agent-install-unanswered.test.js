// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/host/agent-install.js and src/host/new-engine.js with the engines in the conversation host
 * (src/agent-host/remote.js), where each engine's program() is a request to the host. While no host answers it (none
 * could start, the connection dropped, none answered in time), nothing is learnt of the agents' programs: a new
 * conversation is not told its agent is not installed, no agent is drawn grey, what the last answer found stays, and
 * the agent of a new conversation at auto is not moved; the agent is looked for again at the next change of the host's
 * state. The host is a stand-in connection whose answers to `program` the test gives, one request at a time.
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

/* The rejection of a request that no host took, with the code the window's connection gives it (src/agent-host/client.js). */
const away = (code) => Object.assign(new Error(`no conversation host answered (${code})`), { code });

/* A window's backend over a stand-in connection to the host. Each `program` request waits until the test takes it
   (next(engine)) and settles it, or, while `refuse` names a code, is refused with it at once. */
function setUp() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'at-unanswered-'));
  const asked = [];
  const takers = [];
  const state = { refuse: '' };
  const hand = () => {
    for (let i = 0; i < takers.length; i++) {
      const j = asked.findIndex((a) => a.engine === takers[i].engine);
      if (j < 0) continue;
      takers.splice(i, 1)[0].take(asked.splice(j, 1)[0]);
      i -= 1;
    }
  };
  const fake = {
    connected: false, hello: {},
    ensure: async () => {},
    request: (method, params) => {
      if (method !== 'program') return Promise.resolve(null);
      if (state.refuse) return Promise.reject(away(state.refuse));
      return new Promise((resolve, reject) => { asked.push({ engine: params.engine, resolve, reject }); hand(); });
    },
    notify() {},
    onNotification() { return { dispose() {} }; },
    onReconnect() { return { dispose() {} }; },
    onDisconnect() { return { dispose() {} }; },
    nudge() {}, close() {},
  };
  const named = (name) => ({ channels: () => [{ name, program: '', args: [], env: {} }], storageDir: base });
  const backend = remote.createBackend({ dirs: dirs(base), version: 't', build: '', installed: 0, makeClient: () => fake,
    engines: { claude: named('Claude Code'), codex: named('Codex'), antigravity: named('Antigravity'), opencode: named('OpenCode') } });
  const shown = [];
  const vscode = {
    env: { language: 'en', clipboard: { writeText: async () => {} }, openExternal: async () => true },
    Uri: { parse: (s) => ({ toString: () => s }) },
    window: { showWarningMessage: async (message) => { shown.push(message); return undefined; } },
  };
  const installs = createAgentInstall({ vscode, engines: () => backend.engines(), platform: 'linux' });
  /* The next `program` request of `engine`, once the window has sent it. */
  const next = (engine) => new Promise((take) => { takers.push({ engine, take }); hand(); });
  /* Resolves once missing() has changed for an agent. */
  const changes = () => new Promise((r) => { const d = installs.onDidChange(() => { d.dispose(); r(); }); });
  const done = async () => { installs.dispose(); await backend.dispose(); fs.rmSync(base, { recursive: true, force: true }); };
  return { backend, installs, shown, next, changes, state, done };
}

for (const [code, why] of [['ECONNREFUSED', 'no host could start'], ['timedOut', 'no host answered in time'], ['disconnected', 'the connection to the host dropped']]) {
  test(`a new Claude Code conversation is not told it is not installed when ${why} (${code})`, async () => {
    const t = setUp();
    try {
      const ready = t.installs.ready('claude');
      (await t.next('claude')).reject(away(code));
      assert.equal(await ready, true, 'the conversation goes on, to say what keeps the host from starting it');
      assert.deepEqual([t.shown, t.installs.missing('claude')], [[], false], 'no dialog says Claude Code is not installed, and its icon is not grey');
    } finally { await t.done(); }
  });
}

test('while no host answers, what the last answer found stays, and the next change of the host\'s state looks again', async () => {
  const t = setUp();
  try {
    let ready = t.installs.ready('claude');
    (await t.next('claude')).resolve('/opt/claude/bin/claude');
    assert.equal(await ready, true, 'the host found Claude Code\'s program');
    ready = t.installs.ready('claude');
    (await t.next('claude')).reject(away('disconnected'));
    assert.deepEqual([await ready, t.shown, t.installs.missing('claude')], [true, [], false], 'a look the host did not answer leaves it found');
    let look = t.installs.look(['claude']);
    (await t.next('claude')).resolve('');
    await look;
    assert.equal(t.installs.missing('claude'), true, 'the host answered that it found none: Claude Code is missing');
    look = t.installs.look(['claude']);
    (await t.next('claude')).reject(away('ECONNREFUSED'));
    await look;
    assert.equal(t.installs.missing('claude'), true, 'a look the host did not answer leaves it missing, as the last answer had it');
    const changed = t.changes();
    t.installs.hostChanged();
    (await t.next('claude')).resolve('/opt/claude/bin/claude');
    await changed;
    assert.equal(t.installs.missing('claude'), false, 'the next change of the host\'s state looks again, and the program the host finds then counts');
  } finally { await t.done(); }
});

test('every agent is looked for alike: one whose look the host did not answer is not drawn grey while the others are', async () => {
  const t = setUp();
  try {
    const look = t.installs.look();
    (await t.next('claude')).reject(away('disconnected'));
    (await t.next('codex')).resolve('');
    (await t.next('antigravity')).reject(away('timedOut'));
    (await t.next('opencode')).resolve('/opt/opencode/bin/opencode');
    await look;
    assert.deepEqual(['claude', 'codex', 'antigravity', 'opencode'].map((id) => t.installs.missing(id)), [false, true, false, false],
      'Codex, which the host said it found none of, is missing; Claude Code and Antigravity, whose looks it did not answer, are not');
  } finally { await t.done(); }
});

test('at auto, a host that does not answer leaves the agent of a new conversation as it was, and one that answers picks as before', async () => {
  const t = setUp();
  try {
    t.state.refuse = 'ECONNREFUSED';
    assert.equal(await newEngine.pick(t.backend.engines()), '',
      'no agent is picked, OpenCode least of all: Claude Code, the first of the order, may be there');
    assert.equal(await newEngine.programHere(t.backend.engines().find((e) => e.id === 'codex')), null, 'an engine whose host did not answer cannot say');
    t.state.refuse = '';
    const pick = newEngine.pick(t.backend.engines());
    (await t.next('claude')).resolve('');
    (await t.next('codex')).resolve('/opt/codex/bin/codex');
    assert.equal(await pick, 'codex', 'once the host answers, the first agent whose program it finds');
  } finally { await t.done(); }
});

test('the engines\' program() that starts a program still gives \'\' while no host answers', async () => {
  const t = setUp();
  try {
    t.state.refuse = 'disconnected';
    const claude = t.backend.engines().find((e) => e.id === 'claude');
    assert.equal(await claude.program(), '', 'as for a terminal or a sign-in, which say the program was not found');
    await assert.rejects(claude.askProgram(), (e) => e.code === 'disconnected', 'askProgram() says no host answered');
  } finally { await t.done(); }
});
