// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message the conversation host hands to a Codex conversation (src/agent-host/module-api.js deliver) as the host
 * stops, with the Codex engine in a host started in this process and the stand-in app-server of
 * test/fake-codex-app-server.js, which test/fake-codex/host-stop.js keeps up until its input closes and has give no
 * answer to a turn/start of a message that begins with "hold". Whether the program got the message is read from its
 * request log once the host has stopped it, so that nothing here depends on how fast either process runs.
 *
 * What deliver() answers has to match what the program got: 'notReceived' only when it got nothing.
 *   - The host stopping as the message comes: the engine is closed before the message's turn/start would go out, and
 *     it does not go to the app-server being stopped. The program gets nothing, and the answer is 'notReceived'.
 *   - The host stopping once the app-server has the message, which it has not answered: the program got it, and
 *     nothing says whether Codex kept it. The answer is 'uncertain'.
 *   - The host stopping as the message comes, the engine's closing coming a turn of the event loop after the host let
 *     go of the conversation: the message still does not go to the app-server, whether or not the stand-in would
 *     answer it, and the answer is 'notReceived'.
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
  const base = tmp('codex-host-stop');
  const d = dirs(base);
  const log = path.join(base, 'requests.jsonl');
  const textOf = (params) => ((params && params.input) || []).filter((c) => c && c.type === 'text').map((c) => c.text).join('');
  /* How many turn/start requests of `words` the stand-in got. */
  const asked = (words) => readJsonLines(log).filter((r) => r.method === 'turn/start' && textOf(r.params) === words).length;
  const codexHome = tmp('codex-host-stop-home');
  const homeWas = process.env.CODEX_HOME;
  process.env.CODEX_HOME = codexHome;
  const env = { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: path.join(root, 'test', 'fake-codex', 'host-stop.js') };
  const started = [];

  /* A host with the Codex engine, configured by a window that opens one conversation, sends it a message and goes:
     the host's module API and the conversation's key. With `lateClose`, the engines close a turn of the event loop
     after the host asks them to, once what the host did as it let go of its conversations has run. */
  async function hostWithConversation({ lateClose = false } = {}) {
    const hostLog = [];
    const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
    const contexts = createContexts({ log: (l) => hostLog.push(l), spawn: runners.spawn, d });
    const backendOf = () => {
      const b = createBackend({ engines: contexts.contexts(), log: (l) => hostLog.push(l) });
      if (lateClose) { const close = b.dispose; b.dispose = () => new Promise((r) => setImmediate(r)).then(close); }
      return b;
    };
    const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 600000, idleHostMs: 600000,
      makeBackend: backendOf, onConfigure: (p) => { contexts.update(p); }, onExit: () => {} });
    started.push({ host, runners });
    await host.listen();
    const window = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 8000,
      engines: { codex: { channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env }], storageDir: base, codexSettings: () => ({}) } } });
    const conv = await window.createSession(base, {});
    await conv.send('warm');
    await window.dispose();
    const key = `codex:${conv.id}`;
    await until(() => { const r = host.records.get(key); return !!r && r.conv.status !== 'working'; });
    return { host, api: host.moduleApi(), key };
  }

  try {
    /* As the message comes: deliver() and the host's close() in the same turn of the event loop. */
    {
      const { host, api, key } = await hostWithConversation();
      const words = 'hold: relayed as the host stops';
      const p = api.deliver(key, words);
      const closing = host.close({});
      const r = await p;
      await closing;
      eq([r.outcome, asked(words)], ['notReceived', 0],
        'Codex, the host stopping as the message comes: the message does not go to the app-server being stopped, and the answer is that it was not received');
      eq(/host stopped/.test(r.reason), true, `and the answer says the host stopped: ${r.reason}`);
    }

    /* Once the app-server has the message: the host closes after the stand-in logged its turn/start. */
    {
      const { host, api, key } = await hostWithConversation();
      const words = 'hold: relayed, the host stopping once Codex has it';
      const p = api.deliver(key, words);
      eq(!!(await until(() => asked(words) === 1)), true, 'the app-server gets the turn/start of a message handed to an idle conversation, and does not answer it');
      const closing = host.close({});
      const r = await p;
      await closing;
      eq([r.outcome, asked(words)], ['uncertain', 1],
        'Codex, the host stopping once the app-server has the message, unanswered: the answer is neither received nor not received');
    }

    /* As the message comes, the engine closing a turn of the event loop after the conversation was let go of: a message
       the stand-in would leave unanswered, and one it would answer at once. */
    for (const words of ['hold: relayed as the host stops, its engine closing late', 'relayed as the host stops, its engine closing late']) {
      const { host, api, key } = await hostWithConversation({ lateClose: true });
      const p = api.deliver(key, words);
      const closing = host.close({});
      const r = await p;
      await closing;
      eq([r.outcome, asked(words)], ['notReceived', 0],
        `Codex, the host stopping as the message comes and its engine closing a turn later (${/^hold/.test(words) ? 'unanswered' : 'answered'}): the message does not go to the app-server, and the answer is that it was not received`);
    }
  } finally {
    for (const s of started) { await s.host.close({}).catch(() => {}); await s.runners.stopAll({ waitMs: 2000 }).catch(() => {}); }
    if (homeWas === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = homeWas;
  }
};
