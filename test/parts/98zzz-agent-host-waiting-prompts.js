// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the conversation host reports a conversation whose pending list holds only prompts waiting for its next program
 * (src/agent-host/host.js pendingItems()). A prompt that a Claude Code conversation's session scheduled stays on that
 * list after its program exits, marked not to be delivered (durable false, armed false:
 * src/engines/claude/background.js ended()). Nothing runs for it until a program runs the conversation again, so the
 * conversation is not busy because of it. A prompt to be delivered, a durable one, and a wake-up that is not armed
 * (another engine's) still make it busy. The tests run against the scripted engine of test/fake-host-engine.js, with
 * made-up ids.
 */
const path = require('path');

module.exports = async ({ eq, tmp, wait, root }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const base = tmp('host-waiting-prompts');
  const d = dirs(base);
  const fake = createFakeEngine();
  const host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 60000, idleHostMs: 60000,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
    onExit: () => {} });
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
  const ask = (method, params) => remote.askHost(method, { d, params });
  const stateOf = async (id) => ((await ask('conversations')) || []).filter((r) => r.id === id).map((r) => r.state)[0];
  const prompt = (fields) => ({ kind: 'timer', until: Date.now() + 3600000, label: 'Check the build', id: 'aa11bb22', prompt: 'Check the build', cron: '0 9 * * *', recurring: false, firedAt: 0, ...fields });
  try {
    await host.listen();
    const c = await w.createSession(base, {});
    await c.history();
    await c.send('hello');
    const id = c.id;
    const cases = [
      ['a prompt of the session waiting for the next program', [prompt({ durable: false, armed: false })], 'stopped'],
      ['the same prompt to be delivered', [prompt({ durable: false, armed: true })], 'background'],
      ['a durable prompt nothing delivers now', [prompt({ durable: true, armed: false })], 'background'],
      ['a wake-up not armed, which carries no durable', [{ kind: 'wakeUp', until: Date.now() + 600000, label: 'Look again', prompt: 'Look again', firedAt: 0, armed: false }], 'background'],
    ];
    const got = [];
    for (const [, items, want] of cases) {
      fake.emitTo(id, { type: 'pending', items });
      got.push(await until(async () => { const s = await stateOf(id); return s === want ? s : null; }, 3000) || await stateOf(id));
    }
    eq(got, cases.map((x) => x[2]), `the conversation is busy (background) for each of these but the first: ${cases.map((x) => x[0]).join('; ')}`);
    c.dispose();
  } finally {
    await w.dispose();
    await host.close();
  }
};
