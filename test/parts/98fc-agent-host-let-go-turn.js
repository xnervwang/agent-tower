// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host's letGo for a conversation that runs a turn: it is answered 'later' and closed once the turn has
 * ended, the turn running to its end in the host, never left to its program as the conversation closes (a program
 * left so would run the turn with its input closed, and a prompt it put then would fail). One that runs work in the
 * background besides is kept while that work goes on, and one that waits for an answer while it waits. Against the
 * scripted engine of test/fake-host-engine.js, made-up ids; a turn runs until the check lets it go on ("hold"), and
 * each wait is for the host's answer or its list.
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
  const base = tmp('host-let-go-turn');
  const d = dirs(base);
  const fake = createFakeEngine();
  const host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 60000, idleHostMs: 60000,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
    onExit: () => {} });
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
  const ask = (method, params) => remote.askHost(method, { d, params });
  const listed = async (id) => ((await ask('conversations')) || []).filter((r) => r.id === id).map((r) => ({ state: r.state, attached: r.attached }));
  /* A conversation of the host that runs `text` and that no window shows any more. Its conversation says it runs tools
     without asking, as a Claude Code conversation in Bypass permissions does: that does not change what the host does,
     since such a turn may still ask a question. */
  const left = async (text) => {
    const c = await w.createSession(base, {});
    await c.history();
    c.send(text).catch(() => {});
    const id = c.id;
    const conv = await until(() => fake.live.get(id) || null);
    conv.runsUnasked = () => true;
    await until(() => conv.status !== 'idle');
    c.dispose();
    await until(async () => { const l = await listed(id); return l.length === 1 && l[0].attached === 0; });
    if (text === 'hold') await until(() => fake.holding(id));
    return { id, conv };
  };
  /* Whether conversation `id`'s turn ran to its end: its text, then the end of the turn. */
  const ran = (id) => { const evs = (fake.records.get(id) || {}).events || []; return evs.some((e) => e.type === 'text' && e.delta === 'working on it') && evs.some((e) => e.type === 'turnEnd' && e.reason === 'endTurn'); };
  try {
    await host.listen();

    const running = await left('hold');
    eq([await listed(running.id), running.conv.status], [[{ state: 'working', attached: 0 }], 'working'], 'a conversation runs a turn in the host, with no window');
    eq(await ask('letGo', { id: running.id }), { outcome: 'later', state: 'working' }, 'one that runs a turn is let go of later');
    eq([await listed(running.id), running.conv.disposed], [[{ state: 'working', attached: 0 }], false], 'and the host keeps it while the turn runs, its turn not left to its program');
    fake.release(running.id);
    const closed = await until(async () => (await listed(running.id)).length === 0, 8000);
    eq([closed, running.conv.disposed, ran(running.id)], [true, true, true], 'it is let go of once the turn has run to its end in the host');

    const busy = await left('hold');
    fake.emitTo(busy.id, { type: 'pending', items: [{ kind: 'command', label: 'npm test' }] });
    eq(await ask('letGo', { id: busy.id }), { outcome: 'later', state: 'working' }, 'one that runs work in the background besides its turn is let go of later');
    fake.release(busy.id);
    await until(() => ran(busy.id) && busy.conv.status === 'idle', 8000);
    eq([ran(busy.id), await listed(busy.id), busy.conv.disposed], [true, [{ state: 'background', attached: 0 }], false],
      'and its turn runs to its end in the host, which keeps it while the background work goes on');

    const waiting = await left('ask');
    eq(await ask('letGo', { id: waiting.id }), { outcome: 'later', state: 'waiting' }, 'one that waits for an answer is let go of later');
    await wait(200);
    eq(await listed(waiting.id), [{ state: 'waiting', attached: 0 }], 'and stays open while it waits');
  } finally {
    await w.dispose();
    await host.close();
  }
};
