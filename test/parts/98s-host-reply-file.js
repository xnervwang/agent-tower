// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The latest reply file beside a conversation's plan (chat/src/host/reply-file.js) is written by the conversation host's
 * modules (src/agent-host/modules.js, host-replies.js) for a conversation no window shows: a turn that ends there leaves
 * the user's message and the reply in <plans>/<id>.reply.json, which a supervisor's notice of the end of the turn quotes.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const modules = H('modules.js');
  const { planOf } = H('module-api.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  const base = tmp('host-reply-file');
  const shared = tmp('host-reply-shared');
  const d = dirs(base);
  const fake = createFakeEngine();
  let api = null;
  const host = createHost({ d, version: 't', log: () => {}, idleHostMs: 60000, actionMs: 400,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
    modules: [(a) => { api = a; return { dispose() {} }; }, modules.create({ engines: ['opencode'], shared, log: () => {}, passMs: 3600000 })] });
  try {
    eq(await host.listen(), { listening: true }, 'the host listens');
    const chatWindow = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
    await chatWindow.listSessions();
    const made = await api.create(base, {});
    const file = path.join(path.dirname(planOf('opencode', made.id)), `${made.id}.reply.json`);
    const ended = [];
    const sub = api.onEvent((e) => { if (e.id === made.id && e.ev.type === 'turnEnd') ended.push(e.ev); });
    eq((await api.deliver(made.key, 'Summarise the parser.')).outcome, 'submitted', 'a message reaches a conversation no window shows');
    await until(() => ended.length > 0);
    await until(() => fs.existsSync(file));
    const body = (() => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return { error: e.code }; } })();
    eq([body.format, (body.said || []).map((s) => s.text), typeof body.reply], [1, ['Summarise the parser.'], 'string'],
      'when its turn ends the host writes its latest reply file beside its plan, with the user\'s message');
    sub.dispose();
    await chatWindow.dispose();
  } finally {
    await host.close({});
  }

  /* A turn a synthetic message started (a background task's end) keeps adding to `reply`, and `turn` holds that turn's
     words alone, what a supervisor's notice quotes. */
  {
    const { createReplyState } = require(path.join(root, 'chat', 'src', 'host', 'reply-file.js'));
    const r = createReplyState();
    r.take({ type: 'userMessage', text: 'Fix the parser.', at: 1000 });
    r.take({ type: 'turnStart', at: 1000 }); r.take({ type: 'text', delta: 'Started the build.', at: 1100 }); r.take({ type: 'turnEnd', at: 2000 });
    r.take({ type: 'userMessage', synthetic: true, text: 'A background task ended.', at: 3000 });
    r.take({ type: 'turnStart', at: 3000 }); r.take({ type: 'text', delta: 'The build passed.', at: 3100 }); r.take({ type: 'turnEnd', at: 4000 });
    const b = r.body();
    eq([b.reply, b.turn, b.turnAt, b.said.map((x) => x.text)], ['Started the build.\n\nThe build passed.', 'The build passed.', 3000, ['Fix the parser.']],
      'a turn a synthetic message started: the reply goes on, the turn\'s own reply has only its words');
  }
};
