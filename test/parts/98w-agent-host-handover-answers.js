// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window's requests to a conversation as its conversation host hands over to the next, with the fake engine of
 * test/fake-host-engine.js given suspend(), so that the host keeps its conversations for the next one (as Claude Code's
 * and OpenCode's engines do) and does not tell the window they closed. Three hosts in turn on one set of folders, in
 * this process, and one window through remote.js:
 *
 *   - the window's view of the conversation says, as the engine's does, that its engine says when its program takes a
 *     message that begins a turn (takenSignal);
 *   - a message the conversation took and holds, whose send() the engine ends only once suspend() has returned: the
 *     host's answer reaches the window before the host closes its connection, so the window counts it as sent with no
 *     next host to ask;
 *   - a request for the conversation (setModel) made after the hand-over, which reaches the next host before the window
 *     opened the conversation there (the host answers notOpen): the window opens it there and sends it once;
 *   - a message sent after the next hand-over, the same way.
 *
 * The moments are fixed by what the check does, not by waiting: the held send ends on the pass after suspend(), and the
 * window's requests are made before the next host listens, so that they are the first to reach it. Each hand-over
 * begins once the window has the conversation open in the host that goes, so that what one step left of the window's
 * own catching up does not do the next step's work.
 */
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  /* What a window's send() gave: nothing for a message sent, null for one dropped, else the turn's end. */
  const what = (end) => (end === undefined ? 'sent' : end === null ? 'dropped' : end.type);
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  const base = tmp('handover-answers');
  const d = dirs(base);
  const fake = createFakeEngine();
  /* Its conversations have takenSignal, as Claude Code's have. */
  fake.engine.takenSignal = true;
  /* A message of this text is held, as a program that runs a turn holds one sent meanwhile: the conversation gives it
     held, and its send() ends with nothing once the engine is suspended, on the pass after suspend() returned. */
  const HELD = 'hold this one';
  const held = [];
  const models = [];
  const wrapped = new Map();
  /* The fake engine's conversation, with that message and a setModel() that says what it was given. */
  const wrap = (conv) => {
    if (wrapped.has(conv)) return wrapped.get(conv);
    const w = Object.create(conv);
    const subs = new Set();
    w.on = (fn) => { subs.add(fn); const off = conv.on(fn); return () => { subs.delete(fn); off(); }; };
    w.send = (text, extra) => {
      if (text !== HELD) return conv.send(text, extra);
      for (const fn of [...subs]) fn({ type: 'userMessage', text, at: Date.now(), held: true });
      return new Promise((resolve) => { held.push(resolve); });
    };
    w.setModel = async (model) => { models.push(model); };
    wrapped.set(conv, w);
    return w;
  };
  let suspended = 0;
  const engine = {
    ...fake.engine,
    createSession: async (cwd) => wrap(await fake.engine.createSession(cwd)),
    session: async (id) => wrap(await fake.engine.session(id)),
    suspend: async () => {
      suspended += 1;
      const ends = held.splice(0);
      setImmediate(() => { for (const end of ends) end(null); });
    },
  };
  const logs = [];
  const makeHost = () => createHost({ d, version: 't', log: (l) => logs.push(l), idleConversationMs: 600000, idleHostMs: 600000,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => engine }) }), onExit: () => {} });
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
  let host = makeHost();
  /* Whether the window has conversation `id` open in the host that runs now. */
  const attached = (id) => [...host.records.values()].some((r) => r.id === id && r.clients.size > 0);
  try {
    eq(await host.listen(), { listening: true }, 'the first host listens');
    const c = await w.createSession(base, {});
    await c.history();
    eq(c.takenSignal, true, "the window's view of a conversation whose engine says when its program takes a message (takenSignal) says so too");
    eq((await c.send('warm')).type, 'turnEnd', 'a first message runs');

    /* ── The answer to a send the engine ends after suspend() ── */
    const sending = c.send(HELD);
    await until(() => held.length === 1);
    await host.close({ handoff: true });
    eq([what(await sending), suspended], ['sent', 1],
      "a message the conversation holds as the host hands over, its send() ended once suspend() returned: the host's answer reaches the window before its connection closes, and the window counts it as sent without asking a next host");

    /* ── A request for the conversation that reaches the next host before the window opened the conversation there ── */
    const setting = c.setModel('fake/other').then(() => 'set', (e) => (e && e.code) || String((e && e.message) || e));
    host = makeHost();
    eq(await host.listen(), { listening: true }, 'the next host listens');
    eq([await setting, models.filter((m) => m === 'fake/other').length], ['set', 1],
      'a request for the conversation (setModel) made after the hand-over that reaches the next host before the window opened the conversation there: the window opens it there and sends it once');

    /* ── A message sent after the next hand-over, the same way ── */
    eq(!!(await until(() => attached(c.id))), true, 'the window has the conversation open in that host');
    await host.close({ handoff: true });
    const after = c.send('after the hand-over');
    host = makeHost();
    eq(await host.listen(), { listening: true }, 'the host after that listens');
    const end = await after;
    const got = fake.records.get(c.id).events.filter((e) => e.type === 'userMessage' && e.text === 'after the hand-over').length;
    eq([what(end), end && end.reason, got], ['turnEnd', 'endTurn', 1],
      "a message sent after that hand-over, the same way: the window opens the conversation in that host and sends it once, and the turn's end comes back");
  } catch (e) {
    bad(`requests at a hand-over: ${(e && e.stack) || e}; host log: ${logs.slice(-12).join(' | ').slice(0, 2000)}`);
  } finally {
    await w.dispose();
    await host.close({});
  }
};
