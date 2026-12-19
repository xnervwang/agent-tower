// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A temporary conversation whose tab closed, in the conversation host (src/agent-host/host.js, closed-temps.js): a turn
 * it begins with no window showing it, as a prompt its program scheduled, is stopped as it starts, and the host's log
 * says why; once the user keeps it, its turns run as any other's. Against the scripted engine of
 * test/fake-host-engine.js, made-up ids, and the session list's record written as a window writes it.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { sourceIdOf } = H('alive.js');
  const store = require(path.join(root, 'src', 'session-store.js'));
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const base = tmp('host-closed-temp-turn');
  const shared = tmp('host-closed-temp-shared');
  const d = dirs(base);
  const fake = createFakeEngine();
  const lines = [];
  const host = createHost({ d, version: 't', log: (l) => lines.push(l), idleConversationMs: 60000, idleHostMs: 60000, shared,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
    onExit: () => {} });
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [] , storageDir: base } } });
  const record = store.createStore({ dir: path.join(shared, store.STORE_DIR), key: '0123456789abcdef', now: Date.now });
  try {
    await host.listen();
    const c = await w.createSession(base, {});
    await c.history();
    await c.send('hello');
    const id = c.id;
    const conv = await until(() => fake.live.get(id) || null);
    await until(() => conv.status === 'idle');
    c.dispose();
    await until(() => { const r = host.records.get(`opencode:${id}`); return r && r.clients.size === 0; });
    const aborts = [];
    const abort0 = conv.abort.bind(conv);
    conv.abort = () => { aborts.push(Date.now()); return abort0(); };

    const t0 = Date.now();
    record.setTemp([[sourceIdOf('opencode'), id]], { by: 'user', addedAt: t0 - 60000, closedAt: t0 - 1000, deleteAt: t0 + 599000 });
    record.flush();
    fake.emitTo(id, { type: 'turnStart', turnId: 'own-1', at: Date.now(), unsolicited: true });
    const stopped = await until(() => aborts.length === 1, 3000);
    eq([!!stopped, lines.some((l) => l.includes('stopping the turn own-1') && l.includes('temporary conversation whose tab closed'))], [true, true],
      'a turn a closed temporary conversation begins with no window showing it is stopped as it starts, and the log says why');
    eq(host.records.has(`opencode:${id}`), true, 'and the host keeps the conversation, its program and work, for the deletion to stop');

    record.setTemp([[sourceIdOf('opencode'), id]], null);
    record.flush();
    fake.emitTo(id, { type: 'turnStart', turnId: 'own-2', at: Date.now(), unsolicited: true });
    await wait(300);
    eq(aborts.length, 1, 'once it is kept, a turn it begins on its own runs');
  } finally {
    record.dispose();
    await w.dispose();
    await host.close();
  }
};
