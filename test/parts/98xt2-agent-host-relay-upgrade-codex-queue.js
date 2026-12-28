// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation host of a newer build that has the earlier build's host stop all it has (host.js stopEarlier()), with
 * a conversation whose program keeps its own queue, as Codex's does (src/engines/codex/conversation.js): a message sent
 * while a turn runs waits in that queue, which is kept with the conversation, and a stopped turn leaves the rest of the
 * queue paused, as after the user's Stop (paused-queues.js), until resumeQueue() starts it again or a message starts a
 * turn, after which the queue goes on; a conversation opened again starts a queue no stop paused (restartQueue()), and
 * queued() gives the time a paused queue was paused (pausedAt). Where the app-server has no queue of its own, a message
 * sent while a turn runs waits in the conversation instead, which waiting() lists, with how many of the messages in
 * Codex's queue were sent before each (ahead), and takeBackWaiting() takes back, and the next turn takes it; a stopped
 * turn ends it unsent. The engine of test/fake-host-engine.js plays it, as the Codex
 * engine, in both hosts over one store of records and queues:
 *
 *   - the turn the earlier host stopped as it was asked to leaves the message queued behind it paused; that stop was not
 *     the user's, so the queue goes on in the newer host, and the message is answered there once;
 *   - a queue the user paused before the upgrade, behind a turn that no longer runs, stays paused;
 *   - the same two where the earlier host has gone before the newer host could read the conversation's history from
 *     it, so that the newer host never heard of the queue from there: the stopped one goes on there once, the user's
 *     stays paused;
 *   - so does one the user paused with a turn whose reply had asked a question, the conversation waiting on the user's
 *     answer as the upgrade comes;
 *   - where the newer host never heard of the queue from there, and a message also waited in the conversation itself
 *     behind the stopped turn, which Codex's queue did not take, the one the user sent first goes first: the message
 *     that waited, sent before the queued one, starts its turn before the queue goes on, even where turns start a
 *     moment after their message is sent; the queued one, sent first, goes on before the message that waited is sent,
 *     even where the turn the queue goes on with begins a moment after it was started, or its message leaves the queue
 *     at once and its turn begins a moment after: nothing is sent between;
 *   - so does the message that waited where the newer host heard of the queue from there, sent before the queued one;
 *   - a queue that goes on by itself as the conversation opens again, its message's turn running with nothing said yet:
 *     the message is not sent again from the newer host, and is answered once;
 *   - a queue the newer host cannot read: the message is not sent again from the newer host, so that it is never
 *     answered twice;
 *   - a message that waited in the earlier host's conversation, where the app-server has no queue, behind the turn that
 *     host stopped: it is sent once in the newer host, with what went with it, and answered once, without waiting
 *     on a queue that never comes;
 *   - one the earlier host's conversation cannot give: it is not answered twice.
 *
 * The moments are fixed by the checks: a turn is held until the check ends it or the host stops it, and the newer host's
 * read of a history through the earlier host (relay.js open(), then history()) is held until the earlier host has
 * exited, where a check says so.
 */
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const handoff = H('handoff.js');
  const relayModule = H('relay.js');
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
    const replied = (id, text) => ((store.records.get(id) || { events: [] }).events.filter((e) => e.type === 'text' && e.delta === `you said ${text}`).length);
    const queueOf = (id) => { if (!store.queues.has(id)) store.queues.set(id, { items: [], paused: false, pausedAt: 0 }); return store.queues.get(id); };
    let qn = 0;
    /* The conversations whose stopped turn leaves their queue as it was (noPause), and those whose queue the newer
       host's engine cannot read (unread). */
    const noPause = new Set();
    const unread = new Set();
    /* The conversations whose app-server has no queue (local), and those whose waiting messages the earlier build's
       conversation cannot give (untaken); what waits in each conversation, by build and id; and each message the newer
       build's conversations were sent, with what went with it. */
    const local = new Set();
    const untaken = new Set();
    /* The words that wait in the conversation even where the app-server has a queue, as a message Codex's queue did not
       take; and the conversations whose turns, in the newer build, start a moment after their message is sent, as an
       app-server's once it has read the turn/start of it, the queue staying paused meanwhile, unlike a turn Codex starts
       from its queue. */
    const waitsHere = new Set();
    const slowStart = new Set();
    /* The conversations whose queue, started again in the newer build (resumeQueue()), begins the turn of its next message
       a moment after, as Codex's does once it has read the thread/queue/start. */
    const lateQueueStart = new Set();
    /* The conversations whose queue, started again in the newer build, takes its next message out at once and begins
       that message's turn a moment after, as Codex may; each message the newer host sends to one in between (leftAt). */
    const leavesEarly = new Set();
    const leaving = new Set();
    const sentBetween = [];
    /* Set while a check makes a conversation: the sets the next one made goes into, before anything reads it. */
    const making = { into: [] };
    const waitingIn = new Map();
    const sentTo = [];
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
        /* The messages waiting in this conversation, where the app-server has no queue. */
        const here = [];
        waitingIn.set(`${build}:${conv.id}`, here);
        const nextHere = () => {
          const x = here.shift();
          if (x) w.send(x.text, x.extra, true).then(x.resolve);
        };
        /* The next queued message runs as a turn of its own, as Codex goes on with its queue. */
        const next = () => {
          const x = q().items.shift();
          if (!x) return;
          emitQueue();
          w.send(x.text, undefined, true).then((ev) => { if (x.resolve) x.resolve(ev); });
        };
        /* Opened again: the queue as Codex keeps it, started where no stop paused it (restartQueue()), as the history is
           read. */
        w.history = async (o) => {
          const r = await conv.history(o);
          /* An app-server with no queue gives none. */
          if (!local.has(conv.id)) emitQueue();
          if (!turn && !q().paused && q().items.length) next();
          return r;
        };
        /* `own`: one the conversation starts by itself, from its queue or from what waits in it. */
        w.send = (text, extra, own = false) => {
          if (build === 'b2') { sentTo.push({ id: conv.id, text, extra }); logs.push(`b2: test: sent ${conv.id} ${text}`); }
          if (build === 'b2' && !own && leaving.has(conv.id)) sentBetween.push({ id: conv.id, text });
          return sendIt(text, extra, own);
        };
        const sendIt = (text, extra, own) => {
          /* Each message waiting here or queued keeps the order it was sent in. */
          if (turn && (local.has(conv.id) || waitsHere.has(text))) {
            const messageId = `w${++qn}`;
            return new Promise((resolve) => { here.push({ messageId, text, extra, resolve, order: qn }); });
          }
          if (turn) {
            const id = `q${++qn}`;
            return new Promise((resolve) => { q().items.push({ id, text, resolve, order: qn }); emitQueue(); });
          }
          if (build === 'b2' && slowStart.has(conv.id) && !own) return wait(100).then(() => sendIt(text, extra, true));
          /* A turn that starts goes on with the queue after it, paused or not. */
          q().paused = false;
          q().pausedAt = 0;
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
              /* A stopped turn leaves the rest of the queue paused, as Codex's does, and ends what waits here unsent. */
              if (reason === 'aborted') for (const x of here.splice(0)) x.resolve({ type: 'turnEnd', turnId: '', reason: 'aborted', at: Date.now() });
              if (reason === 'aborted' && q().items.length) { if (!noPause.has(conv.id)) { q().paused = true; q().pausedAt = Date.now(); } emitQueue(); } else if (!q().paused) next();
              if (reason !== 'aborted') nextHere();
            };
            turns.set(conv.id, end);
          });
        };
        w.abort = () => { const end = turns.get(conv.id); if (end) end('aborted'); conv.abort(); };
        w.queued = () => {
          if (build === 'b2' && unread.has(conv.id)) throw new Error('thread/queue/list failed');
          const ev = queueEvent();
          delete ev.type;
          if (ev.paused) ev.pausedAt = q().pausedAt;
          return ev;
        };
        w.resumeQueue = async () => {
          if (turn || !q().items.length) return false;
          q().paused = false;
          q().pausedAt = 0;
          if (build === 'b2' && lateQueueStart.has(conv.id)) setTimeout(next, 100);
          else if (build === 'b2' && leavesEarly.has(conv.id)) {
            const x = q().items.shift();
            emitQueue();
            leaving.add(conv.id);
            setTimeout(() => { leaving.delete(conv.id); w.send(x.text, undefined, true).then((ev) => { if (x.resolve) x.resolve(ev); }); }, 100);
          } else next();
          return true;
        };
        w.waiting = () => {
          if (build === 'b1' && untaken.has(conv.id)) throw new Error('cannot give what waits');
          return here.map((x) => ({ messageId: x.messageId, text: x.text, attachments: [], ...(x.extra ? { extra: x.extra } : {}),
            ahead: q().items.filter((y) => !(y.order > x.order)).length }));
        };
        w.takeBackWaiting = async (messageId) => {
          const i = here.findIndex((x) => x.messageId === messageId);
          if (i < 0) return false;
          const [x] = here.splice(i, 1);
          x.resolve(null);
          return true;
        };
        wrapped.set(conv, w);
        return w;
      };
      return { ...fake.engine, id: 'codex', label: 'Codex',
        createSession: async (cwd) => { const c = wrap(await fake.engine.createSession(cwd)); for (const set of making.into) set.add(c.id); return c; },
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
    return { base, store, logs, hosts, apis, turns, said, replied, queueOf, noPause, unread, local, untaken, waitsHere, slowStart, lateQueueStart, leavesEarly, sentBetween, making, waitingIn, sentTo, makeHost, window, newer, tearDown };
  }
  /* A new conversation of window `w`, put into the sets `into` (k.local, k.untaken) as it is made. */
  const made = async (k, w, words, into = []) => {
    k.making.into = into;
    let conv;
    try { conv = await w.createSession(k.base, {}); } finally { k.making.into = []; }
    await conv.history();
    if (words) await conv.send(words);
    return { conv, key: `codex:${conv.id}`, id: conv.id };
  };
  const tail = (k) => k.logs.slice(-25).join(' | ').slice(0, 4000);
  /* The newer host reads a relayed conversation's history from the earlier host only after the requests asked before
     it (host.js earlierInTurn()), its stop among them, and the earlier host may have closed all it has by then: the read
     of each conversation put in `late` comes back only once the earlier host (`earlier()`) has exited, failing, so that
     the newer host never hears of its queue from there; `read` gets each id read so. restore() puts relay.js back. */
  /* The words of conversation `id`'s messages among `words`, in the order their turns began, and how many times each of
     `words` was said. */
  const turnOrder = (k, id, words) => {
    const all = (k.store.records.get(id) || { events: [] }).events.filter((e) => e.type === 'userMessage' && e.held !== true).map((e) => e.text);
    return [all.filter((t) => words.includes(t)), words.map((t) => k.said(id, t))];
  };
  const holdHistories = (earlier) => {
    const late = new Set();
    const read = new Set();
    const createRelay = relayModule.createRelay;
    relayModule.createRelay = (o) => {
      const rl = createRelay(o);
      const open = rl.open;
      rl.open = async (id, cwd) => {
        const c = await open(id, cwd);
        if (!late.has(String(id))) return c;
        const w = Object.create(c);
        w.history = async (opts) => {
          if (opts && Number.isInteger(opts.before)) return c.history(opts);
          await until(() => { const h = earlier(); return h && h.exited; }, 20000);
          read.add(String(id));
          throw Object.assign(new Error('no conversation host runs, and none is started now'), { code: 'notRunning' });
        };
        return w;
      };
      return rl;
    };
    return { late, read, restore: () => { relayModule.createRelay = createRelay; } };
  };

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
      /* Another the user paused the same way, whose stopped turn's reply had asked a question: the conversation waits on
         the user's answer, with no turn running. */
      const asks = await made(k, w1, 'hello');
      asks.running = asks.conv.send(HOLD);
      asks.running.catch(() => {});
      await until(() => k.turns.has(asks.id));
      asks.conv.send('left paused with a question').catch(() => {});
      await until(() => k.queueOf(asks.id).items.length === 1);
      await asks.conv.abort();
      await until(() => k.queueOf(asks.id).paused === true);
      const asking = k.hosts[0].records.get(asks.key).conv;
      asking.status = 'waiting';
      asking.waitingKind = 'question';
      asking.turnRunning = false;
      await wait(20);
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
      await until(() => here(busy) && here(paused) && here(asks) && here(goes) && here(unread), 15000);
      eq([h1.exited === true, here(busy), here(paused), here(asks), here(goes), here(unread)], [true, true, true, true, true, true], 'the earlier build\'s host stops its conversations and exits, and each opens in the newer host');
      await until(() => k.said(busy.id, 'queued in its program') === 1, 8000);
      await wait(300);
      eq([k.said(busy.id, 'queued in its program'), k.queueOf(busy.id).items.length], [1, 0],
        'the message queued in the program behind the turn the earlier host stopped is answered once in the newer host, its queue going on there');
      eq([k.said(paused.id, 'left paused by the user'), k.queueOf(paused.id).paused, k.queueOf(paused.id).items.length], [0, true, 1],
        'a queue the user paused before the upgrade stays paused');
      eq([k.said(asks.id, 'left paused with a question'), k.queueOf(asks.id).paused, k.queueOf(asks.id).items.length], [0, true, 1],
        'so does one the user paused with a turn whose reply asked a question, the conversation waiting on the answer as the upgrade came');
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

  {
    /* The read of these two histories through the earlier host comes back only once it has exited (holdHistories()). */
    const k = setUp('relay-codex-queue-unread');
    let h1 = null;
    const { late, read: readLate, restore } = holdHistories(() => h1);
    try {
      h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const busy = await made(k, w1, 'hello');
      late.add(busy.id);
      busy.running = busy.conv.send(HOLD);
      busy.running.catch(() => {});
      await until(() => k.turns.has(busy.id));
      busy.conv.send('queued, its history unread').catch(() => {});
      await until(() => k.queueOf(busy.id).items.length === 1);
      const paused = await made(k, w1, 'hello');
      late.add(paused.id);
      paused.running = paused.conv.send(HOLD);
      paused.running.catch(() => {});
      await until(() => k.turns.has(paused.id));
      paused.conv.send('paused by the user, its history unread').catch(() => {});
      await until(() => k.queueOf(paused.id).items.length === 1);
      await paused.conv.abort();
      await until(() => k.queueOf(paused.id).paused === true);
      await w1.dispose();
      const w2 = k.window('b2', 200, NEW);
      await w2.listSessions();
      await until(() => h1.exited, 15000);
      const h2 = k.newer();
      const here = (c) => !!h2 && !!h2.records.get(c.key) && !h2.records.get(c.key).relay;
      await until(() => here(busy) && here(paused), 15000);
      eq([h1.exited === true, readLate.has(busy.id), readLate.has(paused.id), here(busy), here(paused)], [true, true, true, true, true],
        'the earlier build\'s host stops its conversations and exits before the newer host has read their histories from it, and each opens in the newer host');
      await until(() => k.said(busy.id, 'queued, its history unread') === 1, 8000);
      await wait(300);
      eq([k.said(busy.id, 'queued, its history unread'), k.queueOf(busy.id).items.length], [1, 0],
        'the message queued behind the turn the earlier host stopped, whose history the newer host never read from there, is answered once in the newer host, its queue going on there');
      eq([k.said(paused.id, 'paused by the user, its history unread'), k.queueOf(paused.id).paused, k.queueOf(paused.id).items.length], [0, true, 1],
        'a queue the user paused before the upgrade stays paused the same way');
    } catch (e) {
      bad(`a queue behind a stopped turn whose history the newer host had not read: ${(e && e.stack) || e}; host log: ${tail(k)}`);
    } finally {
      restore();
      await k.tearDown();
    }
  }

  {
    /* As above, the newer host never hears of these two queues from the earlier host; a message also waits in each
       conversation itself behind the turn that host stops, one Codex's queue did not take. The one the user sent first
       goes first. */
    const k = setUp('relay-codex-queue-order');
    let h1 = null;
    const { late, read, restore } = holdHistories(() => h1);
    const order = (id, words) => turnOrder(k, id, words);
    try {
      h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      /* The message that waits was sent before the queued one; in the newer host a turn starts a moment after its
         message is sent, so that a queue going on meanwhile would come first. */
      const first = await made(k, w1, 'hello');
      late.add(first.id);
      k.slowStart.add(first.id);
      first.running = first.conv.send(HOLD);
      first.running.catch(() => {});
      await until(() => k.turns.has(first.id));
      k.waitsHere.add('waited, sent first');
      first.conv.send('waited, sent first').catch(() => {});
      await until(() => (k.waitingIn.get(`b1:${first.id}`) || []).length === 1);
      first.conv.send('queued, sent second').catch(() => {});
      await until(() => k.queueOf(first.id).items.length === 1);
      /* The queued one was sent before the message that waits. */
      const second = await made(k, w1, 'hello');
      late.add(second.id);
      second.running = second.conv.send(HOLD);
      second.running.catch(() => {});
      await until(() => k.turns.has(second.id));
      second.conv.send('queued, sent first').catch(() => {});
      await until(() => k.queueOf(second.id).items.length === 1);
      k.waitsHere.add('waited, sent second');
      second.conv.send('waited, sent second').catch(() => {});
      await until(() => (k.waitingIn.get(`b1:${second.id}`) || []).length === 1);
      /* The queued one sent first again, and the queue, once it goes on in the newer host, begins its turn a moment
         after: the message that waits is not sent in between. */
      const third = await made(k, w1, 'hello');
      late.add(third.id);
      k.lateQueueStart.add(third.id);
      third.running = third.conv.send(HOLD);
      third.running.catch(() => {});
      await until(() => k.turns.has(third.id));
      third.conv.send('queued, its turn begins late').catch(() => {});
      await until(() => k.queueOf(third.id).items.length === 1);
      k.waitsHere.add('waited behind the late turn');
      third.conv.send('waited behind the late turn').catch(() => {});
      await until(() => (k.waitingIn.get(`b1:${third.id}`) || []).length === 1);
      /* The same, where the queue's message leaves it at once as it goes on, and its turn begins a moment after. */
      const fourth = await made(k, w1, 'hello');
      late.add(fourth.id);
      k.leavesEarly.add(fourth.id);
      fourth.running = fourth.conv.send(HOLD);
      fourth.running.catch(() => {});
      await until(() => k.turns.has(fourth.id));
      fourth.conv.send('queued, out of the queue before its turn').catch(() => {});
      await until(() => k.queueOf(fourth.id).items.length === 1);
      k.waitsHere.add('waited behind the emptied queue');
      fourth.conv.send('waited behind the emptied queue').catch(() => {});
      await until(() => (k.waitingIn.get(`b1:${fourth.id}`) || []).length === 1);
      await w1.dispose();
      const w2 = k.window('b2', 200, NEW);
      await w2.listSessions();
      await until(() => h1.exited, 15000);
      const h2 = k.newer();
      const here = (c) => !!h2 && !!h2.records.get(c.key) && !h2.records.get(c.key).relay;
      await until(() => here(first) && here(second), 15000);
      eq([h1.exited === true, read.has(first.id), read.has(second.id), here(first), here(second)], [true, true, true, true, true],
        'the earlier build\'s host stops its conversations and exits before the newer host has read their histories from it, and each opens in the newer host');
      const one = ['waited, sent first', 'queued, sent second'];
      const two = ['queued, sent first', 'waited, sent second'];
      await until(() => [...one.map((t) => k.replied(first.id, t)), ...two.map((t) => k.replied(second.id, t))].every((n) => n === 1), 8000);
      await wait(300);
      eq(order(first.id, one), [one, [1, 1]],
        'the message that waited in the conversation, sent before the one queued in its program, starts its turn first in the newer host, and each is answered once');
      eq(order(second.id, two), [two, [1, 1]],
        'the message queued in the program, sent before the one that waited in the conversation, goes on first in the newer host, and each is answered once');
      const three = ['queued, its turn begins late', 'waited behind the late turn'];
      await until(() => here(third) && three.every((t) => k.replied(third.id, t) === 1), 8000);
      await wait(300);
      eq([read.has(third.id), ...order(third.id, three)], [true, three, [1, 1]],
        'so does one whose turn begins a moment after its queue goes on in the newer host: the message that waited is sent only once that turn has begun, and each is answered once');
      const four = ['queued, out of the queue before its turn', 'waited behind the emptied queue'];
      await until(() => here(fourth) && four.every((t) => k.replied(fourth.id, t) === 1), 8000);
      await wait(300);
      eq([read.has(fourth.id), k.sentBetween.filter((x) => x.id === fourth.id).map((x) => x.text), ...order(fourth.id, four)], [true, [], four, [1, 1]],
        'and one whose message leaves the queue at once as it goes on, its turn beginning a moment after: nothing is sent to it between, the message that waited is sent once that turn has begun, and each is answered once');
    } catch (e) {
      bad(`a queue and a message that waited in the conversation, behind a stopped turn whose history the newer host had not read: ${(e && e.stack) || e}; host log: ${tail(k)}`);
    } finally {
      restore();
      await k.tearDown();
    }
  }

  {
    /* The newer host has read the conversation's history from the earlier host, whose events showed its queue holding a
       message, and a message also waits in the conversation itself, sent before the queued one; in the newer host a
       turn starts a moment after its message is sent. The message that waits goes first all the same. */
    const k = setUp('relay-codex-queue-order-known');
    try {
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      const seen = await made(k, w1, 'hello');
      k.slowStart.add(seen.id);
      seen.running = seen.conv.send(HOLD);
      seen.running.catch(() => {});
      await until(() => k.turns.has(seen.id));
      k.waitsHere.add('waited, sent before the queued one');
      seen.conv.send('waited, sent before the queued one').catch(() => {});
      await until(() => (k.waitingIn.get(`b1:${seen.id}`) || []).length === 1);
      seen.conv.send('queued, its events seen').catch(() => {});
      await until(() => k.queueOf(seen.id).items.length === 1);
      await w1.dispose();
      const w2 = k.window('b2', 200, NEW);
      await w2.listSessions();
      await until(() => h1.exited, 15000);
      const h2 = k.newer();
      const here = (c) => !!h2 && !!h2.records.get(c.key) && !h2.records.get(c.key).relay;
      await until(() => here(seen), 15000);
      const known = k.logs.some((l) => l.startsWith(`b2: ${seen.key}: 1 message(s) waited in its program's queue as the earlier host stopped`));
      eq([h1.exited === true, known, here(seen)], [true, true, true],
        'the earlier build\'s host stops its conversations and exits, the newer host having read from it that the conversation\'s queue held a message, and it opens in the newer host');
      const words = ['waited, sent before the queued one', 'queued, its events seen'];
      await until(() => words.every((t) => k.replied(seen.id, t) === 1), 8000);
      await wait(300);
      eq(turnOrder(k, seen.id, words), [words, [1, 1]],
        'the message that waited in the conversation, sent before the one queued in its program, starts its turn first in the newer host, and each is answered once');
    } catch (e) {
      bad(`a queue whose events the newer host had, and a message that waited in the conversation before it: ${(e && e.stack) || e}; host log: ${tail(k)}`);
    } finally { await k.tearDown(); }
  }

  {
    const k = setUp('relay-codex-waiting');
    try {
      const h1 = k.makeHost('b1', OLD);
      await h1.listen();
      const w1 = k.window('b1', 100, OLD);
      /* A conversation whose app-server has no queue: a message sent while its turn runs waits in the conversation. */
      const waits = await made(k, w1, 'hello', [k.local]);
      waits.running = waits.conv.send(HOLD);
      waits.running.catch(() => {});
      await until(() => k.turns.has(waits.id));
      const files = [{ path: '/w/notes.txt', name: 'notes.txt' }];
      waits.conv.send('waited in the conversation', { files }).catch(() => {});
      await until(() => (k.waitingIn.get(`b1:${waits.id}`) || []).length === 1);
      /* One whose waiting message the earlier build's conversation cannot give. */
      const kept = await made(k, w1, 'hello', [k.local, k.untaken]);
      kept.running = kept.conv.send(HOLD);
      kept.running.catch(() => {});
      await until(() => k.turns.has(kept.id));
      kept.conv.send('waited but not given').catch(() => {});
      await until(() => (k.waitingIn.get(`b1:${kept.id}`) || []).length === 1);
      await w1.dispose();
      const w2 = k.window('b2', 200, NEW);
      await w2.listSessions();
      await until(() => h1.exited, 15000);
      const h2 = k.newer();
      const here = (c) => !!h2 && !!h2.records.get(c.key) && !h2.records.get(c.key).relay;
      await until(() => here(waits) && here(kept), 15000);
      eq([h1.exited === true, here(waits), here(kept)], [true, true, true], 'the earlier build\'s host stops its conversations and exits, and each opens in the newer host');
      const words = 'waited in the conversation';
      await until(() => k.replied(waits.id, words) === 1, 8000);
      await wait(600);
      const sent = k.sentTo.filter((x) => x.id === waits.id && x.text === words);
      eq([k.said(waits.id, words), k.replied(waits.id, words), sent.length, sent.length ? sent[0].extra : null], [1, 1, 1, { files }],
        'a message that waited in the earlier host\'s conversation behind the turn that host stopped is sent once in the newer host, with its files, and answered once');
      /* Its app-server has no queue, so none ever comes: the message is not held back for it. */
      const sentAt = k.logs.findIndex((l) => l === `b2: test: sent ${waits.id} ${words}`);
      const gaveUp = k.logs.findIndex((l) => l.startsWith(`b2: ${waits.key}: its queue could not be read`));
      eq([sentAt >= 0, gaveUp < 0 || sentAt < gaveUp], [true, true], 'it is sent without waiting for a queue of its program, which has none');
      await wait(300);
      eq(k.said(kept.id, 'waited but not given') <= 1, true, `one the earlier host's conversation cannot give is not answered twice (sent ${k.said(kept.id, 'waited but not given')} time(s))`);
    } catch (e) {
      bad(`a message that waited in the conversation behind a stopped turn: ${(e && e.stack) || e}; host log: ${tail(k)}`);
    } finally { await k.tearDown(); }
  }
};
