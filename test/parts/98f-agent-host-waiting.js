// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a conversation in the conversation host waits for, with what the call to approve is about: the engine's
 * waitingInput reaches a window's conversation, its snap, state.json and the host's list of conversations
 * (waitingFor.input), and goes once the request is answered.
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
  const host = createHost({ d, version: 't', log: () => {}, descendants: async () => 0, idleConversationMs: 60000, idleHostMs: 60000,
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
    c.dispose();
  } finally {
    await w.dispose();
    await host.close();
  }
};
