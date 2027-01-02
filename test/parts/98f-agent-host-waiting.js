// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a conversation in the conversation host waits for, with what the call to approve is about: the engine's
 * waitingInput reaches a window's conversation, its snap, state.json and the host's list of conversations
 * (waitingFor.input), and goes once the request is answered. And the messages its program keeps queued: a window
 * reads them (queued), what the program lets it do (queueActions, in the snap), and takes one back or sends it now
 * through the host (takeBack, sendNow); a conversation whose engine has no takeBack() offers none of them.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs, instanceDirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const base = tmp('host-waiting');
  const d = dirs(base);
  const fake = createFakeEngine();
  const host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 60000, idleHostMs: 60000,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
    onExit: () => {} });
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
  try {
    await host.listen();
    const c = await w.createSession(base, {});
    await c.history();
    const seen = [];
    c.on((ev) => seen.push(ev));
    const turn = c.send('askinput');
    const asked = await until(() => seen.find((e) => e.type === 'permission'));
    const stateFile = instanceDirs(d, host.instanceId).state;
    const row = await until(() => { try { const s = JSON.parse(fs.readFileSync(stateFile, 'utf8')); const r = s.conversations[`opencode:${c.id}`]; return r && r.state === 'waiting' ? r : null; } catch (_) { return null; } }, 3000);
    const listed = (await w.conversations() || []).find((r) => r.id === c.id);
    eq([c.waitingInput, row && row.waitingFor, listed && listed.waitingFor],
      ['npm test', { kind: 'permission', tool: 'Bash', input: 'npm test' }, { kind: 'permission', tool: 'Bash', input: 'npm test' }],
      'a window reads what the call to approve is about, and state.json and the host\'s list say it with the tool');
    c.respondPermission(asked.requestId, 'allowOnce');
    await turn;
    eq([c.status, c.waitingInput], ['idle', ''], 'and it goes once the request is answered');
    eq([typeof c.takeBack, typeof c.sendNow, typeof c.queueActions], ['undefined', 'undefined', 'undefined'], 'a conversation whose engine cannot take a queued message back offers none of it');
    c.dispose();

    /* An engine's conversation that keeps a queue, as Claude Code's does. */
    const held = [{ messageId: 'u1', text: 'second', attachments: [] }, { messageId: 'u2', text: 'third', attachments: [] }];
    const asked2 = [];
    const createSession = fake.engine.createSession;
    fake.engine.createSession = async (...a) => Object.assign(await createSession(...a), {
      queued: async () => held.slice(),
      queueActions: () => ({ takeBack: true, sendNow: true }),
      takeBack: async (id) => { asked2.push(['takeBack', id]); const i = held.findIndex((x) => x.messageId === id); if (i < 0) return false; held.splice(i, 1); return true; },
      sendNow: async (id) => { asked2.push(['sendNow', id]); return id === 'u2'; },
    });
    const q = await w.createSession(base, {});
    await q.history();
    eq([await q.queued(), q.queueActions()], [held.slice(), { takeBack: true, sendNow: true }], 'a window reads the queue and what the program lets it do with it');
    eq([await q.takeBack('u1'), await q.takeBack('u1'), await q.sendNow('u2'), await q.sendNow('u9')], [true, false, true, false],
      'takes one back once, and sends one now, through the host');
    eq([asked2, (await q.queued()).map((x) => x.messageId)], [[['takeBack', 'u1'], ['takeBack', 'u1'], ['sendNow', 'u2'], ['sendNow', 'u9']], ['u2']], 'each reaching the engine with its message');
    q.dispose();

    /* One whose program also sends one queued message alone, as OpenCode's does: the window is told so, and it reaches
       the engine. An engine that does not say so (the one above) gives the window no sendOne at all. */
    const asked3 = [];
    fake.engine.createSession = async (...a) => Object.assign(await createSession(...a), {
      queued: async () => held.slice(),
      queueActions: () => ({ takeBack: true, sendNow: true, sendOne: true }),
      takeBack: async () => false,
      sendNow: async () => false,
      sendOne: async (id) => { asked3.push(['sendOne', id]); return id === 'u2'; },
    });
    const o = await w.createSession(base, {});
    await o.history();
    eq([o.queueActions(), await o.sendOne('u2'), asked3], [{ takeBack: true, sendNow: true, sendOne: true }, true, [['sendOne', 'u2']]],
      'an engine that sends one queued message alone says so to the window, and sending one reaches it');
    o.dispose();
  } finally {
    await w.dispose();
    await host.close();
  }
};
