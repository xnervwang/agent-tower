// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex app-server no conversation runs on is stopped once nothing but background reads has used it for a while
 * (serverIdleMs): the conversation host's own parts list in the background (listSessions opts.background), which
 * neither starts an app-server nor keeps one running, so that a host no window is attached to lets Codex go and can end.
 */
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, tmp, root, wait }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const logFile = path.join(tmp('codex-idle-server'), 'requests.jsonl');
  const starts = () => readJsonLines(logFile).filter((r) => r.method === 'initialize').length;
  const lines = [];
  const stops = () => lines.filter((l) => /^stopped the app-server of channel Test\b/.test(l)).length;
  const ids = (rows) => rows.map((r) => r.id).sort();
  const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: logFile } }],
    env: process.env, listReuseMs: 0, serverIdleMs: 300, log: (l) => lines.push(l) });
  try {
    const first = await engine.listSessions({});
    eq(starts(), 1, 'a listing for a window starts the app-server');
    for (const until = Date.now() + 1000; Date.now() < until;) { await engine.listSessions({ background: true }); await wait(100); }
    eq([stops(), starts()], [1, 1], 'background listings every 100 ms do not keep it running: it is stopped once idle');
    const kept = await engine.listSessions({ background: true });
    eq([ids(kept), starts()], [ids(first), 1], 'with none running, a background listing gives the rows of the last listing and starts none');
    await engine.listSessions({});
    eq(starts(), 2, 'the next listing for a window starts one again');

    const conv = await engine.createSession('/w', {});
    await wait(900);
    eq(stops(), 1, 'an open conversation keeps its channel\'s app-server running');
    conv.dispose();
    await wait(900);
    eq(stops(), 2, 'and once it is closed, the app-server is stopped after the idle time');
  } finally {
    await engine.dispose();
  }
};
