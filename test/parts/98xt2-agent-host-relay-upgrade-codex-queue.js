// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation host of a newer build that has the earlier build's host stop all it has (host.js stopEarlier()), with
 * a conversation whose program keeps its own queue, as Codex's does (src/engines/codex/conversation.js): a message sent
 * while a turn runs waits in that queue, which is kept with the conversation, and a stopped turn leaves the rest of the
 * queue paused, as after the user's Stop (paused-queues.js), until resumeQueue() starts it again or a message starts a
 * turn, after which the queue goes on; a conversation opened again starts a queue no stop paused (restartQueue()). The
 * engine of test/fake-host-engine.js plays it, as the Codex engine, in both hosts over one store of records and queues:
 *
 *   - the turn the earlier host stopped as it was asked to leaves the message queued behind it paused; that stop was not
 *     the user's, so the queue goes on in the newer host, and the message is answered there once;
 *   - a queue the user paused before the upgrade, behind a turn that no longer runs, stays paused;
 *   - a queue that goes on by itself as the conversation opens again, its message's turn running with nothing said yet:
 *     the message is not sent again from the newer host, and is answered once;
 *   - a queue the newer host cannot read: the message is not sent again from the newer host, so that it is never
 *     answered twice.
 *
 * The moments are fixed by the checks: a turn is held until the check ends it or the host stops it.
 */
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const handoff = H('handoff.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const OLD = 1000;
  const NEW = 2000;
  const HOLD = 'hold';

  function setUp(name) {
    const base = tmp(name);
    const d = dirs(base);
    /* The records, and each conversation's queue: { items: [{ id, text }], paused }, by id, as Codex keeps them. */
    const store = { records: new Map(), n: 0, queues: new Map() };
    const logs = [];
    const hosts = [];
    const apis = {};
    const turns = new Map();
    const said = (id, text) => ((store.records.get(id) || { events: [] }).events.filter((e) => e.type === 'userMessage' && e.text === text && e.held !== true).length);
    const queueOf = (id) => { if (!store.queues.has(id)) store.queues.set(id, { items: [], paused: false }); return store.queues.get(id); };
    let qn = 0;
    /* The conversations whose stopped turn leaves their queue as it was (noPause), and those whose queue the newer
       host's engine cannot read (unread). */
    const noPause = new Set();
    const unread = new Set();
    const engineFor = (build) => {
      const fake = createFakeEngine({ store });
      const wrapped = new Map();
      const wrap = (conv) => {
        if (wrapped.has(conv)) return wrapped.get(conv);
        const w = Object.create(conv);
        w.engine = 'codex';
        let turn = null;
        const stored = (ev) => fake.emitTo(conv.id, ev);
        const q = () => queueOf(conv.id);
        const queueEvent = () => ({ type: 'queue', items: q().items.map((x) => ({ id: x.id, text: x.text })), ...(q().paused && q().items.length ? { paused: 'interrupted' } : {}) });
        const emitQueue = () => stored({ ...queueEvent(), at: Date.now() });
        /* The next queued message runs as a turn of its own, as Codex goes on with its queue. */
        const next = () => {
          const x = q().items.shift();
          if (!x) return;
          emitQueue();
          w.send(x.text).then((ev) => { if (x.resolve) x.resolve(ev); });
        };
        /* Opened again: the queue as Codex keeps it, started where no stop paused it (restartQueue()), as the history is
           read. */
        w.history = async (o) => {
          const r = await conv.history(o);
          emitQueue();
          if (!turn && !q().paused && q().items.length) next();
          return r;
        };
        w.send = (text, extra) => {
          if (turn) {
            const id = `q${++qn}`;
            return new Promise((resolve) => { q().items.push({ id, text, resolve }); emitQueue(); });
          }
          /* A turn that starts goes on with the queue after it, paused or not. */
          q().paused = false;
          if (!text.startsWith(HOLD)) return conv.send(text, extra).then((ev) => { if (!turn && q().items.length) next(); return ev; });
          const turnId = `hold${store.n += 1}`;
          conv.status = 'working';
          stored({ type: 'turnStart', turnId, at: Date.now() });
          stored({ type: 'userMessage', text, at: Date.now() });
          return new Promise((resolve) => {
            turn = { turnId };
            const end = (reason) => {
              if (!turn || turn.turnId !== turnId) return;
              conv.status = 'idle';
              const ev = { type: 'turnEnd', turnId, reason, at: Date.now() };
              stored(ev);
              turn = null;
              turns.delete(conv.id);
              resolve(ev);
              /* A stopped turn leaves the rest of the queue paused, as Codex's does. */
              if (reason === 'aborted' && q().items.length) { if (!noPause.has(conv.id)) q().paused = true; emitQueue(); } else if (!q().paused) next();
            };
            turns.set(conv.id, end);
          });
        };
        w.abort = () => { const end = turns.get(conv.id); if (end) end('aborted'); conv.abort(); };
        w.queued = () => {
          if (build === 'b2' && unread.has(conv.id)) throw new Error('thread/queue/list failed');
          const ev = queueEvent();
          delete ev.type;
          return ev;
        };
        w.resumeQueue = async () => {
          if (turn || !q().items.length) return false;
          q().paused = false;
          next();
          return true;
        };
        wrapped.set(conv, w);
        return w;
      };
      return { ...fake.engine, id: 'codex', label: 'Codex',
        createSession: async (cwd) => wrap(await fake.engine.createSession(cwd)),
        session: async (id) => wrap(await fake.engine.session(id)) };
    };
    const makeHost = (build, installed) => {
      const engine = engineFor(build);
      const h = createHost({ d, version: 't', build, installed, log: (l) => logs.push(`${build}: ${l}`), idleConversationMs: 600000, idleHostMs: 600000, letGoSettleMs: 100,
        makeBackend: () => createRouter({ engines: { codex: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => engine }) }),
        modules: [(a) => { apis[build] = a; return { dispose() {} }; }],
        onExit: () => { h.exited = true; } });
      h.build = build;
      hosts.push(h);
      return h;
    };
    const windows = [];
    const window = (build, loadedAt, installed) => {
      const w = remote.createBackend({ dirs: d, version: 't', build, loadedAt, installed, reconnectMs: 100, connectMs: 5000, notice: () => {},
        install: () => ({ main: path.join(base, `main-${build}.js`) }),
        start: () => {
          const claimed = handoff.claimedMain(d, { build, at: loadedAt, installed, version: 't' }, () => true);
          const b = claimed ? path.basename(claimed).slice(5, -3) : build;
          return makeHost(b, claimed ? handoff.readClaim(d).installed : installed).listen();
        },
        engines: { codex: { channels: () => [], storageDir: base, codexSettings: () => ({}) } } });
      windows.push(w);
      return w;
    };
    const newer = () => hosts.find((h) => h.build === 'b2' && !h.exited);
    const tearDown = async () => {
      for (const end of [...turns.values()]) end('endTurn');
      for (const w of windows) await w.dispose();
      for (const h of hosts) if (!h.exited) await h.close();
    };
    return { base, store, logs, hosts, apis, turns, said, queueOf, noPause, unread, makeHost, window, newer, tearDown };
  }
  const made = async (k, w, words) => {
    const conv = await w.createSession(k.base, {});
    await conv.history();
    if (words) await conv.send(words);
    return { conv, key: `codex:${conv.id}`, id: conv.id };
  };
  const tail = (k) => k.logs.slice(-25).join(' | ').slice(0, 4000);

  {
    const k = setUp('relay-codex-queue');
    try {
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const busy = await made(k, w1, 'hello');
      busy.running = busy.conv.send(HOLD);
      busy.running.catch(() => {});
      await until(() => k.turns.has(busy.id));
      busy.conv.send('queued in its program').catch(() => {});
      await until(() => k.queueOf(busy.id).items.length === 1);
      /* Another whose queue the user paused: its turn was stopped before the upgrade, with a message left queued. */
      const paused = await made(k, w1, 'hello');
      paused.running = paused.conv.send(HOLD);
      paused.running.catch(() => {});
      await until(() => k.turns.has(paused.id));
      paused.conv.send('left paused by the user').catch(() => {});
      await until(() => k.queueOf(paused.id).items.length === 1);
      await paused.conv.abort();
      await until(() => k.queueOf(paused.id).paused === true);
      /* One whose queue its stopped turn leaves as it was, so that it goes on by itself as the conversation opens again,
         with a message whose turn is held. */
      const goes = await made(k, w1, 'hello');
      k.noPause.add(goes.id);
      goes.running = goes.conv.send(HOLD);
      goes.running.catch(() => {});
      await until(() => k.turns.has(goes.id));
      goes.conv.send(`${HOLD} the queued words`).catch(() => {});
      await until(() => k.queueOf(goes.id).items.length === 1);
      /* One whose queue the newer host cannot read. */
      const unread = await made(k, w1, 'hello');
      k.unread.add(unread.id);
      unread.running = unread.conv.send(HOLD);
      unread.running.catch(() => {});
      await until(() => k.turns.has(unread.id));
      unread.conv.send('queued but not read').catch(() => {});
      await until(() => k.queueOf(unread.id).items.length === 1);
      /* The window reloads as the newer build: what it had sent is the host's now. */
      await w1.dispose();
      const w2 = k.window('b2', 200, NEW);
      await w2.listSessions();
      await until(() => h1.exited, 15000);
      const h2 = k.newer();
      const here = (c) => !!h2 && !!h2.records.get(c.key) && !h2.records.get(c.key).relay;
      await until(() => here(busy) && here(paused) && here(goes) && here(unread), 15000);
      eq([h1.exited === true, here(busy), here(paused), here(goes), here(unread)], [true, true, true, true, true], 'the earlier build\'s host stops its conversations and exits, and each opens in the newer host');
      await until(() => k.said(busy.id, 'queued in its program') === 1, 8000);
      await wait(300);
      eq([k.said(busy.id, 'queued in its program'), k.queueOf(busy.id).items.length], [1, 0],
        'the message queued in the program behind the turn the earlier host stopped is answered once in the newer host, its queue going on there');
      eq([k.said(paused.id, 'left paused by the user'), k.queueOf(paused.id).paused, k.queueOf(paused.id).items.length], [0, true, 1],
        'a queue the user paused before the upgrade stays paused');
      const words = `${HOLD} the queued words`;
      await until(() => k.turns.has(goes.id) && k.said(goes.id, words) === 1, 8000);
      await wait(600);
      const end = k.turns.get(goes.id);
      if (end) end('endTurn');
      await wait(600);
      for (const e of [...k.turns.entries()].filter(([id]) => id === goes.id)) e[1]('endTurn');
      await wait(300);
      eq([k.said(goes.id, words), k.queueOf(goes.id).items.length], [1, 0],
        'a queue that goes on by itself as the conversation opens again: its message, whose turn ran with nothing said yet, is not sent again, and is answered once');
      await wait(300);
      eq(k.said(unread.id, 'queued but not read') <= 1, true, `a queue the newer host cannot read: its message is not sent again from there (sent ${k.said(unread.id, 'queued but not read')} time(s))`);
    } catch (e) {
      bad(`a queue kept by the program behind a stopped turn: ${(e && e.stack) || e}; host log: ${tail(k)}`);
    } finally { await k.tearDown(); }
  }
};
