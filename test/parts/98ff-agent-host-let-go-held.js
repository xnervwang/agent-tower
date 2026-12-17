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
 * scripted engine of test/fake-host-engine.js, made-up ids; each wait is for the host's answer or its list.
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
  const base = tmp('host-let-go-held');
  const d = dirs(base);
  const fake = createFakeEngine();
  const host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 60000, idleHostMs: 60000, letGoSettleMs: SETTLE_MS,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
    onExit: () => {} });
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
  const ask = (method, params) => remote.askHost(method, { d, params });
  const listed = async (id) => ((await ask('conversations')) || []).filter((r) => r.id === id).map((r) => ({ state: r.state, attached: r.attached }));
  /* A conversation of the host that runs `text` and that no window shows any more. */
  const left = async (text) => {
    const c = await w.createSession(base, {});
    await c.history();
    c.send(text).catch(() => {});
    const id = c.id;
    const conv = await until(() => fake.live.get(id) || null);
    await until(() => conv.status !== 'idle');
    c.dispose();
    await until(async () => { const l = await listed(id); return l.length === 1 && l[0].attached === 0; });
    return { id, conv };
  };
  const ended = (conv) => until(() => conv.status === 'idle', 5000, 5);
  try {
    await host.listen();

    const q = await left('stream 25');
    eq(await ask('letGo', { id: q.id }), { outcome: 'later', state: 'working' }, 'a conversation whose turn runs when a window asks is let go of later');
    fake.emitTo(q.id, { type: 'userMessage', text: 'And then this.', messageId: 'held-1', held: true, at: Date.now() });
    await ended(q.conv);
    await wait(300);
    eq([await listed(q.id), q.conv.disposed], [[{ state: 'stopped', attached: 0 }], false], 'its turn ended with a message held behind it: the host keeps it for the turn that takes the message');
    /* The program begins that turn, as Claude Code begins it with the messages that waited. */
    q.conv.status = 'working';
    fake.emitTo(q.id, { type: 'turnStart', turnId: 'next', at: Date.now() });
    fake.emitTo(q.id, { type: 'userMessage', text: 'And then this.', messageId: 'held-1', at: Date.now() });
    await wait(SETTLE_MS + 300);
    eq([await listed(q.id), q.conv.disposed], [[{ state: 'working', attached: 0 }], false], 'and keeps it while that turn runs, past the settling time');
    fake.emitTo(q.id, { type: 'text', delta: 'done', at: Date.now() });
    q.conv.status = 'idle';
    fake.emitTo(q.id, { type: 'turnEnd', turnId: 'next', reason: 'endTurn', at: Date.now() });
    const gone = await until(async () => (await listed(q.id)).length === 0, 1000);
    eq([gone, q.conv.disposed], [true, true], 'once that turn has ended with nothing held, the host lets go of it at once');

    const plain = await left('stream 15');
    eq(await ask('letGo', { id: plain.id }), { outcome: 'later', state: 'working' }, 'another whose turn runs');
    await ended(plain.conv);
    const plainGone = await until(async () => (await listed(plain.id)).length === 0, 600);
    eq(plainGone, true, 'its turn ends with nothing held behind it: let go of at once, as before');

    const stuck = await left('stream 15');
    eq(await ask('letGo', { id: stuck.id }), { outcome: 'later', state: 'working' }, 'and one more');
    fake.emitTo(stuck.id, { type: 'userMessage', text: 'Never taken.', messageId: 'held-2', held: true, at: Date.now() });
    await ended(stuck.conv);
    await wait(200);
    const kept = (await listed(stuck.id)).length;
    const stuckGone = await until(async () => (await listed(stuck.id)).length === 0, SETTLE_MS + 2000);
    eq([kept, stuckGone], [1, true], 'a held message no turn takes up keeps it no longer than the settling time');

    const back = await left('stream 25');
    eq(await ask('letGo', { id: back.id }), { outcome: 'later', state: 'working' }, 'and one whose held message is taken back');
    fake.emitTo(back.id, { type: 'userMessage', text: 'Taken back.', messageId: 'held-3', held: true, at: Date.now() });
    fake.emitTo(back.id, { type: 'userMessageWithdrawn', messageId: 'held-3', reason: 'takenBack', at: Date.now() });
    await ended(back.conv);
    const backGone = await until(async () => (await listed(back.id)).length === 0, 600);
    eq(backGone, true, 'with nothing held any more at its end, it is let go of at once');
  } finally {
    await w.dispose();
    await host.close();
  }
};
