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

  /* A message of the user's that the host sees first, before any turn of that conversation ended, is written at once in
     `saying`, which a supervisor's peek --said lists, and so is the next one; the turn's end moves them to `said`. */
  {
    const { createHostReplies } = H('host-replies.js');
    const plans = tmp('host-reply-saying');
    const listeners = new Set();
    const seen = [];
    const fire = (ev) => { seen.push(ev); for (const fn of listeners) fn({ key: 'opencode:ses_saying0001', engine: 'opencode', id: 'ses_saying0001', ev }); };
    const replies = createHostReplies({ onEvent: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
      events: () => ({ events: seen.slice() }), planOf: () => '' }, { dirOf: () => plans });
    const read = () => { try { return JSON.parse(fs.readFileSync(path.join(plans, 'ses_saying0001.reply.json'), 'utf8')); } catch (_) { return null; } };
    fire({ type: 'userMessage', text: 'Port the reader.', at: 1000 });
    const first = read();
    fire({ type: 'turnStart', at: 1000 });
    fire({ type: 'text', delta: 'Porting it.' });
    fire({ type: 'turnEnd', at: 2000 });
    const after = read();
    replies.dispose();
    eq([first && first.saying, first && first.said, after && after.saying, after && after.said.map((x) => x.text)],
      [[{ text: 'Port the reader.', at: 1000 }], [], undefined, ['Port the reader.']],
      'the host writes a message of the user\'s at once, in saying, and moves it to said when the turn ends');
  }
};
