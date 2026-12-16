// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host's letGo for a conversation that runs a turn its engine's conversation leaves to its program
 * (leavesTurn(), as Claude Code's does) and that runs tools without asking (runsUnasked(), which every conversation
 * here says; test/parts/98fe-agent-host-let-go-asks.js has one that asks): it is closed at once and answered
 * 'released', the turn going on in the program,
 * rather than once the turn has ended. One that runs work in the background besides, or waits for an answer, is still
 * let go of later; one whose conversation cannot leave its turn is too, and it is closed as soon as it can be, before
 * its turn ends. Against the scripted engine of test/fake-host-engine.js, made-up ids; each wait is for the host's
 * answer or its list.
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
  /* A conversation of the host that runs `text` and that no window shows any more, its engine's conversation leaving its
     turn to its program as `leaves()` says. */
  const left = async (text, leaves) => {
    const c = await w.createSession(base, {});
    await c.history();
    c.send(text).catch(() => {});
    const id = c.id;
    const conv = await until(() => fake.live.get(id) || null);
    conv.leavesTurn = () => leaves();
    conv.runsUnasked = () => true;
    await until(() => conv.status !== 'idle');
    c.dispose();
    await until(async () => { const l = await listed(id); return l.length === 1 && l[0].attached === 0; });
    return { id, conv };
  };
  const texts = (id) => ((fake.records.get(id) || {}).events || []).filter((e) => e.type === 'text').length;
  try {
    await host.listen();

    const running = await left('stream 60', () => true);
    eq([await listed(running.id), running.conv.status], [[{ state: 'working', attached: 0 }], 'working'], 'a conversation runs a turn in the host, with no window');
    const asked = await ask('letGo', { id: running.id });
    eq([asked, await listed(running.id), fake.live.has(running.id), running.conv.disposed, texts(running.id) < 60], [{ outcome: 'released' }, [], false, true, true],
      'one whose conversation leaves its turn to its program is let go of at once, before its turn has ended: the host has it no longer and its conversation is disposed');

    const busy = await left('stream 60', () => true);
    fake.emitTo(busy.id, { type: 'pending', items: [{ kind: 'command', label: 'npm test' }] });
    eq(await ask('letGo', { id: busy.id }), { outcome: 'later', state: 'working' },
      'one that runs work in the background besides its turn is let go of later, as before');
    await until(() => texts(busy.id) === 60 && busy.conv.status === 'idle', 8000);
    eq([texts(busy.id), await listed(busy.id), busy.conv.disposed], [60, [{ state: 'background', attached: 0 }], false],
      'and its turn runs to its end in the host, which keeps it while the background work goes on');

    const waiting = await left('ask', () => true);
    eq(await ask('letGo', { id: waiting.id }), { outcome: 'later', state: 'waiting' }, 'one that waits for an answer is let go of later, whatever its conversation says');
    await wait(200);
    eq(await listed(waiting.id), [{ state: 'waiting', attached: 0 }], 'and stays open while it waits');

    let may = false;
    const soon = await left('stream 60', () => may);
    eq(await ask('letGo', { id: soon.id }), { outcome: 'later', state: 'working' }, 'one whose conversation cannot leave its turn now is let go of later');
    may = true;
    const closed = await until(async () => (await listed(soon.id)).length === 0, 8000);
    eq([closed, soon.conv.disposed, texts(soon.id) < 60], [true, true, true],
      'and once its conversation can leave the turn, the host lets go of it then, before the turn has ended');
  } finally {
    await w.dispose();
    await host.close();
  }
};
