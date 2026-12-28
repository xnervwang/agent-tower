// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window whose listing of conversations failed because no conversation host answered yet (src/agent-host/remote.js):
 * once a host answers, at the window's first connection as at a later one, the window says that the conversations
 * changed, so that each source lists them again. Without it the failed listing stands as an empty one until the
 * session list's next periodic read, a minute later: a conversation of the host engines closed in that minute has no
 * row to close, and a temporary one gets no countdown.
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

  const base = tmp('list-first-connect');
  const d = dirs(base);
  const fake = createFakeEngine();
  let host = null;
  /* start() starts nothing: the host is made below, as one a window started comes up after a while. */
  const w = remote.createBackend({ dirs: d, version: 't', build: '', reconnectMs: 100, connectMs: 300, start: () => {},
    engines: { opencode: { channels: () => [], storageDir: base } } });
  const heard = [];
  const sub = w.onDidChangeSessions((e) => heard.push(e || {}));
  try {
    const early = await w.listSessions().then((rows) => (Array.isArray(rows) ? rows.length : rows), (e) => `error ${e && e.code}`);
    eq(early, 0, 'with no host answering yet, the window\'s listing has no rows');

    host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 600000, idleHostMs: 600000,
      makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }) });
    await host.listen();
    heard.length = 0;
    /* The window's first connection, for something that changes no conversation. */
    await w.listModels().catch(() => []);
    const told = await until(() => heard.some((e) => !e.sessionId), 3000);
    eq(!!told, true, 'once a host answers at the window\'s first connection, the window says the conversations changed, as the listing before failed');

    /* One that listed well before its first connection is not told again. */
    const w2 = remote.createBackend({ dirs: d, version: 't', build: '', reconnectMs: 100, connectMs: 3000, start: () => {},
      engines: { opencode: { channels: () => [], storageDir: base } } });
    const heard2 = [];
    const sub2 = w2.onDidChangeSessions((e) => heard2.push(e || {}));
    try {
      await w2.listSessions();
      await wait(300);
      eq(heard2.filter((e) => !e.sessionId).length, 0, 'a window whose listing worked is not told that every conversation changed');
    } finally { sub2.dispose(); await w2.dispose(); }
  } finally {
    sub.dispose();
    await w.dispose();
    if (host) await host.close();
  }
};
