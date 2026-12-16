// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An app-server a window's listing is using is not let go as idle (src/engines/codex/index.js stopIdle, listNow): its
 * idle time counts from when it is ready and from the end of each listing, and a listing still running keeps it in use.
 * Here the stand-in app-server takes far longer to answer initialize and thread/list than the idle time, so a sweep
 * that counted from the moment the app-server was asked for would stop it before the listing was done.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, tmp, root, wait }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const dir = tmp('codex-idle-busy');
  const home = path.join(dir, 'home');
  fs.mkdirSync(home, { recursive: true });
  const slow = path.join(dir, 'slow.js');
  /* Answers initialize and thread/list only after 900 ms, the second through the stand-in's own answer. */
  fs.writeFileSync(slow, `'use strict';
const inner = new Set();
exports.handle = (method, params, fake) => {
  if (method !== 'initialize' && method !== 'thread/list') return false;
  const key = method + JSON.stringify(params || {});
  if (inner.has(key)) { inner.delete(key); return false; }
  setTimeout(() => {
    if (method === 'initialize') return fake.reply({ userAgent: 'fake/0.0.1', codexHome: process.env.CODEX_HOME || '/nowhere', platformFamily: 'unix', platformOs: 'linux' });
    fake.reply({ data: [], nextCursor: null });
  }, 900);
  return true;
};
`);
  const logFile = path.join(dir, 'requests.jsonl');
  const starts = () => readJsonLines(logFile).filter((r) => r.method === 'initialize').length;
  const lines = [];
  const stops = () => lines.filter((l) => /^stopped the app-server of channel Test\b/.test(l)).length;
  const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: logFile, CODEX_HOME: home, FAKE_CODEX_EXTRA: slow } }],
    env: process.env, listReuseMs: 0, serverIdleMs: 300, quietListMs: 0, log: (l) => lines.push(l) });
  try {
    const rows = await engine.listSessions({});
    eq([Array.isArray(rows), starts(), stops()], [true, 1, 0],
      'a listing whose app-server takes longer to start and to answer than the idle time gets its rows from the one app-server it started, which is not let go meanwhile');
    for (const until = Date.now() + 5000; Date.now() < until && !stops();) await wait(50);
    eq([stops(), starts()], [1, 1], 'once the listing is over and the idle time has passed, the app-server is let go');
  } finally {
    await engine.dispose();
  }
};
