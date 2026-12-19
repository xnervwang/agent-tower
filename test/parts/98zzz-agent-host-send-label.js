// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window's log line for a message on its way to a conversation of the conversation host (src/agent-host/remote.js
 * send()) says the message was kept by an earlier tab or window only when it was: sent again from what a closed tab or
 * window kept (`kept`, chat/index.js resendUnsent()), not for every message the page gives an operation id. The host
 * here is a stand-in client (remote.js makeClient); ids and words are made up.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const remote = require(path.join(root, 'src', 'agent-host', 'remote.js'));
  const { dirs } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const logs = [];
  const rec = { key: 'claude:7c000000-0000-4000-8000-0000000000f1', id: '7c000000-0000-4000-8000-0000000000f1', engine: 'claude', epoch: 1, seq: 0, snap: { cwd: '/w', status: 'idle' } };
  const notes = new Set();
  const tell = (method, params) => { for (const fn of [...notes]) fn(method, params); };
  const end = { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 1 };
  const client = {
    connected: true, hello: { capabilities: ['yield', 'received'] },
    request: async (method, params) => {
      if (method === 'createSession') return rec;
      if (method === 'attach') return { epoch: 1, seq: 0, snap: rec.snap, full: true, events: [], pending: [], work: [] };
      if (method === 'send') { tell('received', { key: params.key, op: params.op }); return { end }; }
      return null;
    },
    onNotification: (fn) => { notes.add(fn); return { dispose: () => notes.delete(fn) }; },
    onReconnect: () => ({ dispose() {} }), onDisconnect: () => ({ dispose() {} }),
    ensure: async () => {}, close: () => {}, nudge: () => {},
  };
  const window = remote.createBackend({ dirs: dirs(tmp('send-label')), version: 't', start: () => {}, makeClient: () => client, log: (l) => logs.push(l),
    engines: { claude: { channels: () => [{ name: 'Claude Code', program: '', args: [], env: {} }], storageDir: tmp('send-label-store') } } });
  const conv = await window.createSession('/w', { engine: 'claude' });
  conv.on(() => {});
  await conv.history();
  const said = (op) => logs.filter((l) => l.includes(`sending ${op} `) && l.includes('reaching its conversation'));

  await conv.send('From the page.', {}, { op: 'a1b2c3d4e5f60718' });
  eq(said('a1b2c3d4e5f60718').map((l) => l.includes('(kept by an earlier tab or window)')), [false], 'a message the page sends under its own id is not said to be kept');
  await conv.send('Kept as a tab closed.', {}, { op: '0f1e2d3c4b5a6978', kept: true });
  eq(said('0f1e2d3c4b5a6978').map((l) => l.includes('(kept by an earlier tab or window)')), [true], 'one sent again from what a closed tab kept is');
  await window.dispose();
};
