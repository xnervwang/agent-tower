// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The sidebar's Codex conversation that waits for its first message (codexStandby of chat/index.js) is not made while
 * Codex wants a sign-in, the sidebar showing its home page, Codex's sign-in page, instead; with
 * agentTower.chat.runInBackground too, when the sidebar asks while the window is not connected to the conversation
 * host: before its first connection, and after the user stopped the host. The window's backend is src/host/backend.js
 * as chat/index.js makes it, its engines src/agent-host/remote.js with a host started here (src/agent-host/host.js),
 * or the window's own. Codex is the stand-in app-server (test/fake-codex-app-server.js) with its account answers
 * (test/fake-codex/account.js): no account, and its model provider takes an OpenAI sign-in, so signInState answers
 * needed.
 *
 * With the host, the engine the window has for Codex is the host's as the window sees it, whose further calls
 * (signInState among them) come with the host's hello and answer through a connection: before the first one the view
 * has none of them, and after the user stopped the host one that is no user's action starts none. The view's connect()
 * connects as making the conversation would, starting a host, bounded by the connection's own time limit.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createBackend } = require('../../src/host/backend');

const ROOT = path.join(__dirname, '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const ACCOUNT_FAKE = path.join(ROOT, 'test', 'fake-codex', 'account.js');
const H = (f) => require(path.join(ROOT, 'src', 'agent-host', f));
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cx-sbs-')));
const SIGNED_OUT = { account: { account: null, requiresOpenaiAuth: true } };
const SIGNED_IN = { account: { account: { type: 'apiKey' }, requiresOpenaiAuth: false } };

/*
 * A window whose Codex channel A is the stand-in with `account`. With `host` true its conversations run in a
 * conversation host started here, and the window's start() of a host starts another here once that one has closed;
 * with `host` 'none' no host listens and none is started.
 */
async function windowWith(host, account) {
  const base = tmp();
  const said = [];
  const say = (l) => said.push(String(l));
  const codex = { channels: () => [{ name: 'A', program: process.execPath, args: [FAKE],
    env: { FAKE_CODEX_EXTRA: ACCOUNT_FAKE, FAKE_CODEX_ACCOUNT_STATE: JSON.stringify(account) } }],
  storageDir: path.join(base, 'store'), codexSettings: () => ({}), onDidChangeSettings: () => ({ dispose() {} }) };
  const d = H('dirs.js').dirs(path.join(base, 'h'));
  const hosts = [];
  let closed = null;
  /* A host listening for the window, until it closes (`closed` resolves then). */
  const startHost = async () => {
    const runners = H('runners.js').createRunners({ d, node: process.execPath, log: say });
    const contexts = H('context.js').createContexts({ log: say, spawn: runners.spawn, d });
    const { createBackend: createRouter } = require(path.join(ROOT, 'src', 'engines', 'index.js'));
    let gone;
    closed = new Promise((r) => { gone = r; });
    const h = H('host.js').createHost({ d, version: 't', log: say, runners, idleConversationMs: 60000, idleHostMs: 60000,
      makeBackend: () => createRouter({ engines: contexts.contexts(), log: say }), onConfigure: (p) => { contexts.update(p); }, onExit: () => gone() });
    hosts.push(h);
    assert.deepEqual(await h.listen(), { listening: true }, 'the conversation host listens');
  };
  let inner = null;
  let client = null;
  let backend;
  if (host) {
    if (host !== 'none') await startHost();
    const remote = H('remote.js');
    const { createClient } = H('client.js');
    /* The window's connection to the host; askHost's own of one request each are not kept. */
    const makeClient = (deps) => { const c = createClient(deps); if (!client) client = c; return c; };
    const start = host === 'none' ? () => {} : () => (hosts.length === 1 ? startHost() : undefined);
    backend = createBackend({ host: true, options: { engines: { codex }, log: say },
      load: () => ({ createBackend: (o) => { inner = remote.createBackend({ ...o, dirs: d, version: 't', start, makeClient, reconnectMs: 100, connectMs: host === 'none' ? 400 : 3000 }); return inner; } }) });
  } else {
    backend = createBackend({ options: { engines: { codex }, log: say }, load: () => require(path.join(ROOT, 'src', 'engines', 'index.js')) });
  }
  assert.equal(backend.usesHost, !!host, host ? 'the window uses the conversation host' : 'the window runs its conversations itself');
  return {
    said, backend, d, hosts,
    /* The window's connection to the host. */
    client: () => client,
    /* The ids of the conversations the host has open. */
    hostOpen: async () => ((inner && (await inner.conversations())) || []).map((c) => c.id),
    /* Stops the host as Stop Background Conversations does (src/host/background.js): marks it stopped by the user and
       asks it to stop; resolves once it has closed and the window's connection is down. */
    async stopByUser() {
      const down = new Promise((r) => { const s = client.onDisconnect(() => { s.dispose(); r(); }); });
      const was = closed;
      H('remote.js').markStopped(d);
      await inner.stop();
      await was;
      await down;
    },
    async close() { await backend.dispose(); for (const h of hosts) await h.close({}).catch(() => {}); },
  };
}

/*
 * What codexStandby of chat/index.js does before it makes the sidebar's Codex conversation, with the engine it takes
 * (backend.engine('codex')): null while Codex wants a sign-in, else the conversation the engine makes with no thread
 * (opts.standby), or null when none could be made.
 */
async function standby(w) {
  const e = w.backend.engine('codex');
  try {
    if (e && typeof e.connect === 'function') await e.connect();
    if (e && typeof e.signInState === 'function' && (await e.signInState({})).needed === true) return null;
  } catch (err) { w.said.push(`whether Codex is signed in: ${(err && err.message) || err}`); }
  try { return await w.backend.createSession('/w', { engine: 'codex', standby: true }); } catch (err) { w.said.push(`not made: ${(err && err.message) || err}`); return null; }
}

for (const host of [true, false]) {
  const where = host ? 'with the conversation host, asked before the window is connected to it' : 'without the conversation host';

  test(`${where}, the sidebar's Codex conversation that waits is not made while Codex wants a sign-in`, { timeout: 60000 }, async () => {
    const w = await windowWith(host, SIGNED_OUT);
    try {
      /* lookAuto() before codexStandby: the engines the window has, which makes the backend and asks the host nothing. */
      assert.ok(w.backend.engines().some((x) => x.id === 'codex'), 'the window has Codex');
      const e = w.backend.engine('codex');
      assert.ok(e, 'the engine the sidebar takes for Codex');
      if (host) assert.notEqual(typeof e.signInState, 'function', 'which has none of the host engine\'s further calls before the host\'s hello');
      const conv = await standby(w);
      assert.equal(conv, null, 'no conversation for the sidebar, which shows its home page, Codex\'s sign-in page then');
      assert.equal(typeof w.backend.engine('codex').signInState, 'function', 'the sign-in was looked at where Codex runs');
      assert.equal((await w.backend.engine('codex').signInState({})).needed, true, 'which says Codex wants a sign-in');
      if (host) assert.deepEqual(await w.hostOpen(), [], 'and the host has no conversation open for it');
    } finally { await w.close(); }
  });

  test(`${where}, the sidebar's Codex conversation that waits is made while Codex is signed in`, { timeout: 60000 }, async () => {
    const w = await windowWith(host, SIGNED_IN);
    try {
      assert.ok(w.backend.engines().some((x) => x.id === 'codex'), 'the window has Codex');
      const conv = await standby(w);
      assert.ok(conv && conv.id, 'a conversation for the sidebar');
      if (!host) assert.equal(conv.standsBy(), true, 'which waits for its first message, with no thread');
      /* The host holds it but does not list it as an open conversation: one that waits for its first message, with no
         thread, is listed as none (src/agent-host/host.js standsBy). */
      if (host) {
        assert.ok(w.hosts[0].moduleApi().record(`codex:${conv.id}`), 'held in the host');
        assert.deepEqual(await w.hostOpen(), [], 'and not listed as one of its open conversations, as it waits with no thread');
      }
      conv.dispose();
    } finally { await w.close(); }
  });
}

test('with the conversation host stopped by the user, the sidebar\'s Codex conversation that waits is not made while Codex wants a sign-in, the host it starts saying so', { timeout: 60000 }, async () => {
  const w = await windowWith(true, SIGNED_OUT);
  try {
    assert.ok(w.backend.engines().some((x) => x.id === 'codex'), 'the window has Codex');
    assert.ok(Array.isArray(await w.backend.listSessions({})), 'the window is connected to the host, which lists its conversations');
    assert.equal(typeof w.backend.engine('codex').signInState, 'function', 'and the engine has the host engine\'s further calls');
    await w.stopByUser();
    assert.equal(w.client().connected, false, 'Stop Background Conversations: the host closed, and the window is not connected');
    const conv = await standby(w);
    assert.equal(conv, null, 'no conversation for the sidebar, which shows its home page, Codex\'s sign-in page then');
    assert.equal(w.hosts.length, 2, 'the sidebar started a host, as making the conversation would have');
    assert.equal((await w.backend.engine('codex').signInState({})).needed, true, 'whose Codex wants a sign-in');
    assert.deepEqual(await w.hostOpen(), [], 'and the host has no conversation open for it');
  } finally { await w.close(); }
});

test('with the conversation host and no host answering, the sidebar\'s wait for the connection ends with the connection\'s time limit, and no conversation is made', { timeout: 60000 }, async () => {
  const w = await windowWith('none', SIGNED_OUT);
  try {
    assert.ok(w.backend.engines().some((x) => x.id === 'codex'), 'the window has Codex');
    const e = w.backend.engine('codex');
    if (typeof e.connect === 'function') assert.equal(await e.connect(), false, 'the view says no host answered');
    assert.equal(await standby(w), null, 'no conversation for the sidebar');
  } finally { await w.close(); }
});
