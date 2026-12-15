// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A side question and the pausing of prompt suggestions of a conversation in the conversation host
 * (src/agent-host/): a window asks through remote.js, the host asks its conversation with a signal of its own, which the
 * window's signal aborted withdraws, and the window gets what the conversation resolved to; pauseSuggestions reaches it.
 * A conversation with neither leaves both out of the window's.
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

  const base = tmp('host-side-q');
  const d = dirs(base);
  const fake = createFakeEngine();
  const asked = [];
  const paused = [];
  let asks = true;
  const made = fake.engine.createSession;
  fake.engine.createSession = async (cwd) => {
    const c = await made(cwd);
    if (!asks) return c;
    c.sideQuestion = async (q, o) => {
      asked.push({ q, history: o.history, signal: o.signal });
      if (q === 'wait') return new Promise((resolve) => o.signal.addEventListener('abort', () => resolve({ error: 'Side question cancelled', code: 'cancelled' }), { once: true }));
      return { response: `answer to ${q}`, synthetic: false };
    };
    c.pauseSuggestions = (p) => { paused.push(p); };
    return c;
  };
  const host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 60000, idleHostMs: 60000,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
    onExit: () => {} });
  eq(await host.listen(), { listening: true }, 'the host listens');
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
  try {
    const c = await w.createSession(tmp('host-side-q-cwd'), {});
    await c.history();
    eq([typeof c.sideQuestion, typeof c.pauseSuggestions], ['function', 'function'], "the window's conversation has both");
    const r = await c.sideQuestion('Why?', { history: [{ question: 'A?', response: 'a' }] });
    eq([r, asked[0].q, asked[0].history, typeof asked[0].signal.aborted], [{ response: 'answer to Why?', synthetic: false }, 'Why?', [{ question: 'A?', response: 'a' }], 'boolean'],
      'a side question through the host, with its history, and the answer back');
    const ctl = new AbortController();
    const waiting = c.sideQuestion('wait', { signal: ctl.signal });
    await until(() => asked.length === 2);
    ctl.abort();
    eq(await waiting, { error: 'Side question cancelled', code: 'cancelled' }, "the window's signal withdraws it in the host");
    eq(asked[1].signal.aborted, true, "the host's own signal is aborted");
    c.pauseSuggestions(true);
    c.pauseSuggestions(false);
    await until(() => paused.length === 2);
    eq(paused, [true, false], 'pauseSuggestions reaches the conversation');
    asks = false;
    const plain = await w.createSession(tmp('host-side-q-cwd2'), {});
    await plain.history();
    eq([typeof plain.sideQuestion, typeof plain.pauseSuggestions], ['undefined', 'undefined'], 'a conversation without them leaves both out');
  } finally {
    w.dispose();
    await host.close();
  }
};
