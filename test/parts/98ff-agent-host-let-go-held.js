// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host's letGo for a conversation whose turn, running when a window asks, ends with a message held
 * behind it (a userMessage with `held`, as a window that waits for the conversation sends one through the host,
 * chat/src/host/host-let-go.js act()): the host keeps it for the turn its program begins with that message, and lets
 * go of it once that turn has ended, so that the message is not dropped. One whose turn ends with nothing held is let
 * go of at once, and one whose held message no turn takes up is let go of once the settling time is over. Against the
 * engine of test/fake-host-engine.js, made-up ids.
 *
 * The moments are fixed by the check: a turn runs until the check ends it. Whether the host lets go at once or waits
 * the settling time is read off the record as the turn's end comes (host.js reviewLetGo(): the letting go put off to the
 * next turn of the event loop, or the settling timer); each other wait is for the host's answer, its list, or that
 * timer having fired.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const SETTLE_MS = 1500;
  const HOLD = 'hold';
  const base = tmp('host-let-go-held');
  const d = dirs(base);
  const fake = createFakeEngine();
  /* HOLD begins a turn that runs until the check ends it (end()), and its send() answers with that turn's end. */
  const wrapped = new Map();
  const answers = new Map();
  const wrap = (conv) => {
    if (wrapped.has(conv)) return wrapped.get(conv);
    const w = Object.create(conv);
    w.send = (text, extra) => {
      if (text !== HOLD) return conv.send(text, extra);
      conv.status = 'working';
      fake.emitTo(conv.id, { type: 'turnStart', turnId: `hold-${conv.id}`, at: Date.now() });
      fake.emitTo(conv.id, { type: 'userMessage', text, at: Date.now() });
      return new Promise((resolve) => { answers.set(conv.id, resolve); });
    };
    wrapped.set(conv, w);
    return w;
  };
  const engine = { ...fake.engine, createSession: async (cwd) => wrap(await fake.engine.createSession(cwd)), session: async (id) => wrap(await fake.engine.session(id)) };
  const host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 60000, idleHostMs: 60000, letGoSettleMs: SETTLE_MS,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => engine }) }),
    onExit: () => {} });
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
  const ask = (method, params) => remote.askHost(method, { d, params });
  const listed = async (id) => ((await ask('conversations')) || []).filter((r) => r.id === id).map((r) => ({ state: r.state, attached: r.attached }));
  const rec = (id) => host.records.get(`opencode:${id}`) || null;
  /* A conversation of the host whose turn runs and that no window shows any more. */
  const left = async () => {
    const c = await w.createSession(base, {});
    await c.history();
    c.send(HOLD).catch(() => {});
    const id = c.id;
    const conv = await until(() => fake.live.get(id) || null);
    await until(() => conv.status === 'working');
    c.dispose();
    await until(async () => { const l = await listed(id); return l.length === 1 && l[0].attached === 0; });
    return { id, conv };
  };
  /* Ends the turn that runs in conversation `c`, and says which way the host went once it had heard of it, in the turn
     of the event loop asked for before the turn ended, which comes before the one the host puts the letting go off to:
     'atOnce' when it put it off to that turn only, 'settling' when it waits for the settling timer. */
  const end = async (c, turnId = `hold-${c.id}`) => {
    const heard = new Promise((r) => setImmediate(r));
    c.conv.status = 'idle';
    const ev = { type: 'turnEnd', turnId, reason: 'endTurn', at: Date.now() };
    fake.emitTo(c.id, ev);
    const answer = answers.get(c.id);
    answers.delete(c.id);
    if (answer && turnId === `hold-${c.id}`) answer(ev);
    await heard;
    const r = rec(c.id);
    if (!r) return 'closed';
    if (r.letGoSoon && !r.settleTimer) return 'atOnce';
    if (r.settleTimer && !r.letGoSoon) return 'settling';
    return `neither (state ${r.conv.status}, receipts ${r.receipts.size}, clients ${r.clients.size})`;
  };
  const disposed = (c) => until(() => c.conv.disposed === true, SETTLE_MS + 8000);
  try {
    await host.listen();

    const q = await left();
    eq(await ask('letGo', { id: q.id }), { outcome: 'later', state: 'working' }, 'a conversation whose turn runs when a window asks is let go of later');
    fake.emitTo(q.id, { type: 'userMessage', text: 'And then this.', messageId: 'held-1', held: true, at: Date.now() });
    const qWay = await end(q);
    eq([qWay, await listed(q.id), q.conv.disposed], ['settling', [{ state: 'stopped', attached: 0 }], false], 'its turn ended with a message held behind it: the host keeps it for the turn that takes the message');
    /* The program begins that turn, as Claude Code begins it with the messages that waited. */
    q.conv.status = 'working';
    fake.emitTo(q.id, { type: 'turnStart', turnId: 'next', at: Date.now() });
    fake.emitTo(q.id, { type: 'userMessage', text: 'And then this.', messageId: 'held-1', at: Date.now() });
    await until(() => !rec(q.id) || !rec(q.id).settleTimer, SETTLE_MS + 8000);
    eq([await listed(q.id), q.conv.disposed], [[{ state: 'working', attached: 0 }], false], 'and keeps it while that turn runs, past the settling time');
    fake.emitTo(q.id, { type: 'text', delta: 'done', at: Date.now() });
    const nextWay = await end(q, 'next');
    eq([nextWay, await disposed(q), (await listed(q.id)).length], ['atOnce', true, 0], 'once that turn has ended with nothing held, the host lets go of it at once');

    const plain = await left();
    eq(await ask('letGo', { id: plain.id }), { outcome: 'later', state: 'working' }, 'another whose turn runs');
    const plainWay = await end(plain);
    eq([plainWay, await disposed(plain)], ['atOnce', true], 'its turn ends with nothing held behind it: let go of at once, as before');

    const stuck = await left();
    eq(await ask('letGo', { id: stuck.id }), { outcome: 'later', state: 'working' }, 'and one more');
    fake.emitTo(stuck.id, { type: 'userMessage', text: 'Never taken.', messageId: 'held-2', held: true, at: Date.now() });
    const stuckWay = await end(stuck);
    const kept = (await listed(stuck.id)).length;
    eq([stuckWay, kept, await disposed(stuck)], ['settling', 1, true], 'a held message no turn takes up keeps it no longer than the settling time');

    const back = await left();
    eq(await ask('letGo', { id: back.id }), { outcome: 'later', state: 'working' }, 'and one whose held message is taken back');
    fake.emitTo(back.id, { type: 'userMessage', text: 'Taken back.', messageId: 'held-3', held: true, at: Date.now() });
    fake.emitTo(back.id, { type: 'userMessageWithdrawn', messageId: 'held-3', reason: 'takenBack', at: Date.now() });
    const backWay = await end(back);
    eq([backWay, await disposed(back)], ['atOnce', true], 'with nothing held any more at its end, it is let go of at once');
  } finally {
    await w.dispose();
    await host.close();
  }
};
