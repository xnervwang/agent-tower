// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation started in the conversation host, answered, its tab closed and opened again with no message
 * sent, while the host still keeps it: the window's session list takes its last activity from what the host says of it
 * (src/agent-host/host.js snapOf), which is its last message or reply, not the moment the tab opened again. Codex's
 * conversation gives no lastActiveAt for a conversation started here (only for one opened again from its record), so
 * the snap falls back on the conversation's lastUserAt and lastReplyAt. Wired as main.js wires the host, with the
 * stand-in app-server of test/fake-codex-app-server.js; the window's session manager and the row as
 * chat/src/host/engine-source.js toSession draws it.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const { createContexts } = H('context.js');
  const remote = H('remote.js');
  const { createBackend } = require(path.join(root, 'src', 'engines', 'index.js'));
  const { createSessionManager } = require(path.join(root, 'chat', 'src', 'host', 'session-manager.js'));
  const { toSession } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const base = tmp('cxhostreopen-snap-time');
  const codexHome = path.join(base, 'codex-home');
  fs.mkdirSync(codexHome, { recursive: true });
  const d = dirs(base);
  const hostLog = [];
  const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
  const contexts = createContexts({ log: (l) => hostLog.push(l), spawn: runners.spawn, d });
  const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 600000, idleHostMs: 600000,
    makeBackend: () => createBackend({ engines: contexts.contexts(), log: (l) => hostLog.push(l) }), onConfigure: (p) => { contexts.update(p); }, onExit: () => {} });
  eq(await host.listen(), { listening: true }, 'a host with the Codex engine listens');
  const window = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000,
    engines: { codex: { channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { CODEX_HOME: codexHome } }], storageDir: base } } });
  /* The window's clock when the tab opens again: an hour after the turn, so that a row that took it shows as much. */
  let clock = Date.now();
  try {
    const conv = await window.createSession(base, {});
    const id = conv.id;
    const first = createSessionManager({ makeConversation: () => conv, now: () => clock });
    eq((await first.open(id)).ok, true, 'a new Codex conversation started in the host opens in a tab');
    await first.send(id, 'hello there');
    const answered = await until(() => (Number(conv.lastReplyAt) > 0 && first.snapshot(id) && first.snapshot(id).activity === 'stopped' ? conv.lastReplyAt : 0));
    eq(answered > 0, true, 'its turn is answered');
    /* The tab closes; the host keeps the conversation. */
    first.close(id);
    await until(() => (host.records.get(`codex:${id}`) || { clients: new Set([1]) }).clients.size === 0);
    eq(host.records.has(`codex:${id}`), true, 'the host keeps the conversation once its tab closed');
    clock = answered + 3600e3;
    const again = await window.session(id, { cwd: base });
    const second = createSessionManager({ makeConversation: () => again, now: () => clock });
    eq((await second.open(id)).ok, true, 'it opens again in a tab');
    await wait(300);
    const here = second.snapshot(id);
    eq([Number(again.lastActiveAt) || 0, here && here.lastActiveAt], [answered, answered],
      'opened again with no message sent, its last activity is its last reply, not the moment it opened again');
    const row = toSession({ id, title: 'Fix the parser', cwd: base, createdAt: answered - 1000, lastActiveAt: answered }, here, { untitled: '' });
    eq(row.lastActiveAt, answered, "its row keeps that time, as its time and its hover's Last active show it");
    second.close(id);
  } finally {
    await window.dispose();
    await host.close({});
  }
};
