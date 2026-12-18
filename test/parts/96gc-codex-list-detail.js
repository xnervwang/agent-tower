// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex rows that are not read yet (src/engines/codex/session-list.js): a listing reads the turns of the newest
 * SYNC_READS conversations before it answers and the rest after it, and a row of the rest has `detail: false`, so that
 * the session list draws no dot and counts no unread reply for it, takes Codex's last write of it as its last activity,
 * and gives no time the user last wrote, which the start of its last turn could only approximate and which the list's
 * unarchiving reads. Once the rest are read the list is told, and the next listing gives them with their details. The
 * shared session source (chat/src/host/engine-source.js toSession) passes `detail: false` on to the list unless this
 * window or the conversation host says what the conversation is doing, or the row itself is running or waiting; the
 * list then keeps its dot. The app-server is test/fake-codex-app-server.js with
 * test/fake-codex/session-list.js.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const { SYNC_READS } = require(path.join(dir, 'session-list.js'));
  const { toSession } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'session-list.js');

  /* ── the engine's rows ── */
  const top = tmp('codex-list-detail');
  const proj = fs.realpathSync(top);
  const N = SYNC_READS + 10;
  const id = (n) => `01a2dddd-0000-7000-8000-${String(n).padStart(12, '0')}`;
  const BASE = 1797000000;
  const threads = [];
  const turns = {};
  for (let n = 1; n <= N; n++) {
    /* The higher n, the newer: the listing reads the newest first. */
    const updatedAt = BASE + 100 * n;
    threads.push({ id: id(n), sessionId: id(n), preview: `Thread ${n}`, name: null, cwd: proj, createdAt: BASE, updatedAt, recencyAt: updatedAt - 50,
      status: { type: 'notLoaded' }, source: 'vscode', modelProvider: 'test', model: 'gpt-test' });
    turns[id(n)] = [{ id: `turn-${n}`, status: 'completed', startedAt: updatedAt - 20, completedAt: updatedAt, items: [] }];
  }
  const file = path.join(top, 'threads.json');
  fs.writeFileSync(file, JSON.stringify({ threads, readStates: {}, turns, sections: [] }));
  const home = path.join(top, 'codex-home');
  fs.mkdirSync(home);
  const engine = createEngine({ listReuseMs: 0, quietListMs: 0, env: { ...process.env, CODEX_HOME: home }, hostPid: 1, log: () => {},
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_THREADS: file, CODEX_HOME: home } }] });
  const heard = [];
  engine.onDidChangeSessions((ev) => heard.push(ev));
  const until = async (fn, ms = 15000) => { for (let t = 0; t < ms && !fn(); t += 20) await wait(20); return fn(); };
  const byN = (rows) => new Map(rows.map((r) => [Number(r.id.slice(-12)), r]));
  const ms = (s) => s * 1000;
  try {
    const first = byN(await engine.listSessions({ folders: [proj] }));
    const notRead = [...first].filter(([, r]) => r.detail === false).map(([n]) => n).sort((a, b) => a - b);
    eq(notRead, Array.from({ length: N - SYNC_READS }, (_, i) => i + 1),
      'a listing marks `detail: false` on the oldest rows, which it reads after it answers');
    const old = first.get(1), recent = first.get(N);
    eq([old.lastActiveAt, 'lastUserAt' in old, old.lastReplyAt || 0], [ms(BASE + 100), false, 0],
      'such a row has Codex\'s last write of it as its last activity and no time the user last wrote');
    eq([recent.detail, recent.lastActiveAt, recent.lastUserAt], [undefined, ms(BASE + 100 * N), ms(BASE + 100 * N - 20)],
      'a row read before the listing answered still has its last turn\'s end and the time the user last wrote');
    const told = await until(() => heard.some((ev) => ev && !ev.sessionId));
    const again = byN(await engine.listSessions({ folders: [proj] }));
    eq([told, [...again.values()].filter((r) => r.detail === false).length, again.get(1).lastUserAt], [true, 0, ms(BASE + 80)],
      'the list hears when the rest have been read, and the next listing has details for every row');
  } catch (e) { bad(`rows not read yet: ${(e && e.stack) || e}`); }
  try { await engine.dispose(); } catch (_) { /* gone */ }

  /* ── what the shared session source passes on ── */
  try {
    const row = { id: id(1), title: 'Thread 1', cwd: proj, createdAt: ms(BASE), lastActiveAt: ms(BASE + 100), kind: 'user', status: 'idle', detail: false };
    const here = { sessionId: id(1), title: 'Thread 1', cwd: proj, activity: 'stopped', lastActiveAt: ms(BASE + 100) };
    eq([toSession(row, null).detail, toSession(row, here).detail, toSession(row, null, { host: { activity: 'working' } }).detail, toSession({ ...row, detail: undefined }, null).detail],
      [false, undefined, undefined, undefined],
      'the session source passes `detail: false` on, except for a conversation open in this window or one the conversation host says it runs');
    const waiting = toSession({ ...row, status: 'waiting', waitingFor: { kind: 'question' } }, null);
    const working = toSession({ ...row, status: 'working' }, null);
    eq([waiting.detail, waiting.activity, working.detail, working.activity], [undefined, 'waiting', undefined, 'working'],
      'nor for one that Codex\'s list or its marks show running or waiting, which keeps its dot');
  } catch (e) { bad(`toSession detail: ${(e && e.stack) || e}`); }
};
