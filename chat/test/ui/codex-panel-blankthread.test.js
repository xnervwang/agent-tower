// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A new Codex conversation page before its first message, while agentTower.chat.runInBackground has the conversations
 * run in the conversation host (src/agent-host/host.js), and the same without it. The window's backend is
 * src/host/backend.js as chat/index.js makes it, its engines src/agent-host/remote.js with a host started here, or the
 * window's own; the conversation runs on the stand-in app-server (test/fake-codex-app-server.js), which writes each
 * request it gets to a file.
 *
 * New Conversation makes the page's conversation with createSession's `standby` and `reopens` (chat/index.js
 * newConversationId `waits`): Codex is asked for no thread, as Codex's own page starts none before its first message.
 * That message starts a conversation of its own in the page's place (startFromStandby, createSession `replaces`),
 * which asks Codex for one thread, and the page that waited is let go of.
 *
 * With the host, the host holds the page's conversation as it holds any conversation a window opens, but it lists it
 * nowhere a conversation is listed: not in its session table (src/agent-host/module-api.js sessions(), which the
 * host's supervisors act on), not among its open conversations (the `conversations` request, which Stop Background
 * Conversations counts), and not in what its state file gives the windows (src/agent-host/alive.js list(), from which
 * a window's Supervisor panel adds the conversations no window shows), before the first message and after it. The
 * state file still names its engine (alive.js engineOf()), for a window that opens its tab again after a reload.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createBackend } = require('../../src/host/backend');

const ROOT = path.join(__dirname, '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const H = (f) => require(path.join(ROOT, 'src', 'agent-host', f));
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cx-bt-')));
const lines = (file) => { try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };

/* A window whose Codex conversations run on channel A: with `host`, in a conversation host started here. */
async function windowWith(host) {
  const base = tmp();
  const log = path.join(base, 'app-server.jsonl');
  const said = [];
  const say = (l) => said.push(String(l));
  const codex = { channels: () => [{ name: 'A', program: process.execPath, args: [FAKE], env: { FAKE_CODEX_LOG: log } }], storageDir: path.join(base, 'store'),
    codexSettings: () => ({}), onDidChangeSettings: () => ({ dispose() {} }) };
  let theHost = null;
  let d = null;
  let backend;
  if (host) {
    d = H('dirs.js').dirs(path.join(base, 'h'));
    const runners = H('runners.js').createRunners({ d, node: process.execPath, log: say });
    const contexts = H('context.js').createContexts({ log: say, spawn: runners.spawn, d });
    const { createBackend: createRouter } = require(path.join(ROOT, 'src', 'engines', 'index.js'));
    theHost = H('host.js').createHost({ d, version: 't', log: say, runners, idleConversationMs: 60000, idleHostMs: 60000,
      makeBackend: () => createRouter({ engines: contexts.contexts(), log: say }), onConfigure: (p) => { contexts.update(p); }, onExit: () => {} });
    assert.deepEqual(await theHost.listen(), { listening: true }, 'the conversation host listens');
    const remote = H('remote.js');
    backend = createBackend({ host: true, options: { engines: { codex }, log: say },
      load: () => ({ createBackend: (o) => remote.createBackend({ ...o, dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000 }) }) });
  } else {
    backend = createBackend({ options: { engines: { codex }, log: say }, load: () => require(path.join(ROOT, 'src', 'engines', 'index.js')) });
  }
  assert.equal(backend.usesHost, host, host ? 'the window uses the conversation host' : 'the window runs its conversations itself');
  return {
    log, said, backend, host: theHost,
    /* What the host's state file gives the windows, read now. */
    alive: d ? H('alive.js').createAlive({ instancesDir: d.instances, everyMs: 0 }) : null,
    threadStarts: () => lines(log).filter((r) => r.method === 'thread/start'),
    async close() {
      await backend.dispose();
      if (theHost) await theHost.close({});
    },
  };
}

/* New Conversation's page: its conversation, made as chat/index.js newConversationId makes one with `waits`, and read
   as its page reads it once it opens. */
async function newPage(w) {
  const c = await w.backend.createSession('/w', { engine: 'codex', channel: 'A', standby: true, reopens: true });
  await c.history();
  return c;
}
/* The conversation its first message starts in its place (chat/index.js startFromStandby), sent that message. */
async function firstMessage(w, page) {
  const c = await w.backend.createSession('/w', { engine: 'codex', channel: 'A', replaces: page.id });
  await c.history();
  const end = await c.send('Fix the parser');
  assert.equal(end && end.type, 'turnEnd', 'the first message runs a turn');
  return c;
}

for (const host of [true, false]) {
  const where = host ? 'with the conversation host' : 'without the conversation host';

  test(`${where}, a new Codex conversation page asks Codex for no thread before its first message, and for one with it`, { timeout: 60000 }, async () => {
    const w = await windowWith(host);
    let page = null;
    let started = null;
    try {
      page = await newPage(w);
      assert.equal(page.standsBy(), true, 'the page\'s conversation waits for its first message');
      assert.deepEqual(w.threadStarts(), [], 'and Codex was asked for no thread for it');

      started = await firstMessage(w, page);
      assert.notEqual(started.id, page.id, 'the first message starts a conversation of its own');
      assert.equal(started.standsBy(), false, 'which does not wait');
      assert.deepEqual(w.threadStarts().map((r) => r.params.cwd), ['/w'], 'and Codex was asked for one thread, in the page\'s folder');
      page.dispose();
      page = null;
      assert.equal(w.threadStarts().length, 1, 'letting the page that waited go asks for none');
    } finally {
      if (page) page.dispose();
      if (started) started.dispose();
      await w.close();
    }
  });
}

test('with the conversation host, a page that waits for its first message is listed nowhere a conversation is, before that message and after it', { timeout: 60000 }, async () => {
  const w = await windowWith(true);
  let page = null;
  let started = null;
  try {
    const api = w.host.moduleApi();
    page = await newPage(w);
    const ids = (rows, key = 'id') => rows.map((r) => r[key]);
    assert.ok(api.record(`codex:${page.id}`), 'the host holds the page\'s conversation');
    /* The table has the rows of the engine's own list too, the stand-in's recorded threads among them. */
    assert.deepEqual(ids(api.sessions(), 'sessionId').filter((id) => id === page.id), [], 'its session table lists no conversation for the page');
    assert.deepEqual(ids(api.conversations()), [], 'nor do its open conversations');

    started = await firstMessage(w, page);
    assert.deepEqual(ids(api.sessions(), 'sessionId').filter((id) => id === page.id || id === started.id), [started.id],
      'once the first message starts its conversation, the session table lists that one and not the page');
    assert.deepEqual(ids(api.conversations()), [started.id], 'and so do its open conversations');

    /* The state file is written a moment after each change: once it names the conversation started, it was written
       after the page's conversation was made. */
    let listed = [];
    for (const until = Date.now() + 10000; Date.now() < until;) {
      listed = w.alive.list();
      if (listed.some((r) => r.sessionId === started.id)) break;
      await new Promise((r) => setTimeout(r, 25));
    }
    assert.deepEqual(listed.map((r) => [r.engine, r.sessionId]), [['codex', started.id]],
      'what the state file gives the windows has the conversation started and not the page');
    assert.equal(w.alive.engineOf(page.id), 'codex', 'though it still names the page\'s engine');

    const pageId = page.id;
    page.dispose();
    page = null;
    assert.deepEqual(ids(api.sessions(), 'sessionId').filter((id) => id === pageId || id === started.id), [started.id],
      'with the page let go, the session table still lists the conversation started and not the page');
    assert.deepEqual(ids(api.conversations()), [started.id], 'and so do the open conversations');
  } finally {
    if (page) page.dispose();
    if (started) started.dispose();
    await w.close();
  }
});
