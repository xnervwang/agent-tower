// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The connection a newer host keeps to an earlier build's host that hands its conversations over one at a time
 * (host.js relayedRecord(), relay.js, remote.js with options.relay). The earlier host ends a connection whose unsent
 * answers grow past its limit (wire.js write(), BUFFER_MAX; `bufferMax` here, so that the histories stay small), and
 * the newer host reads the histories there one at a time so that none comes behind another:
 *
 *   - a relayed conversation has an event while the earlier host writes the third of four long histories, and the
 *     earlier host ends the connection then; once it is back the newer host has every history whole, the connection
 *     ended that once;
 *   - the newer host's own word to the earlier host, whether it runs an OpenCode program (successorState), changes as
 *     a window configures it, here while the history it reads there has not come: it goes once that history has come.
 *
 * The moments are fixed by the checks. In the first, the earlier host's engine hears that the third conversation is
 * shown as the newer host attaches it to read its history (host.js noteState(), setShown), and the event comes in the
 * next turn of the event loop, after that host wrote the history and before it could send most of it: each history is
 * past what the system's socket buffer takes at once. In the second, the newer host's connection to the earlier host
 * is a stand-in (connectEarlier) whose history() waits until the check lets it go.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs, instanceDirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createClient } = H('client.js');
  const remote = H('remote.js');
  const handoff = H('handoff.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const OLD = 1000;
  const NEW = 2000;
  const HOLD = 'hold';
  const LIMIT = 256 * 1024;
  const LONG = 700 * 1024;
  const router = (engine) => () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => engine }) });

  /* ── An event while the third history is written ── */
  {
    const base = tmp('relay-cut-third');
    const d = dirs(base);
    const store = { records: new Map(), n: 0 };
    const logs = [];
    const hosts = [];
    const windows = [];
    const fakes = {};
    /* The turns HOLD began, by conversation id: end(reason). */
    const turns = new Map();
    /* What the earlier host's engine does as it is told whether a conversation is shown, by id. */
    const shown = new Map();
    const engineFor = (build) => {
      const fake = createFakeEngine({ store });
      fakes[build] = fake;
      const wrapped = new Map();
      /* HOLD begins a turn that runs until the check ends it, so that the earlier host keeps the conversation. */
      const wrap = (conv) => {
        if (wrapped.has(conv)) return wrapped.get(conv);
        const w = Object.create(conv);
        w.send = (text, extra) => {
          if (text !== HOLD) return conv.send(text, extra);
          const turnId = `hold${store.n += 1}`;
          conv.status = 'working';
          fake.emitTo(conv.id, { type: 'turnStart', turnId, at: Date.now() });
          fake.emitTo(conv.id, { type: 'userMessage', text, at: Date.now() });
          return new Promise((resolve) => {
            turns.set(conv.id, (reason) => {
              if (!turns.has(conv.id)) return;
              turns.delete(conv.id);
              conv.status = 'idle';
              const ev = { type: 'turnEnd', turnId, reason, at: Date.now() };
              fake.emitTo(conv.id, ev);
              resolve(ev);
            });
          });
        };
        w.abort = () => { const end = turns.get(conv.id); if (end) end('aborted'); conv.abort(); };
        if (build === 'b1') w.setShown = (on) => { const fn = shown.get(conv.id); if (fn) fn(on === true); };
        wrapped.set(conv, w);
        return w;
      };
      return { ...fake.engine, createSession: async (cwd) => wrap(await fake.engine.createSession(cwd)), session: async (id) => wrap(await fake.engine.session(id)) };
    };
    const makeHost = (build, installed) => {
      const h = createHost({ d, version: 't', build, installed, log: (l) => logs.push(`${build}: ${l}`), idleConversationMs: 600000, idleHostMs: 600000, letGoSettleMs: 100,
        ...(build === 'b1' ? { bufferMax: LIMIT } : { stopsEarlier: false }),
        makeBackend: router(engineFor(build)),
        onExit: () => { h.exited = true; } });
      h.build = build;
      hosts.push(h);
      return h;
    };
    const window = (build, loadedAt, installed) => {
      const w = remote.createBackend({ dirs: d, version: 't', build, loadedAt, installed, reconnectMs: 100, connectMs: 5000, notice: () => {},
        install: () => ({ main: path.join(base, `main-${build}.js`) }),
        start: () => {
          const claimed = handoff.claimedMain(d, { build, at: loadedAt, installed, version: 't' }, () => true);
          const b = claimed ? path.basename(claimed).slice(5, -3) : build;
          return makeHost(b, claimed ? handoff.readClaim(d).installed : installed).listen();
        },
        engines: { opencode: { channels: () => [], storageDir: base } } });
      windows.push(w);
      return w;
    };
    const newer = () => hosts.find((h) => h.build === 'b2' && !h.exited);
    const longOf = (rec) => !!rec && rec.ring.all().some((ev) => ev && ev.type === 'text' && String(ev.delta || '').length >= LONG);
    const drops = () => logs.filter((l) => /^b2: .*the connection to the earlier host dropped/.test(l)).length;
    try {
      const h1 = makeHost('b1', OLD);
      await h1.listen();
      const w1 = window('b1', 100, OLD);
      const cs = [];
      for (let i = 0; i < 4; i++) {
        const conv = await w1.createSession(base, {});
        await conv.history();
        const c = { id: conv.id, key: `opencode:${conv.id}` };
        conv.send(HOLD).catch(() => {});
        await until(() => turns.has(c.id));
        /* The window lets go of it, so that no window of the earlier host gets the long reply. */
        conv.dispose();
        await until(() => !!h1.records.get(c.key) && h1.records.get(c.key).clients.size === 0);
        fakes.b1.emitTo(c.id, { type: 'text', delta: `${String.fromCharCode(97 + i)}${'x'.repeat(LONG)}`, at: Date.now() });
        cs.push(c);
      }
      await until(() => cs.every((c) => longOf(h1.records.get(c.key))));
      let cut = false;
      shown.set(cs[2].id, (on) => {
        if (!on || cut) return;
        cut = true;
        setImmediate(() => fakes.b1.emitTo(cs[0].id, { type: 'text', delta: 'more', at: Date.now() }));
      });
      const w2 = window('b2', 200, NEW);
      await w2.listSessions();
      await until(() => newer() && cs.every((c) => newer().records.has(c.key)), 10000);
      await until(() => cs.every((c) => longOf(newer().records.get(c.key))), 10000);
      const h2 = newer();
      eq([cut, drops() > 0], [true, true], 'the earlier host ended the connection as the first conversation had an event while it wrote the third history');
      eq(cs.map((c) => !!h2 && longOf(h2.records.get(c.key))), [true, true, true, true], 'once the connection is back the newer host has each history whole');
      eq(drops(), 1, 'and the connection was ended that once');
      eq(logs.filter((l) => /^b1: ending the connection of process \d+: \d+ MB it has not read yet is past the limit$/.test(l)).length, 1,
        'the earlier host says once in its log why it ended the connection');
    } catch (e) {
      bad(`an event while the third history is written: ${(e && e.stack) || e}; host log: ${logs.slice(-25).join(' | ').slice(0, 4000)}`);
    } finally {
      for (const end of [...turns.values()]) end('endTurn');
      for (const w of windows) await w.dispose();
      for (const h of hosts) if (!h.exited) await h.close();
    }
  }

  /* ── The newer host's own word waits for the history being read ── */
  {
    const base = tmp('relay-word-in-turn');
    const d = dirs(base);
    const logs = [];
    /* The earlier host: an instance that hands its conversations over (retiring.json), whose process this one stands
       for, and the requests the newer host makes of it. */
    const iid = 'a1b2c3d4e5f60718';
    const inst = instanceDirs(d, iid);
    fs.mkdirSync(inst.dir, { recursive: true });
    fs.writeFileSync(inst.state, JSON.stringify({ pid: process.pid }));
    fs.writeFileSync(inst.retiring, JSON.stringify({ instanceId: iid, pid: process.pid, socket: path.join(base, 'earlier.sock'), build: 'b1', to: 'b2', at: Date.now() }));
    const asked = [];
    let historyAsked = false;
    let letGo = null;
    const reading = new Promise((r) => { letGo = r; });
    const conv = { id: 'ses_word', engine: 'opencode', cwd: base, title: 'hello', status: 'working', lastUserAt: 0, lastReplyAt: 0, lastActiveAt: 0,
      on: () => () => {}, history: () => { historyAsked = true; return reading; }, dispose() {} };
    const connectEarlier = (o) => ({
      async connect() { o.relay.onSuccessor({ conversations: [{ id: conv.id, engine: 'opencode', cwd: base }] }); },
      session: async () => conv,
      hostRequest: async (method, params) => { asked.push({ method, params }); return { ok: true }; },
      onDisconnect: () => {},
      caughtUp: () => Promise.resolve(),
      dispose: async () => {},
    });
    const fake = createFakeEngine();
    const h2 = createHost({ d, version: 't', build: 'b2', installed: NEW, log: (l) => logs.push(l), idleConversationMs: 600000, idleHostMs: 600000, stopsEarlier: false,
      connectEarlier, makeBackend: router(fake.engine), onExit: () => {} });
    const words = () => asked.filter((a) => a.method === 'successorState').map((a) => !!(a.params && a.params.opencode));
    let win = null;
    try {
      await h2.listen();
      await until(() => historyAsked);
      /* A window configures the newer host, whose engines are loaded then: it runs the OpenCode program now. */
      win = createClient({ d, version: 't', connectMs: 3000 });
      await win.request('configure', { engines: {} });
      eq([historyAsked, words()], [true, [false]], 'while the history read through the earlier host has not come, the newer host says nothing more to that host');
      letGo([{ type: 'turnStart', turnId: 't1', at: 1 }, { type: 'userMessage', text: 'hello', at: 1 }]);
      await until(() => words().length >= 2, 5000);
      eq(words(), [false, true], 'once it has come, the newer host tells the earlier host that it runs an OpenCode program');
    } catch (e) {
      bad(`the newer host's own word to the earlier host: ${(e && e.stack) || e}; host log: ${logs.slice(-25).join(' | ').slice(0, 4000)}`);
    } finally {
      if (win) win.close();
      await h2.close();
    }
  }
};
