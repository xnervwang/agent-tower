// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the conversation host's deliver() and setModel() (src/agent-host/module-api.js) do with a Codex conversation,
 * as Codex's own extension does with one: a message handed over while a turn runs joins that turn (turn/steer) rather
 * than waiting in the queue for the next one; the refusals use its words, for a conversation waiting for an approval and
 * for one the host does not have open; and a supervisor's model change made while no window shows the conversation is
 * recorded in its model file, for the window that shows it next to tell the user. With the Codex engine in a host
 * started in this process and the stand-in app-server of test/fake-codex-app-server.js.
 */
const fs = require('fs');
const path = require('path');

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
  const base = tmp('codex-host-relay');
  const d = dirs(base);
  const log = path.join(base, 'requests.jsonl');
  const requests = () => { try { return fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
  /* The plans folder of the Codex conversations is under CODEX_HOME, here a folder of this check. */
  const codexHome = tmp('codex-host-relay-home');
  const homeWas = process.env.CODEX_HOME;
  process.env.CODEX_HOME = codexHome;
  const hostLog = [];
  const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
  const contexts = createContexts({ log: (l) => hostLog.push(l), spawn: runners.spawn, d });
  let api = null;
  const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, descendants: async () => 0, idleConversationMs: 60000, idleHostMs: 60000,
    makeBackend: () => createBackend({ engines: contexts.contexts(), log: (l) => hostLog.push(l) }), onConfigure: (p) => { contexts.update(p); }, onExit: () => {},
    modules: [(a) => { api = a; return { dispose() {} }; }] });
  eq(await host.listen(), { listening: true }, 'a host with the Codex engine listens');
  const window = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000,
    engines: { codex: { channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log } }], storageDir: base, codexSettings: () => ({}) } } });
  try {
    const conv = await window.createSession(base, {});
    const key = `codex:${conv.id}`;
    await conv.send('hello');
    await until(() => api.record(key) && api.record(key).status === 'idle');
    const body = line.compose({ title: 'Other', sourceId: 'codex', sessionId: '01a20000-0000-7000-8000-0000000000a1', text: 'Join the turn that runs.' });

    /* A message while a turn runs joins it. */
    const running = conv.send('wait');
    await until(() => api.record(key).status === 'working');
    await until(() => requests().some((r) => r.method === 'turn/start' && JSON.stringify(r.params).includes('"wait"')));
    const r1 = await api.deliver(key, body);
    await until(() => requests().some((r) => r.method === 'turn/steer'), 5000);
    const steer = requests().find((r) => r.method === 'turn/steer');
    eq([r1.outcome, !!steer && JSON.stringify(steer.params.input).includes('Join the turn that runs.')], ['submitted', true],
      "a message handed to a Codex conversation while its turn runs goes into that turn (turn/steer), as Codex's own extension hands it");
    conv.abort();
    await running;
    await until(() => api.record(key).status === 'idle');

    /* Waiting for an approval: refused in Codex's words. */
    const asking = conv.send('approve');
    await until(() => api.record(key).status === 'waiting');
    const r2 = await api.deliver(key, body);
    eq([r2.outcome, r2.reason, r2.waiting], ['notReceived', 'it is waiting for its user to approve a tool or answer a question', true],
      "one waiting for an approval is refused in the words of Codex's own extension, naming no tool");
    conv.abort();
    await asking;

    /* Not open in the host. */
    const r3 = await api.deliver('codex:01a20000-0000-7000-8000-0000000000ff', body);
    eq([r3.outcome, r3.reason], ['notReceived', 'no VS Code window that has the conversation open took it within 15 seconds'],
      'one the host does not have open is refused as no window took it');

    /* A supervisor's model change while no window shows the conversation is recorded for the window that shows it next. */
    await until(() => api.record(key).status === 'idle');
    const by = { key: 'codex:01a20000-0000-7000-8000-0000000000b5', title: 'Lead' };
    const m = await api.setModel(key, { model: 'gpt-mini', effort: 'low', by });
    const file = path.join(codexHome, 'plugins', 'data', 'agent-work-plan-agent-tower', `${conv.id}.model.json`);
    let rec = null;
    try { rec = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { rec = null; }
    const ch = rec && rec.change;
    eq([m.outcome, m.model, m.effort, rec && rec.model, rec && rec.effort, rec && rec.agent],
      ['set', 'gpt-mini', 'low', 'gpt-mini', 'low', 'codex'], 'the host changes the model and writes it into the model file, named as Codex names it');
    eq(ch && [ch.by, ch.byTitle, ch.from.model, ch.told], [by.key, by.title, 'gpt-test', false],
      'with the change: who asked, the model before, and told false for the window that shows the conversation next');
    conv.dispose();
  } finally {
    await window.dispose();
    await host.close({});
    if (homeWas === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = homeWas;
  }
};
