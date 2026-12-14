// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window's Codex settings changed while the conversation host runs, with the stand-in app-server: the window sends
 * them again (onDidChangeSettings of its Codex context), so that the next conversation the engine in the host starts
 * gets the new context window, and the engine names the open conversation that keeps the window it was loaded with.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const { createContexts } = H('context.js');
  const remote = H('remote.js');
  const { createBackend } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const base = tmp('codex-host-settings');
  const d = dirs(base);
  const log = path.join(base, 'requests.jsonl');
  const starts = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])
    .filter((r) => r.method === 'thread/start').map((r) => r.params.config && r.params.config.model_context_window);
  const hostLog = [];
  const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
  const contexts = createContexts({ log: (l) => hostLog.push(l), spawn: runners.spawn, d });
  const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, descendants: async () => 0, idleConversationMs: 60000, idleHostMs: 60000,
    makeBackend: () => createBackend({ engines: contexts.contexts(), log: (l) => hostLog.push(l) }), onConfigure: (p) => { contexts.update(p); }, onExit: () => {} });
  eq(await host.listen(), { listening: true }, 'a host with the Codex engine listens');
  const settings = { contextWindow: { 'gpt-test': 123456 }, skillsListBudget: 0, disabledSkills: [] };
  const heard = new Set();
  const window = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000,
    engines: { codex: { channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log } }], storageDir: base,
      codexSettings: () => ({ ...settings }),
      onDidChangeSettings: (fn) => { heard.add(fn); return { dispose: () => heard.delete(fn) }; } } } });
  try {
    const first = await window.createSession(base, {});
    eq(starts(), [123456], 'the first conversation gets the window of the settings the window started with');
    settings.contextWindow = { 'gpt-test': 234567 };
    eq(heard.size > 0, true, "the window listens for changes of its Codex settings");
    for (const fn of [...heard]) fn();
    await until(() => contexts.contexts().codex.codexSettings().contextWindow['gpt-test'] === 234567, 3000);
    const second = await window.createSession(base, {});
    eq(starts(), [123456, 234567], 'after a change the window sends its settings again, and the next conversation gets the new window');
    const engine = window.engine('codex');
    /* contextWindowsKept is the Codex engine's (src/engines/contract.js); an engine without it names none. */
    if (!engine || typeof engine.contextWindowsKept !== 'function') note('this Codex engine does not name the conversations that keep the window they were loaded with');
    else {
      const kept = await engine.contextWindowsKept();
      eq(Array.isArray(kept) ? kept.map((c) => [c.sessionId, c.window, c.next]) : kept, [[first.id, 123456, 234567]],
        'the engine in the host names the open conversation that keeps the window it was loaded with');
    }
    first.dispose();
    second.dispose();
  } finally {
    await window.dispose();
    await host.close({});
  }
};
