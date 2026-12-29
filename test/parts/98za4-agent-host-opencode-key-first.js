// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The OpenCode options a window gives the conversation host carry the Bedrock API key the window reads from VS Code's
 * secret storage as it starts (chat/src/host/provider-config.js `ready`). The first configure of a connection waits for
 * that read (src/agent-host/remote.js settingsRead), so the host starts OpenCode with the key and the read asks for no
 * restart: a window that starts with the settings OpenCode already runs with restarts nothing. A read that takes longer
 * than the wait lets the configure go without the key, and the window then gives the host the options again with it, in
 * a restart, once the key is read. The host is a stand-in client (remote.js makeClient); the key is made up.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const remote = require(path.join(root, 'src', 'agent-host', 'remote.js'));
  const { dirs } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const { createProviderConfig, SECRET_KEY } = require(path.join(root, 'chat', 'src', 'host', 'provider-config.js'));
  const until = async (f, ms = 3000) => { const end = Date.now() + ms; for (;;) { const v = f(); if (v) return v; if (Date.now() > end) return null; await wait(10); } };
  const KEY = 'ABSKkey-made-up-0005';

  /* A window whose stored key is read `readMs` after it starts, its configure waiting at most `waitMs` for that, and the
     requests it makes of the host: [method, params]. */
  function windowWith(label, { readMs, waitMs }) {
    let give = null;
    const read = new Promise((r) => { give = r; });
    const secrets = { get: (k) => (k === SECRET_KEY ? read : Promise.resolve(undefined)) };
    const conf = { 'bedrock.region': 'us-east-1' };
    const vscode = { workspace: { getConfiguration: () => ({ get: (k) => conf[k] }), onDidChangeConfiguration: () => ({ dispose() {} }) }, window: {} };
    const sent = [];
    let window = null;
    /* As chat/index.js: a change of these options restarts OpenCode through the backend. */
    const settings = createProviderConfig({ vscode, secrets, restart: (o) => window.restart(o), baseEnv: {} });
    const client = {
      connected: true, hello: { capabilities: ['yield', 'received'] },
      request: async (method, params) => { sent.push([method, params]); return method === 'configure' ? {} : null; },
      onNotification: () => ({ dispose() {} }),
      onReconnect: () => ({ dispose() {} }),
      onDisconnect: () => ({ dispose() {} }),
      ensure: async () => {}, close: () => {}, nudge: () => {},
    };
    const state = { deps: null };
    window = remote.createBackend({ dirs: dirs(tmp(`opencode-key-first-${label}`)), version: 't', start: () => {}, ready: settings.ready, readyWaitMs: waitMs,
      makeClient: (d) => { state.deps = d; return client; },
      /* As chat/index.js OWN_CONTEXT.opencode: what the window gives the backend to start OpenCode with. Without
         handOut(), as before, that was options(). */
      engines: { opencode: { channels: () => [], storageDir: tmp(`opencode-key-first-${label}-store`), opencode: () => (settings.handOut || settings.options)() } } });
    setTimeout(() => give(KEY), readMs);
    const init = state.deps.init({}, async (method, params) => { sent.push([method, params]); return {}; });
    const keyIn = (o) => (o && o.env ? o.env.AWS_BEARER_TOKEN_BEDROCK || '' : '');
    const configures = () => sent.filter(([m]) => m === 'configure').map(([, p]) => keyIn(p.engines.opencode.opencode));
    const restarts = () => sent.filter(([m]) => m === 'restart').map(([, p]) => keyIn(p.opencode));
    return { init, settings, configures, restarts, window };
  }

  // The key is read after the window connected: the configure waits for it.
  {
    const w = windowWith('late', { readMs: 150, waitMs: 3000 });
    await w.init;
    await w.settings.ready;
    await wait(50);
    eq([w.configures(), w.restarts()], [[KEY], []],
      'a key read after the window connected: the first configure waits for it and carries it, and the read restarts nothing');
  }

  // The read outlasts the wait: the configure goes without the key, and the key follows in a restart.
  {
    const w = windowWith('slow', { readMs: 400, waitMs: 100 });
    await w.init;
    eq(w.configures(), [''], 'a read that outlasts the wait: the configure goes without the key');
    await w.settings.ready;
    eq(await until(() => w.restarts().length), 1, 'once the key is read the window asks the host to restart OpenCode');
    eq([w.configures(), w.restarts()], [[''], [KEY]], 'and gives it the options with the key, once');
  }
};
