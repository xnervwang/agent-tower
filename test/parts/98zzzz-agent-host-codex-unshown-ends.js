// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A command a Codex conversation left running detached ends while the conversation runs in the conversation host
 * (src/engines/codex/background.js, in the engine there): with no window attached, the conversation is told once in a
 * turn of its own; with a window attached, once as well; once the host has let go of it, not at all. Against the
 * stand-in app-server of test/fake-codex-app-server.js and real processes: a shell started with `setsid` from a shell
 * that exits, carrying the conversation's CODEX_THREAD_ID, which the engine finds in /proc. Linux only.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { withScansHere } = require('../lib/scan-here');

const checks = async ({ eq, bad, note, tmp, root, wait }) => {
  if (process.platform !== 'linux') { note('the host\'s Codex notices of detached commands are checked on Linux only: they are read from /proc'); return; }
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const { createContexts } = H('context.js');
  const remote = H('remote.js');
  const { createBackend } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 8000, step = 50) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const base = tmp('host-cx-ends');
  const codexHome = path.join(base, 'codex-home');
  fs.mkdirSync(codexHome, { recursive: true });
  const d = dirs(base);
  const hostLog = [];
  const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
  const contexts = createContexts({ log: (l) => hostLog.push(l), spawn: runners.spawn, d });
  let api = null;
  const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 600000, idleHostMs: 600000,
    makeBackend: () => createBackend({ engines: contexts.contexts(), log: (l) => hostLog.push(l) }), onConfigure: (p) => { contexts.update(p); }, onExit: () => {},
    modules: [(a) => { api = a; return { dispose() {} }; }] });
  await host.listen();
  const window = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000,
    engines: { codex: { channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { CODEX_HOME: codexHome } }], storageDir: base,
      codexSettings: () => ({ detachedEndNotices: true }) } } });
  const kids = [];
  const key = (id) => `codex:${id}`;
  const told = (events) => events.filter((e) => e.type === 'userMessage' && /left running detached/.test(String(e.text || '')));

  /* A conversation that has had a message, with a shell it left running detached; no window attached once `close`. */
  async function conversation(tag, { close }) {
    const conv = await window.createSession(base, {});
    const rec = host.records.get(key(conv.id));
    const events = [];
    rec.conv.on((ev) => events.push(ev));
    const seen = [];
    conv.on((ev) => seen.push(ev));
    await conv.pendingItems();
    await until(() => rec.clients.size > 0);
    await conv.send('hello');
    await until(() => events.some((e) => e.type === 'turnEnd'), 20000);
    const sh = cp.spawn('sh', ['-c', `setsid sh -c 'sleep 600; echo ${tag}' > /dev/null 2>&1 < /dev/null &`], { stdio: 'ignore', env: { ...process.env, CODEX_THREAD_ID: conv.id } });
    await new Promise((res) => sh.on('exit', res));
    if (close) { conv.dispose(); await until(() => rec.clients.size === 0); }
    const listed = await until(() => hostLog.find((l) => l.includes(conv.id) && l.includes(tag) && /listed as a command it left running detached/.test(l)), 40000, 200);
    const pid = listed ? Number((/\(pid (\d+)\)/.exec(listed) || [])[1]) || 0 : 0;
    return { id: conv.id, rec, events, seen, pid };
  }

  try {
    const [a, b, c] = await Promise.all([conversation('cx-a', { close: true }), conversation('cx-b', { close: false }), conversation('cx-c', { close: true })]);
    kids.push(a.pid, b.pid, c.pid);
    eq([a.pid > 0, b.pid > 0, c.pid > 0], [true, true, true], 'set up: each conversation\'s detached shell is listed as running');
    /* A shell not seen running has no pid to end, and what follows would only time out. */
    if (!(a.pid > 0 && b.pid > 0 && c.pid > 0)) return;
    api.close(key(c.id), {});
    await until(() => !host.records.has(key(c.id)));
    for (const x of [a, b, c]) { if (!(x.pid > 0)) continue; try { process.kill(-x.pid, 'SIGTERM'); } catch (_) { try { process.kill(x.pid, 'SIGTERM'); } catch (__) { /* gone */ } } }
    const both = await until(() => told(a.events).length > 0 && told(b.events).length > 0, 90000, 200);
    /* The turn the notice begins and the window's copy of its notice come after the notice; the pause after them is for
       a notice that should not come. */
    await until(() => a.events.filter((e) => e.type === 'turnStart').length >= 2 && told(b.seen).length > 0, 90000, 200);
    await wait(3000);
    eq([!!both, told(a.events).length, a.rec.clients.size, a.events.filter((e) => e.type === 'turnStart').length >= 2], [true, 1, 0, true],
      'with no window attached, the conversation running in the host is told once that its detached command ended, in a turn of its own');
    eq([told(b.events).length, told(b.seen).length], [1, 1], 'with a window attached, it is told once, and the window has that one notice');
    eq([host.records.has(key(c.id)), told(c.events).length], [false, 0], 'once the host has let go of the conversation, it is not told');
  } catch (e) {
    bad(`the host's Codex notices of detached commands: ${(e && e.stack) || e}; host log: ${hostLog.slice(-6).join(' | ').slice(0, 800)}`);
  } finally {
    for (const pid of kids) { if (!(pid > 0)) continue; try { process.kill(-pid, 'SIGKILL'); } catch (_) { try { process.kill(pid, 'SIGKILL'); } catch (__) { /* gone */ } } }
    await window.dispose();
    await host.close({});
  }
};

module.exports = withScansHere(checks, ['codexThreads']);
