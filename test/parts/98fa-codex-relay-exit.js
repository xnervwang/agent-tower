// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message the conversation host hands to a Codex conversation (src/agent-host/module-api.js deliver) as its
 * app-server exits: Codex given SIGTERM goes on for a moment, and a request that comes then gets no answer. With the
 * Codex engine in a host started in this process and the stand-in app-server of test/fake-codex-app-server.js, which
 * test/fake-codex/exit-turn.js makes exit, unanswering, on the first turn/start or turn/steer after the check arms it.
 *
 * A message Codex neither answered, nor reported, nor wrote down goes to the app-server started after it, once: the
 * receipt says it was taken and the new program runs one turn for it. One the old program reported or wrote down before
 * it exited is not sent again, so that the model does not get it twice; the receipt says it was taken, since Codex has
 * it, and the turn's end says why it did not start.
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
  const line = require(path.join(root, 'chat', 'src', 'shared', 'message-line.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const base = tmp('codex-relay-exit');
  const d = dirs(base);
  const log = path.join(base, 'requests.jsonl');
  const arm = path.join(base, 'exit-arm.json');
  const requests = () => { try { return readJsonLines(log); } catch (_) { return []; } };
  const textOf = (params) => ((params && params.input) || []).filter((c) => c && c.type === 'text').map((c) => c.text).join('');
  /* The requests of `method` whose message holds `words`. */
  const asked = (method, words) => requests().filter((r) => r.method === method && textOf(r.params).includes(words));
  const codexHome = tmp('codex-relay-exit-home');
  const homeWas = process.env.CODEX_HOME;
  process.env.CODEX_HOME = codexHome;
  const hostLog = [];
  const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
  const contexts = createContexts({ log: (l) => hostLog.push(l), spawn: runners.spawn, d });
  let api = null;
  const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 60000, idleHostMs: 60000,
    makeBackend: () => createBackend({ engines: contexts.contexts(), log: (l) => hostLog.push(l) }), onConfigure: (p) => { contexts.update(p); }, onExit: () => {},
    modules: [(a) => { api = a; return { dispose() {} }; }] });
  eq(await host.listen(), { listening: true }, 'a host with the Codex engine listens');
  const env = { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: path.join(root, 'test', 'fake-codex', 'exit-turn.js'), FAKE_CODEX_EXIT_TURN: arm };
  const window = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000,
    engines: { codex: { channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env }], storageDir: base, codexSettings: () => ({}) } } });
  const body = (words) => line.compose({ title: 'Lead', sourceId: 'claude-code', sessionId: '0c3da6fb-0000-4000-8000-0000000000a1', text: words });
  const doneOf = (id) => { try { return JSON.parse(fs.readFileSync(`${arm}.${id}.done`, 'utf8')); } catch (_) { return null; } };
  try {
    const conv = await window.createSession(base, {});
    const key = `codex:${conv.id}`;
    await conv.send('hello');
    await until(() => api.record(key) && api.record(key).status === 'idle');
    const rec = () => host.records.get(key);
    const pid = () => (rec() && rec().conv && rec().conv._server ? rec().conv._server.pid : 0);
    /* Hands `words` over as the program exits on the request `on` arms; resolves once the conversation's send() of it
       has ended, with the answer, the events from then and the program before and after. */
    const handOver = async (id, words, armed) => {
      fs.writeFileSync(arm, JSON.stringify({ id, ...armed }));
      const before = pid();
      const since = api.events(key).seq;
      const r = await api.deliver(key, body(words));
      const got = rec() && rec().handed.find((h) => h.text.includes(words));
      if (got) await got.got.end;
      await until(() => api.record(key) && api.record(key).status !== 'working');
      const evs = (api.events(key, since).events || []).map((x) => x.ev);
      const mine = evs.findIndex((e) => e.type === 'userMessage' && String(e.text || '').includes(words));
      const failed = mine >= 0 ? evs.slice(mine + 1).find((e) => e.type === 'turnEnd' && e.reason === 'error') : null;
      return { r, before, after: pid(), done: doneOf(id), shown: evs.filter((e) => e.type === 'userMessage' && String(e.text || '').includes(words)).length,
        began: mine >= 0 ? evs.slice(mine + 1).filter((e) => e.type === 'turnStart').length : 0,
        replied: mine >= 0 && evs.slice(mine + 1).some((e) => e.type === 'turnEnd' && e.reason !== 'error'),
        end: failed && failed.error ? String(failed.error.message || '') : '' };
    };

    /* Neither answered, reported nor written down: it goes to the next program, once. */
    {
      const x = await handOver('idle-lost', 'Relay one, lost as Codex exits.', { on: 'turn/start' });
      eq([x.r.outcome, !!x.done, x.done && x.done.pid === x.before, x.after > 0 && x.after !== x.before],
        ['submitted', true, true, true],
        'a message handed to a Codex conversation whose app-server exits as it comes, unanswered, is taken: it goes to the app-server started after it');
      eq([asked('turn/start', 'Relay one').length, x.shown, x.began, x.replied], [2, 1, 1, true],
        'the new program gets its turn/start once, and the conversation shows the message once and runs one turn for it');
      eq(hostLog.some((l) => l.includes(`conversation ${conv.id} resumed after Codex restarted`)), true, 'the conversation is resumed on the new program first');
    }

    /* Read the old way where the app-server has no thread/turns/list: the same. */
    {
      const x = await handOver('idle-old', 'Relay two, read the old way.', { on: 'turn/start', noTurnsList: true });
      eq([x.r.outcome, asked('turn/start', 'Relay two').length, x.shown, x.began, x.replied], ['submitted', 2, 1, 1, true],
        'where the new app-server has no thread/turns/list, its thread/read with the turns says the message is not in the record, and it goes once');
    }

    /* Written down before the program exited: not sent again, and submitted, since Codex has it: an answer that it was
       not received would have it sent again, and the model would get it twice. */
    {
      const x = await handOver('idle-kept', 'Relay three, written down.', { on: 'turn/start', records: true });
      eq([x.r.outcome, asked('turn/start', 'Relay three').length, x.began], ['submitted', 1, 0],
        'one the old program wrote down before it exited is not sent to the new one, and is submitted: Codex has it');
      eq(/Codex recorded the message/.test(x.end), true, `and the turn's end says Codex has it in the conversation's record: ${x.end}`);
    }

    /* Reported before the program exited: the same. */
    {
      const x = await handOver('idle-said', 'Relay four, reported.', { on: 'turn/start', says: true });
      eq([x.r.outcome, asked('turn/start', 'Relay four').length, x.began], ['submitted', 1, 0],
        'as is one the old program reported (its userMessage item) before it exited');
    }

    /* While a turn runs the message joins it (turn/steer); one the old program wrote down is not started again. */
    {
      const running = conv.send('wait');
      await until(() => api.record(key).status === 'working');
      await until(() => requests().some((r) => r.method === 'turn/start' && textOf(r.params) === 'wait'));
      const x = await handOver('steer-kept', 'Relay five, steered and written down.', { on: 'turn/steer', records: true });
      await running;
      eq([asked('turn/steer', 'Relay five').length, asked('turn/start', 'Relay five').length], [1, 0],
        'a message steered into the running turn that the old program wrote down before it exited does not start a turn on the new program');
      eq(x.r.outcome, 'submitted', 'and the answer is the one of a message steered into the running turn');
    }

    /* Steered and lost: it starts a turn on the new program, once. */
    {
      await until(() => api.record(key).status === 'idle');
      const running = conv.send('wait');
      await until(() => api.record(key).status === 'working');
      await until(() => requests().filter((r) => r.method === 'turn/start' && textOf(r.params) === 'wait').length >= 2);
      const x = await handOver('steer-lost', 'Relay six, steered and lost.', { on: 'turn/steer' });
      await running;
      eq([x.r.outcome, asked('turn/steer', 'Relay six').length, asked('turn/start', 'Relay six').length, x.shown], ['submitted', 1, 1, 1],
        'a message steered as the program exits, which it neither answered nor wrote down, starts a turn on the new program once');
    }
    conv.dispose();
  } finally {
    await window.dispose();
    await host.close({});
    if (homeWas === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = homeWas;
  }
};
