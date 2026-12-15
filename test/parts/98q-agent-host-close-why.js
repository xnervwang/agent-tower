// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host closing a conversation (src/agent-host/host.js closeRecord) tells its engine why, in
 * dispose({ why }) (src/engines/contract.js): no window showed it for the idle time with nothing pending, it was
 * deleted, or the host stopped. A window that opens again a conversation whose tab closed while the host kept it gets
 * that same record: the engine is not asked to open it again, so no program starts for it.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  const base = tmp('close-why');
  const d = dirs(base);
  const logs = [];
  const fake = createFakeEngine();
  /* What each dispose() of a conversation was given, and how often the engine was asked to open one. */
  const disposals = [];
  let opened = 0;
  const wrap = (c) => {
    if (!c || c.wrapped) return c;
    const dispose = c.dispose;
    c.wrapped = true;
    c.dispose = (o) => { disposals.push([c.id, o === undefined ? 'none' : o]); return dispose.call(c, o); };
    return c;
  };
  const { createSession, session } = fake.engine;
  fake.engine.createSession = async (...a) => wrap(await createSession(...a));
  fake.engine.session = async (...a) => { opened++; return wrap(await session(...a)); };
  const host = createHost({ d, version: 't', log: (l) => logs.push(l), idleConversationMs: 300, idleHostMs: 600000,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }) });
  await host.listen();
  const w = remote.createBackend({ dirs: d, version: 't', build: '', reconnectMs: 100, connectMs: 5000, start: () => {},
    engines: { opencode: { channels: () => [], storageDir: base } } });
  const whyOf = (id) => { const x = disposals.find(([k]) => k === id); return x ? x[1] : null; };
  let closedHost = false;
  try {
    /* Its tab closes while the host keeps it, and a window opens it again. */
    const a = await w.createSession(base, {});
    await a.history();
    await a.send('pend');
    const key = `opencode:${a.id}`;
    const rec = host.records.get(key);
    a.dispose();
    await wait(100);
    const before = opened;
    const a2 = await w.session(a.id);
    await a2.history();
    eq([host.records.get(key) === rec, opened - before, (await a2.send('hello')).reason], [true, 0, 'endTurn'],
      'a window that opens again a conversation the host kept after its tab closed gets the same record, and the engine is not asked to open it');

    /* Closed for being idle. */
    await a2.send('unpend');
    a2.dispose();
    await until(() => !host.records.has(key), 3000);
    const idleLine = logs.find((l) => l.startsWith(`closing ${key}: `)) || '';
    eq([whyOf(a.id), idleLine], [{ why: 'nothing pending and not shown for 0 min' }, `closing ${key}: nothing pending and not shown for 0 min`],
      'closing an idle conversation tells its engine why, in the words of the host\'s log');

    /* Deleted. */
    const b = await w.createSession(base, {});
    await b.history();
    await b.send('pend');
    await w.deleteSession(b.id).catch(() => {});
    await until(() => !host.records.has(`opencode:${b.id}`), 3000);
    eq(whyOf(b.id), { why: 'the conversation was deleted' }, 'deleting one tells its engine it was deleted');

    /* The host stops. */
    const c = await w.createSession(base, {});
    await c.history();
    await c.send('pend');
    await w.dispose();
    await host.close();
    closedHost = true;
    eq(whyOf(c.id), { why: 'the conversation host stopped' }, 'stopping the host tells each engine the host stopped');
  } finally {
    if (!closedHost) { await w.dispose(); await host.close(); }
  }
};
