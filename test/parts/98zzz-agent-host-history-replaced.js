// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's history drawn again in the conversation host (src/agent-host/host.js, the engine's
 * historyReplaced event of src/engines/contract.js): the host starts the conversation's events again from the history
 * the event gives, as after a reload, and every window attached reads the conversation again whole (remote.js
 * onDidReset), the event itself handed to none of them; a window that attaches later reads that history, the events
 * after it following. An OpenCode conversation's event of that name is an event like any other. The engine is the fake
 * one of test/fake-host-engine.js; ids and words are made up.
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

  const base = tmp('host-redraw');
  const d = dirs(base);
  const fake = createFakeEngine();
  const other = createFakeEngine();
  /* The fake engine as the Claude Code one: its conversations are Claude Code's. */
  const as = (c) => { if (c) c.engine = 'claude'; return c; };
  const claude = { ...fake.engine, id: 'claude', label: 'Claude Code',
    createSession: async (cwd, o) => as(await fake.engine.createSession(cwd, o)), session: async (id, o) => as(await fake.engine.session(id, o)) };
  const host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 60000, idleHostMs: 60000,
    makeBackend: () => createRouter({ engines: { claude: { channels: () => [] }, opencode: { channels: () => [] } },
      loadEngine: (eid) => ({ createEngine: () => (eid === 'claude' ? claude : other.engine) }) }) });
  eq(await host.listen(), { listening: true }, 'the host listens');
  const window = () => remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000,
    engines: { claude: { channels: () => [], storageDir: base }, opencode: { channels: () => [], storageDir: base } } });
  const w1 = window();
  const w2 = window();
  try {
    const c1 = await w1.createSession(base, { engine: 'claude' });
    await c1.history();
    const c2 = await w2.session(c1.id);
    await c2.history();
    const seen1 = [], seen2 = [], resets = [];
    c1.on((ev) => seen1.push(ev));
    c2.on((ev) => seen2.push(ev));
    w1.onDidReset((e) => resets.push({ w: 1, ...e }));
    w2.onDidReset((e) => resets.push({ w: 2, ...e }));
    await c1.send('first');
    await until(() => seen2.some((e) => e.type === 'turnEnd'));
    const drawn = [
      { type: 'turnStart', turnId: 'turn-a', at: 1 }, { type: 'userMessage', text: 'first', at: 1 }, { type: 'turnEnd', turnId: 'turn-a', reason: 'endTurn', at: 2 },
      { type: 'turnStart', turnId: 'turn-b', at: 3 }, { type: 'userMessage', text: 'from the panel', at: 3 }, { type: 'turnEnd', turnId: 'turn-b', reason: 'endTurn', at: 4 },
      { type: 'userMessage', text: 'waits', messageId: 'held-1', held: true, at: 5 },
    ];
    fake.emitTo(c1.id, { type: 'historyReplaced', events: drawn, at: 6 });
    const both = await until(() => resets.filter((r) => r.id === c1.id).length >= 2 && resets);
    const texts = (evs) => evs.filter((e) => e.type === 'userMessage').map((e) => e.text);
    eq([(both || []).filter((r) => r.id === c1.id).map((r) => r.w).sort(), (both || []).filter((r) => r.id === c1.id).map((r) => texts(r.events))],
      [[1, 2], [['first', 'from the panel', 'waits'], ['first', 'from the panel', 'waits']]],
      'claude: every window attached reads the conversation again whole, as the history the event gives');
    eq([seen1.some((e) => e.type === 'historyReplaced'), seen2.some((e) => e.type === 'historyReplaced')], [false, false],
      'claude: the event itself reaches no window');
    fake.emitTo(c1.id, { type: 'turnStart', turnId: 'turn-c', at: 7 });
    fake.emitTo(c1.id, { type: 'userMessage', text: 'waits', messageId: 'held-1', at: 7 });
    eq(!!await until(() => seen1.some((e) => e.type === 'turnStart' && e.turnId === 'turn-c') && seen2.some((e) => e.type === 'turnStart' && e.turnId === 'turn-c')), true,
      'claude: the events after it reach both windows');
    const w3 = window();
    try {
      const c3 = await w3.session(c1.id);
      const read = await c3.history();
      eq(texts(read), ['first', 'from the panel', 'waits', 'waits'], 'claude: a window that attaches later reads that history, the events after it following');
      await c3.dispose();
    } finally { await w3.dispose(); }

    const o = await w1.createSession(base, { engine: 'opencode' });
    await o.history();
    const seenO = [];
    o.on((ev) => seenO.push(ev));
    const before = resets.length;
    other.emitTo(o.id, { type: 'historyReplaced', events: drawn, at: 8 });
    eq(!!await until(() => seenO.some((e) => e.type === 'historyReplaced')), true, "opencode: an event of that name is handed on as the conversation's own");
    await wait(100);
    eq(resets.length, before, 'opencode: and no window reads the conversation again');
    await o.dispose();
    await c1.dispose();
    await c2.dispose();
  } finally {
    await w1.dispose();
    await w2.dispose();
    await host.close({});
  }
};
