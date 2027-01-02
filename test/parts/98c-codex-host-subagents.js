// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's sub-agents, for its agent map, through the conversation host with the stand-in app-server
 * (test/fake-codex/agents.js): the window's conversation offers subagents(), which the host answers from Codex, and the
 * window's Codex engine offers onDidChangeSubagents, which the host's engine fires (chat/src/host/codex-map.js uses both).
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const { createContexts } = H('context.js');
  const remote = H('remote.js');
  const { createBackend } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'agents.js');
  const base = tmp('codex-host-subagents');
  const d = dirs(base);
  const hostLog = [];
  const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
  const contexts = createContexts({ log: (l) => hostLog.push(l), spawn: runners.spawn, d });
  const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 60000, idleHostMs: 60000,
    makeBackend: () => createBackend({ engines: contexts.contexts(), log: (l) => hostLog.push(l) }), onConfigure: (p) => { contexts.update(p); }, onExit: () => {} });
  eq(await host.listen(), { listening: true }, 'a host with the Codex engine listens');
  const window = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000,
    engines: { codex: { channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra } }], storageDir: base } } });
  try {
    const made = await window.createSession(base, {});
    eq(typeof made.subagents, 'function', "the window's new conversation offers subagents(), as the host's does");
    /* The chat tab opens the conversation again by its id, as the window does after creating it. */
    const parent = await window.session(made.id, {});
    eq(typeof parent.subagents, 'function', 'and so does the conversation the tab opens');
    const engine = window.engine('codex');
    eq(!!engine && typeof engine.onDidChangeSubagents, 'function', "and the window's Codex engine its change event");
    const heard = [];
    const sub = engine.onDidChangeSubagents((e) => heard.push(e && e.sessionId));
    await parent.send('spawn');
    const cards = await until(async () => { const l = await parent.subagents(); return Array.isArray(l) && l.length ? l : null; }, 8000, 100);
    eq(Array.isArray(cards) ? cards.map((c) => [c.title, typeof c.dot, c.createdMs > 0]) : cards, [['Verify totals', 'string', true]],
      'the host answers with the sub-agent Codex lists, by the name Codex\'s background agents panel makes of its agent path');
    eq(await until(() => heard.includes(parent.id), 3000), true, 'and the window hears that its sub-agents changed');
    if (sub && typeof sub.dispose === 'function') sub.dispose();
    parent.dispose();
  } finally {
    await window.dispose();
    await host.close({});
  }
};
