// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host keeps each window's own Claude Code and Codex settings (src/agent-host/context.js): what a
 * conversation does reads those of the window it was created or opened from, not those of the window that configured
 * last. First on the contexts alone: two windows that each configure, the settings each conversation's work reads, the
 * same window configuring again while work it started earlier runs, and the last window's values outside any work. Then
 * in a host with the fake engine of test/fake-host-engine.js and two windows: a message sent in each window's
 * conversation reads that window's settings, also after the other window configured again, and after its own window
 * changed them.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { createContexts } = H('context.js');
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await wait(20); } };

  /* ── The contexts alone ── */
  {
    const ctx = createContexts({});
    const configure = (name, previous) => ctx.update({ engines: {
      claude: { channels: [], storageDir: '', claudeSettings: { windowName: name, promptSuggestions: name !== 'B' } },
      codex: { channels: [], storageDir: '', codexSettings: { followUpQueueMode: name === 'B' ? 'steer' : 'queue' } },
    }, env: { WINDOW: name } }, previous);
    configure('A');
    const a = ctx.lastEnv();
    configure('B');
    const b = ctx.lastEnv();
    const c = ctx.contexts();
    eq([ctx.withEnv(a, () => c.claude.claudeSettings().windowName), ctx.withEnv(b, () => c.claude.claudeSettings().windowName)], ['A', 'B'],
      "each window's conversation reads that window's Claude Code settings");
    eq([ctx.withEnv(a, () => c.claude.claudeSettings().promptSuggestions), ctx.withEnv(b, () => c.claude.claudeSettings().promptSuggestions)], [true, false],
      'a setting one workspace turned off stays off only in that workspace');
    eq([ctx.withEnv(a, () => c.codex.codexSettings().followUpQueueMode), ctx.withEnv(b, () => c.codex.codexSettings().followUpQueueMode)], ['queue', 'steer'],
      "each window's conversation reads that window's Codex settings");
    eq(c.claude.claudeSettings().windowName, 'B', 'outside any conversation, the Claude Code settings come from the window that configured last');
    const later = ctx.withEnv(a, async () => { await wait(20); return c.claude.claudeSettings().windowName; });
    configure('A2', a);
    eq(await later, 'A2', "work started before its window configures again reads the window's newer settings");
    eq(ctx.withEnv(b, () => c.claude.claudeSettings().windowName), 'B', 'the other window keeps its own settings');
  }

  /* ── In a host, two windows ── */
  const base = tmp('host-window-settings');
  const d = dirs(base);
  const fake = createFakeEngine();
  const contexts = createContexts({ d });
  const seen = [];
  const created = fake.engine.createSession.bind(fake.engine);
  fake.engine.createSession = async (cwd) => {
    const conv = await created(cwd);
    const send = conv.send.bind(conv);
    conv.send = (text) => {
      const s = contexts.contexts().claude.claudeSettings();
      seen.push(`${text}:${s.windowName}`);
      return send(text);
    };
    return conv;
  };
  const host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 60000, idleHostMs: 60000,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
    onConfigure: (p, previous) => { contexts.update(p, previous); }, currentEnv: () => contexts.lastEnv(), withEnv: (env, fn) => contexts.withEnv(env, fn) });
  eq(await host.listen(), { listening: true }, 'a host listens');
  const windowOf = (name) => {
    const settings = { windowName: name };
    const heard = new Set();
    const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, env: { ...process.env, WINDOW: name },
      engines: { opencode: { channels: () => [], storageDir: base },
        claude: { channels: () => [], storageDir: base, claudeSettings: () => ({ ...settings }), onDidChangeSettings: (fn) => { heard.add(fn); return { dispose: () => heard.delete(fn) }; } } } });
    return { w, settings, change: (v) => { settings.windowName = v; for (const fn of [...heard]) fn(); } };
  };
  const A = windowOf('A');
  const B = windowOf('B');
  try {
    const ca = await A.w.createSession(base, {});
    const cb = await B.w.createSession(base, {});
    await ca.send('one');
    await cb.send('two');
    await ca.send('three');
    eq(seen, ['one:A', 'two:B', 'three:A'], "each window's conversation uses that window's settings, even after the other window configured again");
    A.change('A2');
    await until(() => contexts.withEnv(contexts.lastEnv(), () => contexts.contexts().claude.claudeSettings().windowName) === 'A2');
    await ca.send('four');
    await cb.send('five');
    eq(seen.slice(3), ['four:A2', 'five:B'], 'after a window changes its settings its conversation uses the new ones, and the other window\'s conversation keeps its own');
    ca.dispose();
    cb.dispose();
  } finally {
    A.w.dispose();
    B.w.dispose();
    await host.close();
  }
};
