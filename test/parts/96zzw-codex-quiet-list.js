// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window's listing of Codex conversations while nothing changed (src/engines/codex/index.js quietRows): the engine
 * has said nothing changed and Codex's state database and name index are as they were at the last listing, by their
 * modification time and size, so the rows of that listing are given again with no app-server started or kept, and an
 * app-server no conversation runs on is let go while windows keep asking. A change of those files, or the time the
 * rows are kept for running out, lists again.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, tmp, root, wait }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const dir = tmp('codex-quiet-list');
  const home = path.join(dir, 'home');
  fs.mkdirSync(home, { recursive: true });
  const db = path.join(home, 'state_5.sqlite');
  fs.writeFileSync(db, 'one');
  const logFile = path.join(dir, 'requests.jsonl');
  const starts = () => readJsonLines(logFile).filter((r) => r.method === 'initialize').length;
  const lines = [];
  const stops = () => lines.filter((l) => /^stopped the app-server of channel Test\b/.test(l)).length;
  const ids = (rows) => rows.map((r) => r.id).sort();
  const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: logFile, CODEX_HOME: home } }],
    env: process.env, listReuseMs: 0, serverIdleMs: 300, quietListMs: 2500, log: (l) => lines.push(l) });
  try {
    const first = await engine.listSessions({});
    eq(starts(), 1, 'the first listing for a window starts the app-server');
    let same = true;
    for (const until = Date.now() + 1000; Date.now() < until;) { same = same && ids(await engine.listSessions({})).join() === ids(first).join(); await wait(100); }
    eq([stops(), starts(), same], [1, 1, true],
      'a window asking every 100 ms while Codex\'s files are as they were gets the same rows, and the app-server is let go once idle');
    fs.writeFileSync(db, 'two, longer');
    await engine.listSessions({});
    eq(starts(), 2, 'once Codex\'s state database has changed, the next listing for a window starts one again');
    await wait(2700);
    const before = starts();
    await engine.listSessions({});
    eq([stops() >= 2, starts()], [true, before + 1], 'and the rows are given again for a while only: after that a listing for a window lists anew');
  } finally {
    await engine.dispose();
  }
};
