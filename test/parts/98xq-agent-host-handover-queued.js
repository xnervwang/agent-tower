// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation host asked to hand over to a newer build while a turn runs with a message queued behind it, the turn
 * ending as the host waits for it, with the fake engine of test/fake-host-engine.js in this process, each case on its
 * own set of folders. The engine is played as Codex's: it cannot leave its programs to the next host (no suspend()), a
 * message sent while a turn runs waits in the program's queue (a `queue` event lists it), and the program starts it as
 * a turn of its own a moment after the turn before it has ended, which the host hears only as that turn's turnStart:
 *
 *   - the queued message starts a turn as Codex starts one (its turnStart, then the queue read without it): the host
 *     hands over only once that turn has ended, and the message is answered once;
 *   - the queue read without the message comes back before its turnStart, as on a slow machine: the same;
 *   - a queue the user's stop paused starts nothing by itself: the host hands over at once;
 *   - a queued message whose turn does not start at all is waited for only so long (turnDueMs);
 *   - an engine that leaves its programs but drops the messages held behind its turn (suspendDropsHeld, as OpenCode's),
 *     whose conversation says when its program took a message (takenSignal): a held message taken up holds the
 *     hand-over until the program has taken it;
 *   - a host without the capability to wait for a queued message (a release before it): a window of a newer build asks
 *     it to hand over only once no conversation whose engine cannot leave its programs is busy.
 *
 * The moments are fixed by the checks: a turn is held until the check lets it end, and the turn that takes a queued
 * message starts by itself after it, as the program would.
 */
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  /* What a send gave: nothing for a message sent, null for one dropped, else the turn's end. */
  const what = (end) => (typeof end === 'string' ? end : end === undefined ? 'sent' : end === null ? 'dropped' : end.type);
  const OLD = 1000;
  const NEW = 2000;
  /* The message whose turn works until the check lets it end. */
  const HOLD = 'hold';

  /*
   * One case. `suspends` and `dropsHeld` as in 98x-agent-host-handover-busy.js; `taken` gives the conversations
   * takenSignal. A message sent while a turn runs is queued (unless `holdsBack`, where it is held behind the turn as
   * OpenCode's engine shows it: a userMessage `held`); once the turn before it has ended the program starts it after
   * `startMs` (a pass of the event loop when 0), its turn answering after `replyMs`. With `listFirst` the queue read
   * without it comes before its turnStart; with `noStart` it never starts.
   */
  function setUp(name, { suspends = false, dropsHeld = false, taken = false, holdsBack = false, listFirst = false, noStart = false, startMs = 0, replyMs = 150,
    capabilities, turnDueMs } = {}) {
    const base = tmp(name);
    const d = dirs(base);
    const fake = createFakeEngine();
    if (taken) fake.engine.takenSignal = true;
    const counts = { queuedStarted: 0, queuedAnswered: 0, queuedCut: 0, suspended: 0, taken: 0 };
    const holds = [];
    const wrapped = new Map();
    let qn = 0;
    const wrap = (conv) => {
      if (wrapped.has(conv)) return wrapped.get(conv);
      const w = Object.create(conv);
      const emit = (ev) => fake.emitTo(conv.id, ev);
      /* The program's queue: [{ item, resolve }]. */
      const queue = [];
      const listQueue = (paused) => emit({ type: 'queue', items: queue.map((q) => q.item), ...(paused ? { paused: 'interrupted' } : {}) });
      /* Its program takes a held message up: shown without `held`, and taken once the program says so. */
      const takeUp = (q) => {
        emit({ type: 'userMessage', text: q.item.text, messageId: q.item.id, at: Date.now() });
        q.takenUp = true;
      };
      w.giveTaken = () => { for (const q of queue) if (q.takenUp && !q.given) { q.given = true; counts.taken += 1; emit({ type: 'userMessageTaken', messageId: q.item.id }); } };
      /* The program starts the next message waiting in its queue as a turn of its own. */
      const runQueued = () => {
        const q = queue[0];
        if (!q || noStart) return;
        if (conv.disposed) { queue.shift(); q.resolve(null); return; }
        if (listFirst) { queue.shift(); listQueue(); queue.unshift(q); }
        const begin = () => {
          queue.shift();
          if (conv.disposed) { q.resolve(null); return; }
          counts.queuedStarted += 1;
          const turnId = `q${counts.queuedStarted}`;
          conv.status = 'working';
          emit({ type: 'turnStart', turnId, at: Date.now() });
          if (holdsBack) takeUp(q);
          else emit({ type: 'userMessage', text: q.item.text, at: Date.now() });
          if (!listFirst && !holdsBack) listQueue();
          if (holdsBack) emit({ type: 'queue', messageIds: queue.map((x) => x.item.id) });
          setTimeout(() => {
            if (conv.disposed) {
              counts.queuedCut += 1;
              fake.records.get(conv.id).events.push({ type: 'turnEnd', turnId, reason: 'aborted', at: Date.now() });
              q.resolve(null);
              return;
            }
            if (holdsBack && !q.given) w.giveTaken();
            emit({ type: 'text', delta: `answered ${q.item.text}` });
            conv.status = 'idle';
            const end = { type: 'turnEnd', turnId, reason: 'endTurn', at: Date.now() };
            emit(end);
            counts.queuedAnswered += 1;
            q.resolve(end);
            runQueued();
          }, replyMs);
        };
        if (startMs > 0) setTimeout(begin, startMs); else setImmediate(begin);
      };
      const endHeld = (h, how) => {
        conv.status = 'idle';
        if (how === 'letGo') { h.resolve(null); return; }
        const end = { type: 'turnEnd', turnId: h.turnId, reason: how === 'stop' ? 'aborted' : 'endTurn', at: Date.now() };
        emit(end);
        h.resolve(end);
        if (how === 'stop') { if (queue.length) listQueue(true); return; }
        runQueued();
      };
      w.endHeld = (how = 'end') => { for (const h of holds.splice(0)) endHeld(h, how); };
      w.send = (text, extra) => {
        if (text === HOLD) {
          const turnId = `hold${holds.length + 1}`;
          conv.status = 'working';
          emit({ type: 'turnStart', turnId, at: Date.now() });
          emit({ type: 'userMessage', text, at: Date.now() });
          emit({ type: 'text', delta: 'working on it' });
          return new Promise((resolve) => holds.push({ turnId, resolve }));
        }
        if (conv.status === 'working' || queue.length) {
          return new Promise((resolve) => {
            const item = { id: `q-${conv.id}-${++qn}`, text: String(text), mine: true };
            queue.push({ item, resolve });
            if (holdsBack) {
              emit({ type: 'userMessage', text: item.text, messageId: item.id, held: true, at: Date.now() });
              emit({ type: 'queue', messageIds: queue.map((x) => x.item.id) });
            } else listQueue();
          });
        }
        return conv.send(text, extra);
      };
      w.abort = () => { if (holds.length) w.endHeld('stop'); else conv.abort(); };
      w.dispose = (o) => {
        conv.dispose(o);
        for (const h of holds.splice(0)) h.resolve(null);
      };
      wrapped.set(conv, w);
      return w;
    };
    const engine = {
      ...fake.engine,
      createSession: async (cwd) => wrap(await fake.engine.createSession(cwd)),
      session: async (id) => wrap(await fake.engine.session(id)),
      ...(suspends ? { suspend: async () => { counts.suspended += 1; } } : {}),
      ...(dropsHeld ? { suspendDropsHeld: true } : {}),
    };
    const logs = [];
    const hosts = [];
    const makeHost = (build, installed, more = {}) => {
      const h = createHost({ d, version: 't', build, installed, log: (l) => logs.push(l), idleConversationMs: 600000, idleHostMs: 600000,
        makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => engine }) }),
        ...(turnDueMs ? { turnDueMs } : {}), ...more,
        onExit: () => { h.exited = true; } });
      h.build = build;
      hosts.push(h);
      return h;
    };
    const windows = [];
    const window = (build, loadedAt, installed, more = {}) => {
      const w = remote.createBackend({ dirs: d, version: 't', build, loadedAt, installed, reconnectMs: 100, connectMs: 5000, notice: () => {},
        install: () => ({ main: path.join(base, `main-${build}.js`) }),
        start: () => makeHost(build, installed, { capabilities }).listen(),
        engines: { opencode: { channels: () => [], storageDir: base } }, ...more });
      windows.push(w);
      return w;
    };
    const askOver = () => remote.askHost('yield', { d, params: { build: 'b2', loadedAt: 200, installed: NEW, version: 't' } });
    const tearDown = async () => {
      for (const c of wrapped.values()) c.endHeld('letGo');
      for (const w of windows) await w.dispose();
      for (const h of hosts) if (!h.exited) await h.close();
    };
    return { base, d, fake, counts, logs, hosts, makeHost, window, askOver, tearDown, convOf: (h, id) => h.records.get(`opencode:${id}`).conv };
  }

  /* A held turn in host h1 of build b1 with message `words` queued behind it, a newer build asking h1 to hand over. */
  async function queuedBehind(k, words, { ask = true } = {}) {
    const h1 = k.makeHost('b1', OLD);
    await h1.listen();
    const w1 = k.window('b1', 100, OLD);
    const c = await w1.createSession(k.base, {});
    await c.history();
    const key = `opencode:${c.id}`;
    const held = c.send(HOLD);
    await until(() => h1.busy(key));
    const queued = c.send(words);
    await until(() => k.logs.some((l) => /took a message \((queued|held)\)/.test(l)));
    const asked = ask ? await k.askOver() : null;
    return { h1, w1, c, key, held, queued, asked };
  }
  const late = (p, ms) => Promise.race([p, wait(ms).then(() => 'unanswered')]);

  /* ── The queued message starts its turn as Codex starts one ── */
  for (const listFirst of [false, true]) {
    const label = listFirst ? 'the queue read without the queued message comes back before its turn starts' : 'the queued message\'s turn starts as Codex starts it';
    const k = setUp(listFirst ? 'queued-list-first' : 'queued-started', { listFirst, startMs: listFirst ? 40 : 0 });
    try {
      const s = await queuedBehind(k, 'the queued words');
      eq(s.asked, { yielding: false }, `${label}: while a turn of an engine that cannot leave its programs runs with a message queued behind it, a newer build's request has the host wait`);
      k.convOf(s.h1, s.c.id).endHeld();
      const heldEnd = await late(s.held, 3000);
      const queuedEnd = await late(s.queued, 5000);
      await until(() => s.h1.exited, 5000);
      eq([what(heldEnd), what(queuedEnd), k.counts.queuedStarted, k.counts.queuedAnswered, k.counts.queuedCut], ['turnEnd', 'turnEnd', 1, 1, 0],
        `${label}: the turn ends, and the turn the program starts for the queued message runs to its end, answered once, before the host goes`);
      eq(s.h1.exited === true, true, `${label}: then the host hands over`);
    } catch (e) {
      bad(`${label}: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }

  /* ── A queue the user's stop paused starts nothing: the host hands over at once ── */
  {
    const k = setUp('queued-paused');
    try {
      const s = await queuedBehind(k, 'the paused words');
      eq(s.asked, { yielding: false }, 'a paused queue: the host waits while the turn runs');
      k.convOf(s.h1, s.c.id).abort();
      await until(() => s.h1.exited, 3000);
      eq([s.h1.exited === true, k.counts.queuedStarted], [true, 0], 'once the user stops the turn and its queue waits paused, the host hands over, with nothing started');
    } catch (e) {
      bad(`a paused queue at a hand-over: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }

  /* ── A queued message whose turn never starts is waited for only so long ── */
  {
    const k = setUp('queued-never', { noStart: true, turnDueMs: 400 });
    try {
      const s = await queuedBehind(k, 'the words that never start');
      const at = Date.now();
      k.convOf(s.h1, s.c.id).endHeld();
      await until(() => s.h1.exited, 5000);
      const took = Date.now() - at;
      eq([s.h1.exited === true, took >= 300], [true, true], 'with no turn starting for a queued message, the host waits for it a while and then hands over');
    } catch (e) {
      bad(`a queued message that never starts: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }

  /* ── suspendDropsHeld, with takenSignal: a held message taken up holds until its program took it ── */
  {
    const k = setUp('held-taken-up', { suspends: true, dropsHeld: true, taken: true, holdsBack: true, replyMs: 2000 });
    try {
      const s = await queuedBehind(k, 'the held words');
      eq(s.asked, { yielding: false }, 'a message held behind the turn of an engine whose suspend() drops it: the host waits');
      const conv = k.convOf(s.h1, s.c.id);
      conv.endHeld();
      await until(() => k.counts.queuedStarted === 1, 3000);
      await wait(150);
      eq([s.h1.exited || false, k.counts.suspended], [false, 0], 'its program takes the message up for the next turn, without saying yet that it took it: the host still waits');
      conv.giveTaken();
      await until(() => s.h1.exited, 3000);
      eq([s.h1.exited === true, k.counts.suspended], [true, 1], 'once the program took it, the host hands over and suspends its engine');
    } catch (e) {
      bad(`a held message taken up at a hand-over: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }

  /* ── A host without the capability: the newer window asks it only once no such conversation is busy ── */
  {
    const k = setUp('older-host', { capabilities: ['yield'] });
    try {
      const s = await queuedBehind(k, 'the words for an older host', { ask: false });
      const w2 = k.window('b2', 200, NEW, { oldYieldCheckMs: 100 });
      await w2.listSessions();
      await wait(400);
      const asked = k.logs.filter((l) => /asks the host to hand over/.test(l)).length;
      eq([asked, s.h1.exited || false], [0, false], 'a window of a newer build does not ask a host that lacks the capability to hand over while a turn of an engine that cannot leave its programs runs');
      k.convOf(s.h1, s.c.id).endHeld();
      const queuedEnd = await late(s.queued, 5000);
      await until(() => s.h1.exited, 5000);
      eq([what(queuedEnd), k.counts.queuedAnswered, k.counts.queuedCut, s.h1.exited === true], ['turnEnd', 1, 0, true],
        'once that turn and the one its queued message started are over, the window asks, and the host hands over with the message answered once');
    } catch (e) {
      bad(`an older host with a queued message: ${(e && e.stack) || e}; host log: ${k.logs.slice(-14).join(' | ').slice(0, 2400)}`);
    } finally { await k.tearDown(); }
  }
};
