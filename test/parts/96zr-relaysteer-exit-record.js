// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the conversation host's deliver() (src/agent-host/module-api.js) answers for a message whose Codex app-server
 * exited before it answered its turn/start or turn/steer, when the message is not sent again to the app-server started
 * after it. With the Codex engine in a host started in this process and the stand-in app-server of
 * test/fake-codex-app-server.js, which test/fake-codex/exit-turn.js makes exit, unanswering, on the first turn/start or
 * turn/steer after the check arms it.
 *
 * The answer has to match what Codex has: 'submitted' when it has the message, 'notReceived' only when it has not,
 * 'uncertain' when that is not known.
 *   - The old app-server wrote the message down, which the new one's record shows, or reported it (its user message
 *     item) before it exited: Codex has it, and the answer is 'submitted'. It is not sent again.
 *   - The new app-server cannot read the record: whether Codex kept the message is not known, and the answer is
 *     'uncertain'. It is not sent again.
 *   - The old app-server neither wrote it down nor reported it, and the new one refuses it: Codex has nothing, and the
 *     answer is 'notReceived'.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const { createContexts } = H('context.js');
  const remote = H('remote.js');
  const { createBackend } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const base = tmp('codex-exit-record');
  const d = dirs(base);
  const log = path.join(base, 'requests.jsonl');
  const arm = path.join(base, 'exit-arm.json');
  const requests = () => { try { return readJsonLines(log); } catch (_) { return []; } };
  const textOf = (params) => ((params && params.input) || []).filter((c) => c && c.type === 'text').map((c) => c.text).join('');
  /* The requests of `method` whose message holds `words`. */
  const asked = (method, words) => requests().filter((r) => r.method === method && textOf(r.params).includes(words)).length;
  const codexHome = tmp('codex-exit-record-home');
  const homeWas = process.env.CODEX_HOME;
  process.env.CODEX_HOME = codexHome;
  const hostLog = [];
  const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
  const contexts = createContexts({ log: (l) => hostLog.push(l), spawn: runners.spawn, d });
  let api = null;
  const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 60000, idleHostMs: 60000,
    makeBackend: () => createBackend({ engines: contexts.contexts(), log: (l) => hostLog.push(l) }), onConfigure: (p) => { contexts.update(p); }, onExit: () => {},
    modules: [(a) => { api = a; return { dispose() {} }; }] });
  await host.listen();
  const env = { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: path.join(root, 'test', 'fake-codex', 'exit-turn.js'), FAKE_CODEX_EXIT_TURN: arm };
  const window = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000,
    engines: { codex: { channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env }], storageDir: base, codexSettings: () => ({}) } } });
  const doneOf = (id) => { try { return JSON.parse(fs.readFileSync(`${arm}.${id}.done`, 'utf8')); } catch (_) { return null; } };
  try {
    const conv = await window.createSession(base, {});
    const key = `codex:${conv.id}`;
    await conv.send('hello');
    await until(() => api.record(key) && api.record(key).status === 'idle');
    const rec = () => host.records.get(key);
    /* Hands `words` over as the program exits on the request `armed.on` names; resolves once the conversation's send()
       of it has ended, with the answer and what came of it. */
    const handOver = async (id, words, armed) => {
      fs.writeFileSync(arm, JSON.stringify({ id, ...armed }));
      const since = api.events(key).seq;
      const r = await api.deliver(key, words);
      const got = rec() && rec().handed.find((h) => h.text.includes(words));
      if (got) await got.got.end;
      await until(() => api.record(key) && api.record(key).status !== 'working');
      const evs = (api.events(key, since).events || []).map((x) => x.ev);
      const mine = evs.findIndex((e) => e.type === 'userMessage' && String(e.text || '').includes(words));
      return { r, done: doneOf(id), began: mine >= 0 ? evs.slice(mine + 1).filter((e) => e.type === 'turnStart').length : 0 };
    };
    /* A turn of "wait" runs, for the message to be steered into: { running }, its send(). */
    const runningTurn = async () => {
      await until(() => api.record(key).status === 'idle');
      const waits = requests().filter((r) => r.method === 'turn/start' && textOf(r.params) === 'wait').length;
      const running = conv.send('wait');
      await until(() => api.record(key).status === 'working' && requests().filter((r) => r.method === 'turn/start' && textOf(r.params) === 'wait').length > waits);
      return { running };
    };

    /* Codex has it. */
    {
      const x = await handOver('kept', 'Exit one, written down.', { on: 'turn/start', records: true });
      eq([x.r.outcome, !!x.done, asked('turn/start', 'Exit one'), x.began], ['submitted', true, 1, 0],
        'a message the old app-server wrote down before it exited, unanswered, is submitted: Codex has it, and it is not sent to the new one');
    }
    {
      const x = await handOver('said', 'Exit two, reported.', { on: 'turn/start', says: true });
      eq([x.r.outcome, !!x.done, asked('turn/start', 'Exit two'), x.began], ['submitted', true, 1, 0],
        'as is one it reported (its user message item) before it exited');
    }
    {
      const { running } = await runningTurn();
      const x = await handOver('steer-kept', 'Exit three, steered and written down.', { on: 'turn/steer', records: true });
      await running;
      eq([x.r.outcome, !!x.done, asked('turn/steer', 'Exit three'), asked('turn/start', 'Exit three')], ['submitted', true, 1, 0],
        'and one steered into the running turn that the old app-server wrote down before it exited');
    }

    /* Not known. */
    {
      await until(() => api.record(key).status === 'idle');
      const x = await handOver('unreadable', 'Exit four, record unread.', { on: 'turn/start', unreadable: true });
      eq([x.r.outcome, !!x.done, asked('turn/start', 'Exit four'), x.began], ['uncertain', true, 1, 0],
        'a message whose app-server exited unanswered, where the new app-server cannot read the record, is neither received nor not received, and is not sent again');
      eq(/not known/.test(x.r.reason), true, `and the answer says whether Codex kept it is not known: ${x.r.reason}`);
    }
    {
      const { running } = await runningTurn();
      const x = await handOver('steer-unreadable', 'Exit five, steered, record unread.', { on: 'turn/steer', unreadable: true });
      await running;
      eq([x.r.outcome, !!x.done, asked('turn/steer', 'Exit five'), asked('turn/start', 'Exit five')], ['uncertain', true, 1, 0],
        'nor is one steered into the running turn as its app-server exited, unanswered, with the record unread');
    }

    /* Codex has nothing. */
    {
      await until(() => api.record(key).status === 'idle');
      const x = await handOver('refused', 'Exit six, refused by the next.', { on: 'turn/start', refuse: true });
      eq([x.r.outcome, !!x.done, asked('turn/start', 'Exit six'), x.began], ['notReceived', true, 2, 0],
        'a message the old app-server neither wrote down nor reported, which the new one refuses, is not received');
    }
    conv.dispose();
  } finally {
    await window.dispose();
    await host.close({});
    if (homeWas === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = homeWas;
  }
};
