// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Conversation hosts and windows that run in this process on folders of their own, with the fake engine of
 * test/fake-host-engine.js acting as an agent that keeps a queue, for test/parts/98xq-agent-host-handover-queued.js and
 * 98xr-agent-host-carried.js. createQueueCase({ root, tmp, wait }, name, options) gives one such case.
 *
 * A message HOLD begins a turn that works until the check ends it (endHeld(how): 'end', 'stop' as the user's stop does,
 * 'letGo' with no end). A message sent while a turn runs is queued in the program, as Codex's is (a `queue` event lists
 * it), or, with `holdsBack`, kept behind the turn as OpenCode's engine shows it (a userMessage marked `held`); once the
 * turn before it has ended, the program starts it as a turn of its own after `startMs` (a pass of the event loop when
 * 0), and that turn answers after `replyMs`, or with `holdsReply` once the check calls endOwn(). With `listFirst` the queue is listed without the message before the
 * message's turnStart, as on a slow machine; with `noStart` it never starts. A stopped turn leaves the queue paused, as
 * in Codex. A turn cut off by the conversation's dispose() ends 'aborted' in the conversation's record, as Codex's
 * record has a turn its app-server was stopped in, and dispose() resolves the send() of each message still queued with
 * null, as Codex's does. Options:
 *
 *   suspends, dropsHeld    the engine has suspend() / suspendDropsHeld, as in 98x-agent-host-handover-busy.js
 *   taken                  its conversations have takenSignal; a held message the program picks up is reported taken at
 *                          giveTaken()
 *   resumes                its conversations have resumable() (true after a turn that ended 'aborted' in the record)
 *                          and resumeInterrupted(), which starts a turn that answers "resumed"
 *   capabilities, turnDueMs  for every host (host.js test seams)
 *
 * The case: { base, d, fake, counts, logs, hosts, makeHost(build, installed, deps), window(build, loadedAt, installed,
 * options), askOver(), tearDown(), convOf(host, id) }. `counts`: queuedStarted, queuedAnswered, queuedCut, suspended,
 * taken, resumed.
 */
const path = require('path');

const HOLD = 'hold';

function createQueueCase({ root, tmp }, name, { suspends = false, dropsHeld = false, taken = false, holdsBack = false, listFirst = false, noStart = false, startMs = 0,
  replyMs = 150, holdsReply = false, resumes = false, capabilities, turnDueMs } = {}) {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const base = tmp(name);
  const d = dirs(base);
  const fake = createFakeEngine();
  if (taken) fake.engine.takenSignal = true;
  const counts = { queuedStarted: 0, queuedAnswered: 0, queuedCut: 0, suspended: 0, taken: 0, resumed: 0 };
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
    /* The program picks up a held message: it is shown again without `held`, and reported taken only at giveTaken(). */
    const takeUp = (q) => {
      emit({ type: 'userMessage', text: q.item.text, messageId: q.item.id, at: Date.now() });
      q.takenUp = true;
    };
    const running = [];
    /* The answers of the turns the program runs on its own that wait for endOwn() (holdsReply). */
    const replies = [];
    w.endOwn = () => { for (const f of replies.splice(0)) f(); };
    w.giveTaken = () => { for (const q of running) if (q.takenUp && !q.given) { q.given = true; counts.taken += 1; emit({ type: 'userMessageTaken', messageId: q.item.id }); } };
    /* A turn the program runs on its own for `text`; it answers after replyMs, or at endOwn() (holdsReply), unless the
       conversation is disposed first. */
    const ownTurn = (turnId, text, q, done) => {
      conv.status = 'working';
      emit({ type: 'turnStart', turnId, at: Date.now() });
      if (q && holdsBack) takeUp(q);
      else if (text) emit({ type: 'userMessage', text, at: Date.now() });
      const answer = () => {
        if (conv.disposed) {
          counts.queuedCut += q ? 1 : 0;
          fake.records.get(conv.id).events.push({ type: 'turnEnd', turnId, reason: 'aborted', at: Date.now() });
          done(null);
          return;
        }
        if (q && holdsBack && !q.given) w.giveTaken();
        emit({ type: 'text', delta: text ? `answered ${text}` : 'resumed' });
        conv.status = 'idle';
        const end = { type: 'turnEnd', turnId, reason: 'endTurn', at: Date.now() };
        emit(end);
        done(end);
      };
      if (holdsReply) replies.push(answer); else setTimeout(answer, replyMs);
    };
    const runQueued = () => {
      const q = queue[0];
      if (!q || noStart) return;
      if (conv.disposed) { queue.shift(); q.resolve(null); return; }
      if (listFirst) { queue.shift(); listQueue(); queue.unshift(q); }
      const begin = () => {
        queue.shift();
        if (conv.disposed) { q.resolve(null); return; }
        counts.queuedStarted += 1;
        running.push(q);
        ownTurn(`q${counts.queuedStarted}`, q.item.text, q, (end) => {
          if (end) counts.queuedAnswered += 1;
          q.resolve(end);
          if (end) runQueued();
        });
        if (!listFirst && !holdsBack) listQueue();
        if (holdsBack) emit({ type: 'queue', messageIds: queue.map((x) => x.item.id) });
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
    if (resumes) {
      w.resumable = () => { const evs = fake.records.get(conv.id).events; const end = [...evs].reverse().find((e) => e.type === 'turnEnd'); return !!end && end.reason === 'aborted'; };
      w.resumeInterrupted = () => new Promise((resolve) => { counts.resumed += 1; ownTurn(`r${counts.resumed}`, '', null, resolve); });
    }
    /* As Codex's dispose(): the held turns end, and each message waiting in the queue, which no turn took, has its
       send() resolve with null. */
    w.dispose = (o) => {
      conv.dispose(o);
      for (const h of holds.splice(0)) h.resolve(null);
      for (const q of queue.splice(0)) q.resolve(null);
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
      ...(turnDueMs ? { turnDueMs } : {}), ...(capabilities ? { capabilities } : {}), ...more,
      onExit: () => { h.exited = true; } });
    h.build = build;
    hosts.push(h);
    return h;
  };
  const windows = [];
  const window = (build, loadedAt, installed, more = {}) => {
    const w = remote.createBackend({ dirs: d, version: 't', build, loadedAt, installed, reconnectMs: 100, connectMs: 5000, notice: () => {},
      install: () => ({ main: path.join(base, `main-${build}.js`) }),
      start: () => makeHost(build, installed).listen(),
      engines: { opencode: { channels: () => [], storageDir: base } }, ...more });
    windows.push(w);
    return w;
  };
  /* The yield request that a later-installed window of build b2 sends to make the host hand over. */
  const askOver = () => remote.askHost('yield', { d, params: { build: 'b2', loadedAt: 200, installed: 2000, version: 't' } });
  const tearDown = async () => {
    for (const c of wrapped.values()) { c.endHeld('letGo'); c.endOwn(); }
    for (const w of windows) await w.dispose();
    for (const h of hosts) if (!h.exited) await h.close();
  };
  return { base, d, fake, counts, logs, hosts, makeHost, window, askOver, tearDown, convOf: (h, id) => h.records.get(`opencode:${id}`).conv };
}

module.exports = { createQueueCase, HOLD };
