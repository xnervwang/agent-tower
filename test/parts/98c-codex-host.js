// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex engine in the conversation host (src/agent-host/), wired as main.js wires it, with the stand-in app-server
 * of test/fake-codex-app-server.js: a window that sends Codex to the host starts a conversation and gets its turn and
 * its pending list; the app-server runs in a runner, which the engine counts as its own; the window's Codex settings
 * reach the engine; and the conversation is closed when idle once nothing is pending.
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
  const base = tmp('codex-host');
  const d = dirs(base);
  const log = path.join(base, 'requests.jsonl');
  const hostLog = [];
  const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
  const contexts = createContexts({ log: (l) => hostLog.push(l), spawn: runners.spawn, d });
  const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, descendants: async () => 0, idleConversationMs: 300, idleHostMs: 60000,
    makeBackend: () => createBackend({ engines: contexts.contexts(), log: (l) => hostLog.push(l) }), onConfigure: (p) => { contexts.update(p); }, onExit: () => {} });
  eq(await host.listen(), { listening: true }, 'a host with the Codex engine listens');
  const settings = { contextWindow: { 'gpt-test': 123456 }, skillsListBudget: 0, disabledSkills: [] };
  eq(remote.HOST_ENGINES.includes('codex'), true, 'Codex is one of the engines that run in the conversation host');
  const window = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000,
    engines: { codex: { channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log } }], storageDir: base, codexSettings: () => settings } } });
  try {
    const conv = await window.createSession(base, {});
    const seen = [];
    conv.on((ev) => seen.push(ev));
    await conv.send('hello');
    await until(() => seen.some((e) => e.type === 'pending'));
    eq([conv.engine, seen.some((e) => e.type === 'turnEnd'), (seen.find((e) => e.type === 'pending') || {}).items],
      ['codex', true, []], 'a Codex conversation through the host runs a turn, and the window gets its pending list, empty here');
    const rec = host.records.get(`codex:${conv.id}`);
    const server = rec && rec.conv && rec.conv._server;
    const parent = (pid) => { try { const st = fs.readFileSync(`/proc/${pid}/stat`, 'utf8'); return Number(st.slice(st.lastIndexOf(')') + 2).split(' ')[1]); } catch (_) { return 0; } };
    const argv = (pid) => { try { return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0'); } catch (_) { return []; } };
    if (process.platform === 'linux' && server) {
      eq(argv(parent(server.pid)).some((a) => a.endsWith('runner.js')), true, "the app-server's parent is a runner: it started through ctx.spawn");
    }
    /* Another window looking at an app-server the host started: the conversation host is a live Agent Tower host. */
    {
      const { holderKind, HOST_ENV } = require(path.join(root, 'src', 'engines', 'codex', 'holders.js'));
      const proc = tmp('codex-host-proc');
      const put = (pid, cmdline, extra = {}) => {
        fs.mkdirSync(path.join(proc, String(pid)), { recursive: true });
        fs.writeFileSync(path.join(proc, String(pid), 'cmdline'), cmdline.join('\0') + '\0');
        fs.writeFileSync(path.join(proc, String(pid), 'stat'), `${pid} (x) S ${extra.ppid || 1} 0 0`);
        if (extra.env) fs.writeFileSync(path.join(proc, String(pid), 'environ'), extra.env.join('\0') + '\0');
      };
      put(5000, ['/usr/bin/node', '/home/u/.agent-tower/host/1.0.0-0123456789ab/src/agent-host/main.js', '--home', '/home/u/.agent-tower']);
      put(5050, ['/usr/bin/node', '/home/u/.agent-tower/runner/1/runner.js'], { ppid: 5000 });
      put(5100, ['/usr/bin/codex', 'app-server'], { ppid: 5050, env: [`${HOST_ENV}=5000`] });
      /* The host's own app-server is read from the real /proc, which only Linux has; elsewhere the host records say it. */
      const own = server && process.platform === 'linux' ? holderKind(server.pid, { hostPid: process.pid }) : 'agentTowerHere';
      eq([holderKind(5100, { proc, hostPid: 4000 }), holderKind(5100, { proc, hostPid: 5000 }), own],
        ['agentTower', 'agentTowerHere', 'agentTowerHere'],
        'an app-server the conversation host started in a runner is a live Agent Tower one to another process, and its own to the host');
    }
    /* The engine's and the conversation's further calls and fields reach the window through the host. */
    const view = window.engine('codex');
    const rows = await view.statusRows();
    eq([Array.isArray(rows) && rows.some((r) => /^Codex program/.test(r)), view.canTemporary(), typeof view.pauseGoal, typeof view.onDidChangeWakeups, typeof view.nothingSuch],
      [true, true, 'function', 'function', 'undefined'],
      "the engine's own calls (statusRows here) and change events reach the window, its abilities come with the host's meta, and a name it does not list is not there");
    eq([typeof conv.compact, conv.goal(), conv.runsUnasked(), await conv.pendingItems(), await conv.removeWakeup()],
      ['function', null, false, [], false],
      "the conversation's own calls go to the host and its fields come with its snap");
    /* Account & usage: the window answers at once from what it keeps, and asks the host for the rest. */
    view.accountInfo('');
    const account = await until(() => view.accountInfo(''), 5000);
    eq(Array.isArray(account && account.rows), true, "Codex's part of Account & usage reaches the window from the engine in the host");
    const requests = fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    const start = requests.find((r) => r.method === 'thread/start');
    eq(start && start.params.config && start.params.config.model_context_window, 123456, "the window's Codex settings reach the engine in the host");
    conv.dispose();
    await until(() => !host.records.get(`codex:${conv.id}`), 5000);
    eq(host.records.has(`codex:${conv.id}`), false, 'with no window showing it and nothing pending, the host closes the idle conversation');
  } finally {
    await window.dispose();
    await host.close({});
  }
};
