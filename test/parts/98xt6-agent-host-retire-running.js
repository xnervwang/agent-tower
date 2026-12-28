// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation host that hands its conversations over one at a time to a host of its own build (host.js retire(),
 * here after that host took its lock as stale, as reviewLock() finds it) while one of them runs a turn that does not
 * end and another has a command running in the background. Nothing asks the earlier host to stop: the newer host
 * stops one of an older build only. Each conversation goes to the newer host as it runs, its program left to that host
 * (the engine's leaveOne()), which takes the program on (adoptLeft(), the engine's adopt()) before it opens the
 * conversation, and the earlier host exits, within the check's time. The folder of an instance whose process is gone
 * is removed once the earlier host has gone, as at a host's start. With the fake engine of test/fake-host-engine.js;
 * the earlier host runs in this process under the process number and start of a `sleep` of this check's, and the
 * programs it leaves are stand-ins the newer host's runners give once it has left them. Ids are made up.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, note, tmp, root, wait }) => {
  if (process.platform === 'win32') { note('the earlier host is a sleep process, which this check starts on Linux and macOS'); return; }
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { removeAside } = H('files.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const procStart = require(path.join(root, 'src', 'supervisors', 'proc-start.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const HOLD = 'hold';
  const deadPid = cp.spawnSync('true').pid;
  const s = cp.spawn('sleep', ['300'], { stdio: 'ignore' });
  const start = await until(() => procStart.startOf(s.pid), 5000);

  const base = tmp('retire-running');
  const d = dirs(base);
  const store = { records: new Map(), n: 0 };
  const logs = [];
  const hosts = [];
  const windows = [];
  /* The conversations the earlier host left to the newer one as they run, and what the newer host's engine was asked,
     in order: `session <id>` as it opens a conversation from its records, `adopt <id>` as it is given its program. */
  const left = new Set();
  const order = [];
  const holds = [];
  const engineFor = (tag) => {
    const fake = createFakeEngine({ store });
    const wrapped = new Map();
    /* HOLD begins a turn that works until it is let go of. */
    const wrap = (conv) => {
      if (wrapped.has(conv)) return wrapped.get(conv);
      const w = Object.create(conv);
      const subs = new Set();
      w.on = (fn) => { subs.add(fn); const off = conv.on(fn); return () => { subs.delete(fn); off(); }; };
      const emit = (ev) => { for (const fn of [...subs]) fn(ev); };
      w.send = (text, extra) => {
        if (text !== HOLD) return conv.send(text, extra);
        conv.status = 'working';
        emit({ type: 'turnStart', turnId: `hold-${conv.id}`, at: Date.now() });
        emit({ type: 'userMessage', text, at: Date.now() });
        return new Promise((resolve) => { holds.push({ id: conv.id, resolve }); });
      };
      wrapped.set(conv, w);
      return w;
    };
    const engine = {
      ...fake.engine,
      createSession: async (cwd) => wrap(await fake.engine.createSession(cwd)),
      session: async (id) => { if (tag === 'b') order.push(`session ${id}`); return wrap(await fake.engine.session(id)); },
      /* Its programs go on for the next host as it hands over. */
      suspend: async () => {},
    };
    if (tag === 'a') {
      /* A conversation goes with its program as it runs: the turn it runs goes on in that program, its send() ending
         here with nothing, as a program left to the next host ends it. */
      engine.leavesRunning = () => true;
      engine.leaveOne = async (id) => {
        left.add(String(id));
        for (const h of holds.filter((x) => x.id === id)) h.resolve(null);
        return true;
      };
    }
    if (tag === 'b') {
      engine.adopt = async (children) => {
        const out = [];
        for (const c of children) {
          order.push(`adopt ${c.kept.sessionId}`);
          out.push({ conv: wrap(await fake.engine.session(c.kept.sessionId)), replaysTurn: '' });
        }
        return { conversations: out, start() {} };
      };
    }
    return engine;
  };
  /* The newer host's runners: the programs the earlier host left, each once. */
  const given = new Set();
  const runnersOf = () => ({ setWriter() {}, count: () => 0, onGone: () => () => {}, stopAll: async () => {}, cleanup: async () => 0,
    inventory: async () => [...left].filter((id) => !given.has(id)).map((id) => { given.add(id); return { engine: 'opencode', child: { kept: { engine: 'opencode', sessionId: id }, pid: 0, stop() {}, follow() {} } }; }),
    spawn() { throw new Error('the check starts no program here'); } });
  const makeHost = (tag, more = {}) => {
    const engine = engineFor(tag);
    const h = createHost({ d, version: 't', build: 'b1', installed: 1, log: (l) => logs.push(`${tag}: ${l}`), idleConversationMs: 600000, idleHostMs: 600000, letGoSettleMs: 100,
      heldCheckMs: 50, makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => engine }) }),
      onExit: () => { h.exited = true; }, ...more });
    h.tag = tag;
    hosts.push(h);
    return h;
  };
  const window = () => {
    const w = remote.createBackend({ dirs: d, version: 't', build: 'b1', loadedAt: 100, installed: 1, reconnectMs: 100, connectMs: 3000, notice: () => {}, start: () => {},
      engines: { opencode: { channels: () => [], storageDir: base } } });
    windows.push(w);
    return w;
  };

  try {
    const a = makeHost('a', { pid: s.pid, start, checkMs: 600000 });
    eq(await a.listen(), { listening: true }, 'the first host listens');
    const wa = window();
    const busy = await wa.createSession(base, {});
    await busy.history();
    const bg = await wa.createSession(base, {});
    await bg.history();
    await wa.listSessions();
    const running = busy.send(HOLD);
    running.catch(() => {});
    await Promise.race([bg.send('leave'), wait(5000)]);
    const bKey = `opencode:${busy.id}`;
    const gKey = `opencode:${bg.id}`;
    await until(() => holds.length === 1 && a.busy(bKey) && a.busy(gKey));
    eq([a.busy(bKey), a.busy(gKey)], [true, true], 'in the first host one conversation runs a turn and the other has a command running in the background');

    /* The lock is taken as stale by a host of the same build, and the first host finds it so. */
    removeAside(d.lock);
    const b = makeHost('b', { runners: runnersOf() });
    eq(await b.listen(), { listening: true }, 'the host that took the lock listens');
    /* An instance whose process is gone, its folder left behind after the newer host started. */
    const goneDir = path.join(d.instances, 'deadbeefdeadbeef');
    fs.mkdirSync(goneDir, { recursive: true });
    fs.writeFileSync(path.join(goneDir, 'state.json'), JSON.stringify({ format: 1, instanceId: 'deadbeefdeadbeef', pid: deadPid, startedAt: 1, at: 1 }));
    fs.writeFileSync(path.join(goneDir, 'retiring.json'), JSON.stringify({ instanceId: 'deadbeefdeadbeef', pid: deadPid, socket: path.join(goneDir, 'host.sock'), build: 'b1', at: 1 }));
    if (typeof a.reviewLock === 'function') a.reviewLock();
    const exited = await until(() => a.exited, 10000);
    const homes = await until(() => [bKey, gKey].every((k) => { const r = b.records.get(k); return r && !r.relay; }), 5000);
    const mine = (id) => order.filter((o) => o.endsWith(` ${id}`));
    eq([!!exited, !!homes, [...left].sort(), mine(busy.id), mine(bg.id)],
      [true, true, [busy.id, bg.id].sort(), [`adopt ${busy.id}`], [`adopt ${bg.id}`]],
      'the first host leaves each conversation to the newer host with its program as it runs, the newer host takes the program on before it opens the conversation, and the first host exits');
    const cleaned = await until(() => !fs.existsSync(goneDir), 5000);
    eq([!!cleaned, fs.existsSync(path.join(d.instances, a.instanceId))], [true, false], 'the folder of an instance whose process is gone is removed once the earlier host has gone, and so is that host\'s own');
  } catch (e) {
    bad(`a host that hands over to one of its own build while its conversations run: ${(e && e.stack) || e}; host log: ${logs.slice(-30).join(' | ').slice(0, 4000)}`);
  } finally {
    for (const h of holds.splice(0)) h.resolve(null);
    for (const w of windows) await w.dispose();
    for (const h of hosts) if (!h.exited) await h.close();
    s.kill('SIGKILL');
  }
};
