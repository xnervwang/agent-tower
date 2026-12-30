// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window's listing of Codex conversations while nothing changed (src/engines/codex/index.js quietRows): the engine
 * has said nothing changed and Codex's state database and name index are as they were at the last listing, by their
 * modification time and size, so the rows of that listing are given again with no app-server started or kept, and an
 * app-server no conversation runs on is let go while windows keep asking. A change of those files, or the time the
 * rows are kept for running out, lists again. A reading of the machine's processes (src/engines/codex/background.js)
 * that finds only the work of a conversation the list has no row of changes nothing it shows, and lists nothing again.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');
const { fakePid } = require('../lib/fake-pids');
const { withScansHere } = require('../lib/scan-here');

const checks = async ({ eq, tmp, root, wait }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const BOOT = 1797000000;
  const ids = (rows) => rows.map((r) => r.id).sort();
  /* An engine with an app-server let go after 300 ms with no use, and the rows of a listing given again for
     `quietListMs`. The processes it reads are those in a folder standing in for /proc: what runs on the machine, such
     as the commands other checks running beside this one leave, is not this check's. */
  const make = (name, quietListMs) => {
    const dir = tmp(name);
    const home = path.join(dir, 'home');
    fs.mkdirSync(home, { recursive: true });
    const db = path.join(home, 'state_5.sqlite');
    fs.writeFileSync(db, 'one');
    const proc = path.join(dir, 'proc');
    fs.mkdirSync(proc);
    fs.writeFileSync(path.join(proc, 'stat'), `cpu 0 0 0\nbtime ${BOOT}\n`);
    const logFile = path.join(dir, 'requests.jsonl');
    const lines = [];
    const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: logFile, CODEX_HOME: home } }],
      env: process.env, proc, listReuseMs: 0, serverIdleMs: 300, quietListMs, log: (l) => lines.push(l) });
    return { engine, db, proc,
      starts: () => readJsonLines(logFile).filter((r) => r.method === 'initialize').length,
      stops: () => lines.filter((l) => /^stopped the app-server of channel Test\b/.test(l)).length };
  };
  /* Asks for a window's listing every 100 ms until five have been given since its app-server was let go, for 10 s at
     most: { same, letGo }, whether every listing gave the rows of `want` and the app-server was let go. */
  const askUntilLetGo = async (e, want) => {
    let same = true;
    let after = 0;
    for (const until = Date.now() + 10000; Date.now() < until && after < 5;) {
      same = same && ids(await e.engine.listSessions({})).join() === ids(want).join();
      if (!e.engine.appServers().length) after++;
      await wait(100);
    }
    return { same, letGo: after >= 5 };
  };

  const a = make('codex-quiet-list', 2500);
  try {
    const first = await a.engine.listSessions({});
    eq(a.starts(), 1, 'the first listing for a window starts the app-server');
    /* The first listing's rows are not given again: Codex's home is known only once its app-server has named it. The
       window's next listing is the first whose rows can be, and it uses the app-server the first started unless that
       was let go in between, as where comparing Codex's files once the first listing ended took longer than 300 ms. */
    await a.engine.listSessions({});
    const started = a.starts();
    const asked = await askUntilLetGo(a, first);
    eq([a.starts() - started, a.stops() === a.starts(), asked.letGo, asked.same], [0, true, true, true],
      'a window asking every 100 ms while Codex\'s files are as they were gets the same rows, and the app-server is let go once idle');
    fs.writeFileSync(a.db, 'two, longer');
    await a.engine.listSessions({});
    eq(a.starts(), started + 1, 'once Codex\'s state database has changed, the next listing for a window starts one again');
    await wait(2700);
    const before = a.starts();
    await a.engine.listSessions({});
    eq([a.stops() >= 2, a.starts()], [true, before + 1], 'and the rows are given again for a while only: after that a listing for a window lists anew');
  } finally {
    await a.engine.dispose();
  }

  /* ── a reading of the machine's processes ── */
  const b = make('codex-quiet-list-procs', 60000);
  /* The stand-in app-server's one conversation, which the list has a row of, and one it has none of. */
  const LISTED = '01a2ffff-0000-7000-8000-000000000001';
  const OTHER = '01a2ffff-0000-7000-8000-0000000000aa';
  /* A shell of conversation `thread` that left Codex, the leader of a session of its own. */
  const leftShell = (n, thread) => {
    const d = path.join(b.proc, String(fakePid(n)));
    fs.mkdirSync(d);
    fs.writeFileSync(path.join(d, 'stat'), `${fakePid(n)} (bash) S 1 ${fakePid(n)} ${fakePid(n)} 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${10 * n} 0 0\n`);
    fs.writeFileSync(path.join(d, 'cmdline'), '/bin/bash\0job.sh\0');
    fs.writeFileSync(path.join(d, 'environ'), `PATH=/usr/bin\0CODEX_THREAD_ID=${thread}\0`);
  };
  const told = [];
  const sub = b.engine.onDidChangeSessions((ev) => told.push(ev));
  try {
    const first = await b.engine.listSessions({});
    await b.engine.listSessions({});
    const asked = await askUntilLetGo(b, first);
    const started = b.starts();
    const heard = told.length;
    leftShell(10, OTHER);
    await b.engine.scanLeftRunning();
    const rows = await b.engine.listSessions({});
    eq([asked.letGo, told.length - heard, b.starts() - started, ids(rows).join() === ids(first).join()], [true, 0, 0, true],
      'a reading that finds a command of a conversation the list has no row of tells the list nothing, and a window\'s rows are given again with no app-server started');
    leftShell(12, LISTED);
    await b.engine.scanLeftRunning();
    const now = await b.engine.listSessions({});
    const row = now.find((r) => r.id === LISTED) || {};
    eq([told.length > heard, b.starts() - started, (row.leftRunning || {}).detached], [true, 1, 1],
      'one that finds a command of the conversation the list has a row of tells it, and the window\'s next listing lists anew to show it');
  } finally {
    sub.dispose();
    await b.engine.dispose();
  }
};

module.exports = withScansHere(checks, ['codexThreads']);
