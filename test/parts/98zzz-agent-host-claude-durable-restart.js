// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The durable prompts of a Claude Code conversation (the project's .claude/scheduled_tasks.json) when its program is
 * started again and runs no turn, as when a page opens the conversation or a conversation host that started again
 * resumes it: the program takes them up again and the project's scheduler lock as it starts, but sends its init message
 * only once a turn begins.
 *   - mapper.js programStarted(), which conversation.js calls once the program has answered initialize, lists them;
 *     the init message of a later turn lists them no second time;
 *   - through the conversation host, with the stand-in program of 96b-engine-claude.js, which also sends its init
 *     message only for a message: a conversation resumed from its transcript whose program was started with no turn
 *     has its durable prompt in the session manager's snapshot, which the agent map draws, as one that will be
 *     delivered.
 * Ids are made up.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const S = '6d5c4b3a-2f1e-4a0b-9c8d-7e6f5a4b3c2d';
  const OTHER = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
  const T0 = Date.parse('2026-12-03T08:00:00.000Z');
  /* Writes into folder `cwd` a task file with one durable prompt of session `sid`. */
  const tasks = (cwd, sid, createdAt = T0) => {
    fs.mkdirSync(path.join(cwd, '.claude'), { recursive: true });
    fs.writeFileSync(path.join(cwd, '.claude', 'scheduled_tasks.json'), JSON.stringify({ tasks: [
      { id: 'd7e6f5a4', cron: '7 3 * * *', prompt: 'Nightly check\nof the queue', recurring: true, createdAt, createdBySessionId: sid },
    ] }));
    return cwd;
  };
  const brief = (i) => ({ kind: i.kind, id: i.id, durable: i.durable, armed: i.armed });

  /* The mapper */
  {
    const cwd = tasks(tmp('durable-restart'), S);
    const m = M.createMapper({ now: () => T0 });
    eq(m.pendingNow().items, [], 'before its program starts, the conversation lists nothing');
    m.programStarted(S, cwd);
    eq(m.pendingNow().items.map(brief), [{ kind: 'loop', id: 'd7e6f5a4', durable: true, armed: true }],
      'once its program has answered initialize, with no init message yet, the durable prompt it took up again is listed and will be delivered');
    const evs = m.feed({ type: 'system', subtype: 'init', session_id: S, cwd, model: 'claude-x', tools: [] });
    eq([evs.filter((e) => e.type === 'pending'), m.pendingNow().items.length], [[], 1], 'the init message of its first turn lists it no second time');
    const other = M.createMapper({ now: () => T0 });
    other.programStarted(OTHER, cwd);
    eq(other.pendingNow().items, [], 'another conversation in the same folder does not list it');
    const later = M.createMapper({ now: () => T0 });
    later.feed({ type: 'system', subtype: 'init', session_id: S, cwd, model: 'claude-x', tools: [] });
    eq(later.pendingNow().items.map(brief), [{ kind: 'loop', id: 'd7e6f5a4', durable: true, armed: true }],
      'a program that sends its init message before the conversation was told it started lists it from there, as before');
  }

  /* Through the conversation host */
  {
    const H = (f) => require(path.join(root, 'src', 'agent-host', f));
    const { dirs } = H('dirs.js');
    const { createHost } = H('host.js');
    const { createRunners } = H('runners.js');
    const remote = H('remote.js');
    const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
    const { createSessionManager } = require(path.join(root, 'chat', 'src', 'host', 'session-manager.js'));
    const { projectName } = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
    const { fakeProgram } = require('./96b-engine-claude.js');
    const until = async (f, ms = 15000, step = 50) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

    const fake = path.join(tmp('durable-restart-fake'), 'fake-claude.js');
    fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
    const log = path.join(tmp('durable-restart-log'), 'fake.jsonl');
    const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CHANNEL: 'Fake', FAKE_CLAUDE_LOG: log } };
    const config = tmp('durable-restart-config');
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const base = tmp('durable-restart-host');
    const d = dirs(base);
    const hostLog = [];
    const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
    const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 600000, idleHostMs: 600000,
      makeBackend: () => createRouter({ engines: { claude: { channels: () => [chan], env, storageDir: tmp('durable-restart-store'), spawn: runners.spawn, log: () => {}, idleStopMs: 600000 } } }) });
    await host.listen();
    const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { claude: { channels: () => [chan], storageDir: base } } });
    const manager = createSessionManager({ makeConversation: ({ id }) => w.session(id), goesOn: () => true, log: () => {} });
    try {
      /* A conversation with a transcript that this host has not opened, as after the host started again. */
      const cwd = tmp('durable-restart-cwd');
      const id = '4f3e2d1c-0b9a-4876-a5b4-c3d2e1f0a9b8';
      tasks(cwd, id, Date.now());
      const proj = path.join(config, 'projects', projectName(cwd));
      fs.mkdirSync(proj, { recursive: true });
      fs.writeFileSync(path.join(proj, `${id}.jsonl`), JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'hello' }] },
        uuid: '00000000-0000-4000-8000-000000000611', parentUuid: null, timestamp: new Date().toISOString(), cwd, sessionId: id }) + '\n');
      const rows = await w.listSessions({ folders: [cwd] });
      if (!rows.some((x) => x.id === id)) throw new Error(`the session list does not have ${id}: ${JSON.stringify(rows.map((x) => x.id))}`);
      const r = await manager.open(id);
      if (!r.ok) throw new Error(`the manager could not open ${id}: ${r.error}`);
      manager.attach(id, { name: 'tab' });
      const conv = r.entry.conversation;
      await conv.history();
      await conv.start();
      const listed = () => ((manager.snapshot(id) || {}).scheduled || []).map((x) => [x.id, x.prompt, x.durable, x.armed]);
      const got = await until(() => listed().length && listed());
      const lines = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
      const started = lines.filter((x) => Array.isArray(x.args));
      eq([got, started.length, started.length && started[0].args.includes('--resume'), lines.some((x) => typeof x.received === 'string')],
        [[['d7e6f5a4', 'Nightly check\nof the queue', true, true]], 1, true, false],
        'a conversation the host resumed lists its durable prompt as one that will be delivered once its program has started, with no message sent and no turn run');
    } catch (e) {
      bad(`durable prompts of a conversation resumed through the conversation host: ${(e && e.stack) || e}; host log: ${hostLog.slice(-6).join(' | ').slice(0, 800)}`);
    } finally {
      await w.dispose();
      await host.close({});
      await wait(300);
    }
  }
};
