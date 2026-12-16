// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host hands the environment of each window that connects after the first to the OpenCode engine's
 * restartForEnv(), which starts OpenCode again when what OpenCode reads from it differs (chat/src/opencode): a window
 * that connects with another AWS_PROFILE reaches it, the first window and one whose engine has no such call do not
 * fail. In temporary folders, with the fake engine of test/fake-host-engine.js.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createContexts } = H('context.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 15000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await wait(20); } };

  async function hostWith(engine) {
    const base = tmp('oc-env');
    const d = dirs(base);
    const contexts = createContexts({ d });
    const h = createHost({ d, version: 't', log: () => {},
      onConfigure: (p) => contexts.update(p), currentEnv: () => contexts.lastEnv(), withEnv: (env, fn) => contexts.withEnv(env, fn),
      makeBackend: () => createRouter({ engines: contexts.contexts(), loadEngine: () => ({ createEngine: () => engine }) }) });
    await h.listen();
    const windowOf = (profile) => remote.createBackend({ dirs: d, version: 't', build: '', start: () => {}, connectMs: 3000,
      engines: { opencode: { channels: () => [], storageDir: base } }, env: { ...process.env, AWS_PROFILE: profile } });
    return { h, windowOf };
  }

  {
    const fe = createFakeEngine();
    const asked = [];
    fe.engine.restartForEnv = (env) => { asked.push(env.AWS_PROFILE); return []; };
    const { h, windowOf } = await hostWith(fe.engine);
    const wa = windowOf('first');
    await wa.listSessions();
    eq(asked, [], 'the first window to connect loads the engines and restarts nothing');
    const wb = windowOf('second');
    await wb.listSessions();
    await until(() => asked.length);
    eq(asked, ['second'], "a window that connects later hands its environment to OpenCode's engine");
    await wa.dispose(); await wb.dispose();
    await h.close();
  }

  {
    const fe = createFakeEngine();
    const { h, windowOf } = await hostWith(fe.engine);
    const wa = windowOf('first');
    const wb = windowOf('second');
    await wa.listSessions();
    const rows = await wb.listSessions();
    eq(Array.isArray(rows), true, 'with an engine that has no restartForEnv, a window connects as before');
    await wa.dispose(); await wb.dispose();
    await h.close();
  }
};
