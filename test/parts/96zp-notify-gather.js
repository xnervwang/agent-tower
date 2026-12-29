// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notices a Codex conversation gets when the commands it left running detached stop
 * (src/engines/codex/background.js): ends that come close together go in one notice and open one turn. A notice waits
 * BATCH_QUIET_MS after the latest end, or BATCH_MAX_MS after the oldest, the same as the Claude engine's
 * (src/engines/claude/notices.js); ends further apart than that get notices of their own; and a notice still waits for
 * a turn that runs to end. Against a folder standing in for /proc, a clock and a timer the check moves itself, and
 * stand-in conversations.
 */
const fs = require('fs');
const path = require('path');
const { fakePid } = require('../lib/fake-pids');
const { withScansHere } = require('../lib/scan-here');

const checks = async ({ eq, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const bg = require(path.join(dir, 'background.js'));
  const claudeNotices = require(path.join(root, 'src', 'engines', 'claude', 'notices.js'));
  const { NOTICE_HEAD } = require(path.join(dir, 'conversation.js'));
  const FP = fakePid;
  const BOOT = 1797000000;
  const flush = () => new Promise((r) => setImmediate(r));

  eq([bg.BATCH_QUIET_MS, bg.BATCH_MAX_MS], [claudeNotices.BATCH_QUIET_MS, claudeNotices.BATCH_MAX_MS],
    'a Codex conversation\'s ends are gathered into one notice over the same spans as a Claude Code conversation\'s');

  const proc = tmp('codex-gather-proc');
  fs.writeFileSync(path.join(proc, 'stat'), `cpu 0 0 0\nbtime ${BOOT}\n`);
  const put = (pid, { comm = 'bash', start = 100, argv, env = {} }) => {
    const d = path.join(proc, String(pid));
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'stat'), `${pid} (${comm}) S 1 ${pid} ${pid} 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${start} 0 0\n`);
    fs.writeFileSync(path.join(d, 'cmdline'), `${argv.join('\0')}\0`);
    fs.writeFileSync(path.join(d, 'environ'), Object.entries({ PATH: '/usr/bin', ...env }).map(([k, v]) => `${k}=${v}`).join('\0') + '\0');
  };
  const drop = (pid) => fs.rmSync(path.join(proc, String(pid)), { recursive: true, force: true });
  const claudeHome = tmp('codex-gather-claude');
  fs.mkdirSync(path.join(claudeHome, 'sessions'), { recursive: true });
  fs.mkdirSync(path.join(claudeHome, 'jobs'), { recursive: true });

  let clock = BOOT * 1000 + 3600e3;
  const notices = new Map();
  const listeners = new Map();
  const conv = (id, title) => {
    listeners.set(id, new Set());
    return { id, title, status: 'idle', turnRunning: false, backgroundWork: () => [], rolloutPath: () => '', hasThread: () => true,
      on: (fn) => { listeners.get(id).add(fn); return () => listeners.get(id).delete(fn); },
      sendNotice: async (text) => { if (!notices.has(id)) notices.set(id, []); notices.get(id).push({ at: clock, text }); return { type: 'turnEnd' }; } };
  };
  const emit = (id, ev) => { for (const fn of listeners.get(id) || []) fn(ev); };
  let tick = null;
  const make = (open) => bg.create({
    ctx: { proc, now: () => clock, storageDir: tmp('codex-gather-storage'), claudeHome, focused: () => true,
      codexSettings: () => ({ detachedEndNotices: true }),
      timers: { setInterval: (fn) => { tick = fn; return { unref() {} }; }, clearInterval: () => { tick = null; } } },
    log: () => {}, open, ownServers: () => [], codexHomeOf: () => '', fireSessions: () => {}, features: [] });
  /* The engine's timer, run once every LEFT_EVERY_MS of the check's clock until `ms` more have passed. */
  const run = async (ms) => {
    for (let left = ms; left > 0; left -= bg.LEFT_EVERY_MS) {
      clock += Math.min(bg.LEFT_EVERY_MS, left);
      if (tick) await tick();
      await flush();
      await flush();
    }
  };
  const scanNow = async (part) => { await part.engine.scanLeftRunning(); await flush(); await flush(); };
  const toldTo = (id) => (notices.get(id) || []).map((n) => ({ after: n.at, lines: n.text.split('\n') }));
  const heads = {
    one: `${NOTICE_HEAD} a command this conversation left running detached is no longer running. Its exit code cannot be known; look at its output if you need the result.`,
    two: `${NOTICE_HEAD} 2 commands this conversation left running detached are no longer running. Their exit codes cannot be known; look at their output if you need the results.`,
  };

  /* ── two commands that stop three seconds apart: one notice, one turn ── */
  const T = '01a2dddd-0000-7000-8000-000000000001';
  const t = conv(T, 'Two sleeps');
  const part = make(new Map([[T, t]]));
  part.conversation(t);
  try {
    const t0 = clock;
    put(FP(310), { argv: ['sh', '-c', 'sleep 40; echo a > a.done'], env: { CODEX_THREAD_ID: T }, start: 3100 });
    put(FP(311), { argv: ['sh', '-c', 'sleep 43; echo b > b.done'], env: { CODEX_THREAD_ID: T }, start: 3110 });
    await scanNow(part);
    drop(FP(310));
    await scanNow(part);
    clock += 3000;
    drop(FP(311));
    await scanNow(part);
    eq(toldTo(T), [], 'an end is not told the moment it is found: another may follow it');
    await run(120e3);
    const told = toldTo(T);
    eq(told.map((n) => n.lines), [[heads.two,
      `- sh -c sleep 40; echo a > a.done (pid ${FP(310)}, started 2026-12-11 14:40 UTC, ran for about 59m 29s)`,
      `- sh -c sleep 43; echo b > b.done (pid ${FP(311)}, started 2026-12-11 14:40 UTC, ran for about 59m 32s)`]],
    'two detached commands that stop three seconds apart are told in one notice, which starts one turn');
    eq(told.length === 1 && told[0].after - t0 >= 3000 + bg.BATCH_QUIET_MS && told[0].after - t0 <= 3000 + bg.BATCH_QUIET_MS + bg.LEFT_EVERY_MS, true,
      'the notice goes once the latest end has been quiet for BATCH_QUIET_MS, at the timer after that');
  } finally {
    part.dispose();
  }

  /* ── two commands that stop further apart than the window: a notice each ── */
  const U = '01a2dddd-0000-7000-8000-000000000002';
  const u = conv(U, 'Far apart');
  const apart = make(new Map([[U, u]]));
  apart.conversation(u);
  try {
    put(FP(320), { argv: ['/bin/bash', '-c', 'make docs'], env: { CODEX_THREAD_ID: U }, start: 3200 });
    put(FP(321), { argv: ['/bin/bash', '-c', 'make test'], env: { CODEX_THREAD_ID: U }, start: 3210 });
    await scanNow(apart);
    drop(FP(320));
    await scanNow(apart);
    await run(70e3);
    eq(toldTo(U).map((n) => n.lines.length), [2], 'the first end is told on its own once nothing else has stopped for BATCH_QUIET_MS');
    drop(FP(321));
    await scanNow(apart);
    await run(120e3);
    eq(toldTo(U).map((n) => n.lines), [[heads.one, `- /bin/bash -c make docs (pid ${FP(320)}, started 2026-12-11 14:40 UTC, ran for about 1h 1m)`],
      [heads.one, `- /bin/bash -c make test (pid ${FP(321)}, started 2026-12-11 14:40 UTC, ran for about 1h 2m)`]],
    'one that stops 70 seconds after the other is told in a notice of its own');
  } finally {
    apart.dispose();
  }

  /* ── ends that keep coming: the notice goes BATCH_MAX_MS after the oldest ── */
  const V = '01a2dddd-0000-7000-8000-000000000003';
  const v = conv(V, 'A stream of ends');
  const stream = make(new Map([[V, v]]));
  stream.conversation(v);
  try {
    const pids = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => FP(330 + n));
    pids.forEach((p, n) => put(p, { argv: ['sh', '-c', `job ${n}`], env: { CODEX_THREAD_ID: V }, start: 3300 + n }));
    await scanNow(stream);
    const t0 = clock;
    for (const p of pids) { drop(p); await scanNow(stream); await run(bg.LEFT_EVERY_MS); }
    const told = toldTo(V);
    eq([told.length, told.length ? told[0].after - t0 : -1, told.length ? told[0].lines.length - 1 : -1], [1, bg.BATCH_MAX_MS, 6],
      'while a command stops every ten seconds, the notice does not wait for a quiet spell past BATCH_MAX_MS after the oldest end, and lists the ends so far');
  } finally {
    stream.dispose();
  }

  /* ── a turn that runs holds the notice until it ends ── */
  const W = '01a2dddd-0000-7000-8000-000000000004';
  const w = conv(W, 'Busy');
  const busy = make(new Map([[W, w]]));
  busy.conversation(w);
  try {
    put(FP(340), { argv: ['sh', '-c', 'sleep 5'], env: { CODEX_THREAD_ID: W }, start: 3400 });
    await scanNow(busy);
    w.status = 'working';
    w.turnRunning = true;
    drop(FP(340));
    await scanNow(busy);
    await run(90e3);
    eq(toldTo(W), [], 'no notice is sent while a turn runs, however long the end has waited');
    w.status = 'idle';
    w.turnRunning = false;
    emit(W, { type: 'turnEnd' });
    await flush();
    await flush();
    await flush();
    eq(toldTo(W).map((n) => n.lines[0]), [heads.one], 'and it is sent as that turn ends');
  } finally {
    busy.dispose();
  }
};

module.exports = withScansHere(checks, ['codexThreads']);
