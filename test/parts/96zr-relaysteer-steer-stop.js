// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message the conversation host hands to a Codex conversation (src/agent-host/module-api.js deliver) while its turn
 * runs, which the conversation steers into that turn (turn/steer), as the host stops. With the Codex engine in a host
 * started in this process and the stand-in app-server of test/fake-codex-app-server.js, whose "wait" turn runs until it
 * is interrupted, and which test/fake-codex/host-stop.js keeps up until its input closes and has give no answer to a
 * turn/steer of a message that begins with "hold". Whether the program got the message is read from its request log once
 * the host has stopped it, so that nothing here depends on how fast either process runs.
 *
 * What deliver() answers has to match what the program got: 'submitted' only once Codex has taken the message into the
 * turn, 'notReceived' only when it got nothing.
 *   - The host stopping as the message comes: the engine is closed before the message's turn/steer would go out, and it
 *     does not go to the app-server being stopped. The program gets nothing, and the answer is 'notReceived'.
 *   - The host stopping once the app-server has the turn/steer, which it has not answered: the program got it, and
 *     nothing says whether Codex took it into the turn. The answer is 'uncertain'.
 *   - With the host up, a turn/steer Codex answers: the message is in the turn, and the answer is 'submitted'.
 */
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
  const base = tmp('codex-steer-stop');
  const d = dirs(base);
  const log = path.join(base, 'requests.jsonl');
  const textOf = (params) => ((params && params.input) || []).filter((c) => c && c.type === 'text').map((c) => c.text).join('');
  /* How many requests of `method` with the message `words` the stand-in got. */
  const asked = (method, words) => readJsonLines(log).filter((r) => r.method === method && textOf(r.params) === words).length;
  const codexHome = tmp('codex-steer-stop-home');
  const homeWas = process.env.CODEX_HOME;
  process.env.CODEX_HOME = codexHome;
  const env = { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: path.join(root, 'test', 'fake-codex', 'host-stop.js') };
  const started = [];

  /* A host with the Codex engine, configured by a window that opens one conversation, sends it a message and goes; then
     a turn of "wait" runs in the conversation: the host, its module API, its log and the conversation's key. */
  async function hostWithRunningTurn() {
    const hostLog = [];
    const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
    const contexts = createContexts({ log: (l) => hostLog.push(l), spawn: runners.spawn, d });
    const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 600000, idleHostMs: 600000,
      makeBackend: () => createBackend({ engines: contexts.contexts(), log: (l) => hostLog.push(l) }), onConfigure: (p) => { contexts.update(p); }, onExit: () => {} });
    started.push({ host, runners });
    await host.listen();
    const window = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 8000,
      engines: { codex: { channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env }], storageDir: base, codexSettings: () => ({}) } } });
    const conv = await window.createSession(base, {});
    await conv.send('warm');
    await window.dispose();
    const key = `codex:${conv.id}`;
    await until(() => { const r = host.records.get(key); return !!r && r.conv.status !== 'working'; });
    const api = host.moduleApi();
    const waits = asked('turn/start', 'wait');
    api.send(key, 'wait');
    const running = await until(() => { const r = host.records.get(key); return !!r && r.conv.status === 'working' && asked('turn/start', 'wait') > waits; });
    return { host, api, key, hostLog, running: !!running };
  }

  try {
    /* As the message comes: deliver() and the host's close() in the same turn of the event loop. */
    {
      const { host, api, key, running } = await hostWithRunningTurn();
      eq(running, true, 'a turn of the Codex conversation runs in the app-server');
      const words = 'hold: steered as the host stops';
      const p = api.deliver(key, words);
      const closing = host.close({});
      const r = await p;
      await closing;
      eq([r.outcome, asked('turn/steer', words), asked('turn/start', words)], ['notReceived', 0, 0],
        'Codex, the host stopping as a message comes while a turn runs: its turn/steer does not go to the app-server being stopped, and the answer is that it was not received');
      eq(/host stopped/.test(r.reason), true, `and the answer says the host stopped: ${r.reason}`);
    }

    /* Once the app-server has the turn/steer: the host closes after the stand-in logged it. */
    {
      const { host, api, key } = await hostWithRunningTurn();
      const words = 'hold: steered, the host stopping once Codex has it';
      const p = api.deliver(key, words);
      eq(!!(await until(() => asked('turn/steer', words) === 1)), true, 'the app-server gets the turn/steer of a message handed to a working conversation, and does not answer it');
      const closing = host.close({});
      const r = await p;
      await closing;
      eq([r.outcome, asked('turn/steer', words), asked('turn/start', words)], ['uncertain', 1, 0],
        'Codex, the host stopping once the app-server has the turn/steer, unanswered: the answer is neither received nor not received');
    }

    /* With the host up, Codex answers the turn/steer. */
    {
      const { host, api, key, hostLog } = await hostWithRunningTurn();
      const words = 'steered while the host stays';
      const r = await api.deliver(key, words);
      eq([r.outcome, asked('turn/steer', words), asked('turn/start', words)], ['submitted', 1, 0],
        'Codex, a message handed to a working conversation whose app-server answers its turn/steer: it is submitted');
      eq(hostLog.some((l) => l.includes('the conversation took a message (steered)')), true, 'and the host says the conversation took it into the turn');
      host.records.get(key).conv.abort();
    }
  } finally {
    for (const s of started) { await s.host.close({}).catch(() => {}); await s.runners.stopAll({ waitMs: 2000 }).catch(() => {}); }
    if (homeWas === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = homeWas;
  }
};
