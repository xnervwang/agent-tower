// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host's state.json for a conversation whose turn ended with quiet replies only (src/agent-host/host.js),
 * with the fake engine of test/fake-host-engine.js and no window connected: its lastReplyAt stays at the last reply
 * that said something and quietAt says when the quiet turn ended, so that a window's list does not mark a supervisor's
 * quiet answer to a notice unread; a turn that says something moves lastReplyAt and drops quietAt.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  const base = tmp('host-quiet');
  const d = dirs(base);
  const fake = createFakeEngine();
  let api = null;
  const host = createHost({ d, version: 't', log: () => {}, idleHostMs: 60000, runsUnasked: () => false,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
    modules: [(a) => { api = a; return { dispose() {} }; }] });
  eq(await host.listen(), { listening: true }, 'the host listens');
  /* A window configures the engines and goes. */
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
  await w.listSessions();
  await w.dispose();
  await until(() => api.windows() === 0);
  const rowOf = (id) => {
    try {
      const file = fs.readdirSync(d.instances).map((n) => path.join(d.instances, n, 'state.json')).find((f) => fs.existsSync(f));
      return JSON.parse(fs.readFileSync(file, 'utf8')).conversations[`opencode:${id}`] || null;
    } catch (_) { return null; }
  };
  try {
    const A = (await api.create(base, {})).id;
    await api.send(`opencode:${A}`, 'first');
    const loud = await until(() => { const r = rowOf(A); return r && r.state === 'stopped' && r.lastReplyAt > 0 ? r : null; });
    const replied = loud ? loud.lastReplyAt : 0;
    eq([replied > 0, loud && 'quietAt' in loud], [true, false], 'a reply that says something: its time, and no quietAt');
    await wait(5);
    const before = Date.now();
    await api.send(`opencode:${A}`, `emit ${JSON.stringify([{ type: 'toolCall', id: 'c1', name: 'bash', input: {} }, { type: 'text', delta: '[[quiet]]' }])}`);
    const quiet = await until(() => { const r = rowOf(A); return r && r.quietAt > 0 ? r : null; }, 3000);
    eq(quiet && [quiet.lastReplyAt, quiet.quietAt >= before], [replied, true], 'a quiet turn keeps the last reply that said something and says when it ended');
    await api.send(`opencode:${A}`, 'again');
    const after = await until(() => { const r = rowOf(A); return r && r.lastReplyAt > replied && !('quietAt' in r) ? r : null; }, 3000);
    eq(!!after, true, 'a turn that says something moves the last reply and drops quietAt');
  } finally { await host.close({}); }
};
