// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A row's `live` (src/engines/contract.js listSessions) between the conversation host and a window
 * (src/agent-host/remote.js): an engine that stops a conversation's program, which changes nothing but `live`, and
 * says so for that conversation alone reaches the window as a change of that conversation, and the window's next
 * listing has no `live`. Once the user stops the host, the listing the window keeps answering with has no `live`
 * either, since no program of the host runs any more.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const background = require(path.join(root, 'chat', 'src', 'host', 'background.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  const base = tmp('live-list');
  const d = dirs(base);
  const fake = createFakeEngine();
  /* The engine's rows are live for the ids in `running`, and it tells its listeners of a change of one conversation. */
  const running = new Set();
  const listeners = new Set();
  const { listSessions } = fake.engine;
  fake.engine.listSessions = async (...a) => (await listSessions(...a)).map((r) => (running.has(r.id) ? { ...r, live: true } : r));
  fake.engine.onDidChangeSessions = (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; };
  const changed = (e) => { for (const fn of [...listeners]) fn(e); };
  let exited = 0;
  const host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 600000, idleHostMs: 600000, onExit: () => { exited++; },
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }) });
  await host.listen();
  const w = remote.createBackend({ dirs: d, version: 't', build: '', reconnectMs: 100, connectMs: 5000, start: () => {},
    engines: { opencode: { channels: () => [], storageDir: base } } });
  const liveOf = async (id) => { const rows = await w.listSessions(); const r = Array.isArray(rows) ? rows.find((x) => x.id === id) : null; return r ? r.live : 'missing'; };
  try {
    const a = await w.createSession(base, {});
    await a.history();
    await a.send('hello');
    running.add(a.id);
    eq(await liveOf(a.id), true, 'a row its engine says is live is live in the window\'s listing');

    /* Its program stops: only `live` changes, and the engine says so for that conversation. */
    const heard = [];
    const sub = w.onDidChangeSessions((e) => heard.push(e));
    running.delete(a.id);
    changed({ sessionId: a.id });
    const told = await until(() => heard.some((e) => e && e.sessionId === a.id));
    sub.dispose();
    eq([!!told, await liveOf(a.id)], [true, undefined], 'the window hears of that conversation\'s change, and its next listing has no live');

    /* The user stops the host while the program runs again. */
    running.add(a.id);
    eq(await liveOf(a.id), true, 'live again once its program runs again');
    const command = { confirm: async () => true, tell: () => {}, askHost: (m) => remote.askHost(m, { d }), markStopped: () => remote.markStopped(d), unmark: () => remote.unmarkStopped(d) };
    await background.stopBackground(command);
    await until(() => exited === 1, 8000);
    const kept = await w.listSessions().catch((e) => e);
    const row = Array.isArray(kept) ? kept.find((x) => x.id === a.id) : null;
    eq([!!row, row && 'live' in row], [true, false], 'with the host stopped by the user, the listing the window keeps answering with still has the row, and no live');
  } finally {
    await w.dispose();
    if (!exited) await host.close();
  }
};
