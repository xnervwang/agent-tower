// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's wake-up in the conversation host (src/agent-host/host.js, src/engines/codex/wakeup.js): the host
 * tells the conversation whether a window is attached to it; while one is, its wake-up is work left for it, and once
 * none is, the wake-up is not sent and does not keep the host from closing the idle conversation. Wired as main.js wires
 * it, with the stand-in app-server of test/fake-codex-app-server.js.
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
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const base = tmp('codex-host-shown');
  const codexHome = path.join(base, 'codex-home');
  const plans = path.join(codexHome, 'plugins', 'data', 'agent-work-plan-agent-tower');
  fs.mkdirSync(plans, { recursive: true });
  const d = dirs(base);
  const hostLog = [];
  const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
  const contexts = createContexts({ log: (l) => hostLog.push(l), spawn: runners.spawn, d });
  const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 300, idleHostMs: 60000,
    makeBackend: () => createBackend({ engines: contexts.contexts(), log: (l) => hostLog.push(l) }), onConfigure: (p) => { contexts.update(p); }, onExit: () => {} });
  eq(await host.listen(), { listening: true }, 'a host with the Codex engine listens');
  const window = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000,
    engines: { codex: { channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { CODEX_HOME: codexHome } }], storageDir: base,
      codexSettings: () => ({ wakeUps: true }) } } });
  try {
    const conv = await window.createSession(base, {});
    const key = `codex:${conv.id}`;
    const rec = host.records.get(key);
    /* Set now, every hour: not due while the check runs, so nothing is sent. */
    const now = Date.now();
    fs.writeFileSync(path.join(plans, `${conv.id}.wakeup`), JSON.stringify({ thread: conv.id, everyMinutes: 60, prompt: 'Look again.', setAt: now / 1000, expiresAt: now / 1000 + 7 * 86400 }));
    const kinds = async () => ((await rec.conv.pendingItems()) || []).map((i) => i.kind);
    /* The window attaches to the conversation with its first request for it. */
    await conv.pendingItems();
    await until(() => rec.clients.size > 0);
    const shown = [rec.clients.size > 0, rec.conv.wakeup() && rec.conv.wakeup().open, await kinds()];
    conv.dispose();
    await until(() => rec.clients.size === 0);
    const hidden = [rec.conv.wakeup() && rec.conv.wakeup().open, await kinds()];
    const closed = await until(() => !host.records.has(key), 5000);
    eq([shown, hidden, closed], [[true, true, ['wakeUp']], [false, []], true],
      'while a window is attached the wake-up is work left for the conversation; once none is, it is not, and the idle conversation is closed');
  } finally {
    await window.dispose();
    await host.close({});
  }
};
