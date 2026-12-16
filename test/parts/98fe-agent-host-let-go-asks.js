// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host's letGo for a conversation that runs a turn its engine's conversation would leave to its
 * program (leavesTurn()), while that conversation may ask before it runs a tool (runsUnasked() false or null, or no
 * runsUnasked() at all): a program left so has its input closed and fails a permission prompt it puts later, so the
 * host keeps the turn and lets go of the conversation once the turn has ended. The prompt the turn puts meanwhile is
 * answered through the host, under the key peek gives, by a window that does not attach to it; the turn goes on with
 * that answer to its end, and the host lets go of it then. One that runs tools without asking (runsUnasked() true) is
 * let go of at once, as before. Against the scripted engine of test/fake-host-engine.js, made-up ids; each wait is for
 * the host's answer or its list.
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
  const base = tmp('host-let-go-asks');
  const d = dirs(base);
  const fake = createFakeEngine();
  const host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 60000, idleHostMs: 60000, letGoSettleMs: 200,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
    onExit: () => {} });
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
  const ask = (method, params) => remote.askHost(method, { d, params });
  const listed = async (id) => ((await ask('conversations')) || []).filter((r) => r.id === id).map((r) => ({ state: r.state, attached: r.attached }));
  /* A conversation of the host that runs `text` and that no window shows any more; its engine's conversation would leave
     its turn to its program, and `unasked`, unless it is undefined, is what its runsUnasked() says. */
  const left = async (text, unasked) => {
    const c = await w.createSession(base, {});
    await c.history();
    c.send(text).catch(() => {});
    const id = c.id;
    const conv = await until(() => fake.live.get(id) || null);
    conv.leavesTurn = () => true;
    if (unasked !== undefined) conv.runsUnasked = () => unasked;
    await until(() => conv.status !== 'idle');
    c.dispose();
    await until(async () => { const l = await listed(id); return l.length === 1 && l[0].attached === 0; });
    return { id, conv };
  };
  const texts = (id) => ((fake.records.get(id) || {}).events || []).filter((e) => e.type === 'text');
  try {
    await host.listen();

    const asking = await left('streamask 15', false);
    eq(await ask('letGo', { id: asking.id }), { outcome: 'later', state: 'working' },
      'one whose turn its conversation would leave to its program, but which asks before it runs a tool, is let go of later');
    const waits = await until(async () => { const l = await listed(asking.id); return l.length === 1 && l[0].state === 'waiting' ? l : null; }, 5000);
    eq([waits, asking.conv.disposed], [[{ state: 'waiting', attached: 0 }], false], 'and the host keeps its turn, which comes to ask for a permission there');
    const seen = await ask('peek', { id: asking.id });
    const prompt = seen && Array.isArray(seen.events) ? seen.events.filter((e) => e.type === 'permission' && !seen.events.some((x) => x.type === 'permissionSettled' && x.requestId === e.requestId)) : [];
    eq([seen && seen.key, seen && seen.state, prompt.length], [`opencode:${asking.id}`, 'waiting', 1], 'peek gives the key to answer it by, and the prompt that waits among its events');
    const answered = prompt.length ? await ask('respondPermission', { key: seen.key, requestId: prompt[0].requestId, decision: 'allow' }) : null;
    eq(answered, true, 'a window that does not attach to it answers the prompt through the host');
    const gone = await until(async () => (await listed(asking.id)).length === 0, 5000);
    eq([gone, asking.conv.disposed, texts(asking.id).some((e) => e.delta === 'allowed'), fake.answers.filter((a) => a.id === asking.id).map((a) => a.decision)],
      [true, true, true, ['allow']], 'the turn goes on with that answer to its end, and the host lets go of the conversation then');

    const unknown = await left('stream 60', null);
    eq(await ask('letGo', { id: unknown.id }), { outcome: 'later', state: 'working' }, 'one whose conversation cannot tell yet whether it asks is let go of later too');
    const unsaid = await left('stream 60', undefined);
    eq(await ask('letGo', { id: unsaid.id }), { outcome: 'later', state: 'working' }, 'and so is one whose conversation does not say');
    const ended = await until(async () => (await listed(unknown.id)).length === 0 && (await listed(unsaid.id)).length === 0, 8000);
    eq([ended, texts(unknown.id).length, texts(unsaid.id).length], [true, 60, 60], 'each runs its turn to its end in the host, which lets go of it then');

    const unasked = await left('stream 60', true);
    eq([await ask('letGo', { id: unasked.id }), await listed(unasked.id), unasked.conv.disposed, texts(unasked.id).length < 60], [{ outcome: 'released' }, [], true, true],
      'one that runs tools without asking is let go of at once, its turn left to its program, as before');
  } finally {
    await w.dispose();
    await host.close();
  }
};
