// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A session list Codex's own writes do not make read again (src/engines/codex/list-files.js): Codex writes its state
 * database for more than the list shows, and while it answers a listing, so its files get new times with nothing the
 * list shows changed. A window asking for the list over and over then gets the rows it was given (index.js quietRows),
 * and the look at Codex's files (outside-changes.js) tells of no change; a rename another process writes, or a
 * conversation archived in the database, is read again at once. Against the stand-in app-server with
 * test/fake-codex/list-churn.js, which gives the log a new time at each listing, and a state database written with
 * python3 or sqlite3.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');
const { writeThreads } = require('../lib/codex-state-db');

module.exports = async ({ eq, note, tmp, root, wait }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'list-churn.js');
  const A = '01a2cccc-0000-7000-8000-000000000001';
  const B = '01a2cccc-0000-7000-8000-000000000002';
  /* A CODEX_HOME with a state database of A and B, a log of a fixed size beside it, and the index of their names. */
  const setup = (name) => {
    const dir = tmp(name);
    const home = path.join(dir, 'home');
    fs.mkdirSync(home, { recursive: true });
    const db = path.join(home, 'state_5.sqlite');
    if (!writeThreads(db, [{ id: A, cwd: '/w' }, { id: B, cwd: '/w' }])) return null;
    const wal = `${db}-wal`;
    fs.writeFileSync(wal, Buffer.alloc(4096));
    const index = path.join(home, 'session_index.jsonl');
    const named = (id, n) => `${JSON.stringify({ id, thread_name: n, updated_at: '2026-12-01T00:00:00Z' })}\n`;
    fs.writeFileSync(index, named(A, 'First') + named(B, 'Second'));
    const rowsFile = path.join(dir, 'rows.json');
    const rows = (list) => fs.writeFileSync(rowsFile, JSON.stringify(list));
    rows([{ id: A, name: 'First' }, { id: B, name: 'Second' }]);
    const logFile = path.join(dir, 'requests.jsonl');
    let t = 1798000000;
    /* Codex writes the database and its log with nothing the list shows changed: new times, the same sizes. */
    const churn = () => { t += 1; fs.utimesSync(db, t, t); fs.utimesSync(wal, t, t); };
    const lists = () => readJsonLines(logFile).filter((r) => r.method === 'thread/list').length;
    const engine = (more) => createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
      env: { FAKE_CODEX_LOG: logFile, FAKE_CODEX_EXTRA: extra, FAKE_CODEX_CHURN_ROWS: rowsFile, CODEX_HOME: home } }],
    env: process.env, listReuseMs: 0, serverIdleMs: 600000, quietListMs: 600000, ...more });
    return { db, index, named, rows, churn, lists, engine };
  };
  const names = (rows) => rows.map((r) => r.title || r.name || '').sort();

  const one = setup('codex-list-churn');
  if (!one) { note('no python3 or sqlite3 to write a stand-in of Codex\'s state database with'); return; }
  /* The look at Codex's files is put off past the check, so that only the reuse of a listing is at work. */
  const quiet = one.engine({ outsidePollMs: 1e9 });
  try {
    /* The first listing knows no CODEX_HOME yet to compare with; the second does. */
    await quiet.listSessions({});
    await quiet.listSessions({});
    const before = one.lists();
    let same = true;
    for (let i = 0; i < 30; i++) {
      one.churn();
      same = same && names(await quiet.listSessions({})).join() === 'First,Second';
    }
    eq([one.lists() - before, same], [0, true],
      'a window asking 30 times while Codex writes its database and log with nothing the list shows changed, each listing having it write the log too, is given the same rows and lists no more');
    one.rows([{ id: A, name: 'First' }, { id: B, name: 'Renamed in the terminal' }]);
    fs.appendFileSync(one.index, one.named(B, 'Renamed in the terminal'));
    const renamed = names(await quiet.listSessions({}));
    eq([renamed.join(), one.lists() > before], ['First,Renamed in the terminal', true], 'a rename another process writes to session_index.jsonl lists again at the next ask');
    const atRename = one.lists();
    one.rows([{ id: A, name: 'First', archived: true }, { id: B, name: 'Renamed in the terminal' }]);
    eq(writeThreads(one.db, [{ id: A, cwd: '/w', archived: 1, archived_at: 1797000500 }]), true, 'the stand-in database takes the archiving');
    await quiet.listSessions({});
    eq(one.lists() > atRename, true, 'a conversation archived in Codex\'s state database by another process lists again at the next ask');
  } finally {
    await quiet.dispose();
  }

  const two = setup('codex-list-churn-look');
  const POLL = 20;
  const looked = two.engine({ outsidePollMs: POLL });
  let told = 0;
  looked.onDidChangeSessions(() => { told++; });
  try {
    await looked.listSessions({});
    await looked.listSessions({});
    const before = two.lists();
    const toldBefore = told;
    /* A window asks about as often as Codex's files are looked at, each time after Codex wrote them. */
    for (let i = 0; i < 40; i++) {
      two.churn();
      await looked.listSessions({});
      await wait(POLL);
    }
    eq([told - toldBefore, two.lists() - before], [0, 0],
      'while Codex writes its files with nothing the list shows changed, looked at every 20 ms over 40 asks, the list is told of no change and not read again');
    two.rows([{ id: A, name: 'Renamed again' }, { id: B, name: 'Second' }]);
    fs.appendFileSync(two.index, two.named(A, 'Renamed again'));
    const toldAt = told;
    let seen = false;
    for (let t = 0; t < 5000 && !(seen && told > toldAt); t += POLL) {
      seen = names(await looked.listSessions({})).includes('Renamed again');
      if (!(seen && told > toldAt)) await wait(POLL);
    }
    eq([seen, told > toldAt], [true, true], 'a rename another process writes is told and read within a few looks');
  } finally {
    await looked.dispose();
  }
};
