// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation left running, as it is found and handled (src/engines/codex/background.js, with
 * claude-left.js, detached-owner.js and left-ends.js): the `claude -p` workers and `claude --bg` sessions it started,
 * one row hover line for each kind, the end of a claude --bg session told to it, a detached leader counted only when
 * one of its commands named the program, a stop that sends SIGTERM to a group leader's group or to the process alone
 * and nothing after, no notice on opening a conversation for a command that ended while it was not open, and readings
 * taken every ten seconds from the machine's shared one while it is young enough, up to 57 seconds while no window is
 * focused and nothing is written. Against a folder standing in for /proc and stand-in conversations.
 */
const fs = require('fs');
const path = require('path');
const { fakePid } = require('../lib/fake-pids');
const { withScansHere } = require('../lib/scan-here');

const checks = async ({ eq, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const bg = require(path.join(dir, 'background.js'));
  const { NOTICE_HEAD } = require(path.join(dir, 'conversation.js'));
  const FP = fakePid;
  const BOOT = 1797000000;
  const flush = () => new Promise((r) => setImmediate(r));
  const iso = (ms) => new Date(ms).toISOString();

  const proc = tmp('codex-bgturn-proc');
  fs.writeFileSync(path.join(proc, 'stat'), `cpu 0 0 0\nbtime ${BOOT}\n`);
  const put = (pid, { comm, ppid = 1, sid = 0, state = 'S', start = 100, argv, env = {}, exe = '' }) => {
    const d = path.join(proc, String(pid));
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'stat'), `${pid} (${comm}) ${state} ${ppid} ${sid || pid} ${sid || pid} 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${start} 0 0\n`);
    fs.writeFileSync(path.join(d, 'cmdline'), `${argv.join('\0')}\0`);
    fs.writeFileSync(path.join(d, 'environ'), Object.entries({ PATH: '/usr/bin', ...env }).map(([k, v]) => `${k}=${v}`).join('\0') + '\0');
    if (exe) fs.symlinkSync(exe, path.join(d, 'exe'));
  };
  const drop = (pid) => fs.rmSync(path.join(proc, String(pid)), { recursive: true, force: true });
  const startAt = (ticks) => BOOT * 1000 + ticks * 10;

  const claudeHome = tmp('codex-bgturn-claude');
  fs.mkdirSync(path.join(claudeHome, 'sessions'), { recursive: true });
  fs.mkdirSync(path.join(claudeHome, 'jobs'), { recursive: true });
  const record = (pid, d) => fs.writeFileSync(path.join(claudeHome, 'sessions', `${pid}.json`), JSON.stringify({ pid, ...d }));
  const job = (id, d) => { fs.mkdirSync(path.join(claudeHome, 'jobs', id), { recursive: true }); fs.writeFileSync(path.join(claudeHome, 'jobs', id, 'state.json'), JSON.stringify(d)); };
  const bin = tmp('codex-bgturn-bin');
  const claudeExe = path.join(bin, 'claude');
  fs.writeFileSync(claudeExe, '#!/bin/sh\n');

  const T = '01a2bbbb-0000-7000-8000-000000000001';
  const U = '01a2bbbb-0000-7000-8000-000000000002';
  const V = '01a2bbbb-0000-7000-8000-000000000003';
  const rollDir = tmp('codex-bgturn-rollouts');
  const rollout = path.join(rollDir, `rollout-${T}.jsonl`);
  const line = (at, payload) => `${JSON.stringify({ timestamp: iso(at), type: 'response_item', payload })}\n`;
  let clock = BOOT * 1000 + 3600e3;
  /* The launch of a claude --bg session, with the CLI's own words, the command that runs a server it names, and a
     command that stopped another session. */
  fs.writeFileSync(rollout, [
    line(startAt(1310) - 600e3, { type: 'function_call', name: 'exec_command', call_id: 'c0', arguments: JSON.stringify({ cmd: 'setsid srvd --port 7 &' }) }),
    line(clock - 60e3, { type: 'function_call', name: 'exec_command', call_id: 'c1', arguments: JSON.stringify({ cmd: "claude --bg 'fix the tests'" }) }),
    line(clock - 59e3, { type: 'function_call_output', call_id: 'c1', output: 'backgrounded · 0a1b2c3d\n  claude attach 0a1b2c3d   open in this terminal\n' }),
    line(clock - 58e3, { type: 'function_call', name: 'exec_command', call_id: 'c2', arguments: JSON.stringify({ cmd: "claude --bg 'lint'" }) }),
    line(clock - 57e3, { type: 'function_call_output', call_id: 'c2', output: 'backgrounded · 0b2c3d4e\n' }),
    line(clock - 56e3, { type: 'function_call', name: 'exec_command', call_id: 'c3', arguments: JSON.stringify({ cmd: "claude --bg 'docs'" }) }),
    line(clock - 55e3, { type: 'function_call_output', call_id: 'c3', output: 'backgrounded · 0c3d4e5f\n' }),
  ].join(''));

  const storage = tmp('codex-bgturn-storage');
  const notices = new Map();
  const conv = (id, title) => {
    const fns = new Set();
    return { id, title, status: 'idle', turnRunning: false, on: (fn) => { fns.add(fn); return () => fns.delete(fn); }, backgroundWork: () => [],
      rolloutPath: () => (id === T ? rollout : ''), hasThread: () => true,
      sendNotice: async (text) => { if (!notices.has(id)) notices.set(id, []); notices.get(id).push(text); return { type: 'turnEnd' }; } };
  };
  const killed = [];
  const ran = [];
  let ticks = [];
  const make = (open, ctx = {}) => bg.create({
    ctx: { proc, now: () => clock, storageDir: storage, claudeHome, codexSettings: () => ({ detachedEndNotices: true }),
      timers: { setInterval: (fn) => { ticks.push(fn); return { unref() {} }; }, clearInterval: () => {} },
      kill: (pid, sig) => { killed.push(`${pid}:${sig}`); }, run: async (file, args) => { ran.push([file, ...args]); return { code: 0, stdout: `stopped ${args[1]}\n`, stderr: '' }; }, ...ctx },
    log: () => {}, open, ownServers: () => [], codexHomeOf: () => '', fireSessions: () => {}, features: [] });

  const t = conv(T, 'Parser fix');
  const open = new Map([[T, t]]);
  const part = make(open);
  const tConv = part.conversation(t);
  try {
    /* ── claude -p and claude --bg, listed and in the row's hover ── */
    put(FP(110), { comm: 'claude', argv: ['claude', '-p', 'review the diff'], env: { CODEX_THREAD_ID: T }, start: 1100 });
    record(FP(110), { procStart: '1100', entrypoint: 'sdk-cli', kind: 'interactive', status: 'busy', name: 'reviewer', sessionId: '01a2cccc-0000-7000-8000-000000000001' });
    put(FP(111), { comm: 'claude', argv: ['claude', '-p', 'idle one'], env: { CODEX_THREAD_ID: T }, start: 1110 });
    record(FP(111), { procStart: '1110', entrypoint: 'sdk-cli', kind: 'interactive', status: 'idle' });
    put(FP(120), { comm: 'claude', argv: ['claude', 'daemon-session'], start: 1200, exe: claudeExe });
    record(FP(120), { procStart: '1200', kind: 'bg', status: 'busy', jobId: '0a1b2c3d', name: 'fix the tests' });
    put(FP(121), { comm: 'claude', argv: ['claude', 'daemon-session'], start: 1210 });
    record(FP(121), { procStart: '1210', kind: 'bg', status: 'busy', jobId: '0b2c3d4e', name: 'lint' });
    put(FP(122), { comm: 'claude', argv: ['claude', 'daemon-session'], start: 1220 });
    record(FP(122), { procStart: '1220', kind: 'bg', status: 'busy', jobId: '0c3d4e5f', name: 'docs' });
    job('0a1b2c3d', { state: 'working', name: 'fix the tests', createdAt: iso(clock - 60e3), updatedAt: iso(clock) });
    job('0b2c3d4e', { state: 'working', name: 'lint', createdAt: iso(clock - 58e3), updatedAt: iso(clock) });
    job('0c3d4e5f', { state: 'working', name: 'docs', createdAt: iso(clock - 56e3), updatedAt: iso(clock) });
    /* A detached leader the conversation named, and one it did not: a tool's own helper. */
    put(FP(130), { comm: 'tool', argv: ['/opt/tool/bin/tool', 'serve'], env: { CODEX_THREAD_ID: T }, start: 1300 });
    put(FP(131), { comm: 'srvd', argv: ['/opt/srv/bin/srvd', '--port', '7'], env: { CODEX_THREAD_ID: T }, start: 1310 });
    /* Two detached shells: one leads its own process group, one runs in another's. */
    put(FP(140), { comm: 'bash', argv: ['/bin/bash', '-c', 'serve.sh'], env: { CODEX_THREAD_ID: T }, start: 1400 });
    put(FP(141), { comm: 'bash', sid: FP(5), argv: ['/bin/bash', 'watch.sh'], env: { CODEX_THREAD_ID: T }, start: 1410 });
    await part.engine.scanLeftRunning();
    await flush();
    const found = await tConv.detached();
    eq([(found.workers || []).map((w) => [w.pid, w.name, w.state]), (found.sessions || []).map((s) => [s.pid, s.job, s.name])],
      [[[FP(110), 'reviewer', 'busy']], [[FP(120), '0a1b2c3d', 'fix the tests'], [FP(121), '0b2c3d4e', 'lint'], [FP(122), '0c3d4e5f', 'docs']]],
      'detached() lists the claude -p worker that is not idle and the busy claude --bg sessions the conversation launched, as its rollout shows');
    eq(part.sessionInfo({ id: T }, { id: T }).hover,
      ['A command it detached is still running', 'A claude -p worker it started is still running', 'A claude --bg session it started is still busy'],
      'the row\'s hover has one line for each kind, in the kinds\' order and words, with no command after it');

    /* ── a detached program counts only when the conversation named it ── */
    eq(found.detached.map((d) => d.pid), [FP(131), FP(140), FP(141)],
      'a session leader that is not a shell is listed only when one of the conversation\'s commands in the half hour before it started named it');

    /* ── stopping: the group of a leader, else the process, with SIGTERM alone ── */
    const leader = await tConv.stopDetached({ pid: FP(140), startedAt: startAt(1400) });
    const alone = await tConv.stopDetached({ pid: FP(141), startedAt: startAt(1410) });
    await flush();
    eq([leader.ok, alone.ok, killed.slice()], [true, true, [`-${FP(140)}:SIGTERM`, `${FP(141)}:SIGTERM`]],
      'a detached command that leads its process group gets one SIGTERM for the group, another one SIGTERM of its own, and no SIGKILL follows');
    drop(FP(140)); drop(FP(141));

    /* ── stopping a claude --bg session with its own program ── */
    const stop = await tConv.stopDetached({ pid: FP(120), job: '0a1b2c3d' });
    eq([stop.ok, ran], [true, [[claudeExe, 'stop', '0a1b2c3d']]], 'a claude --bg session is stopped with `claude stop <job>`, run with the session\'s own program, and counts as stopped on its answer');

    /* ── the end of a claude --bg session, told to the conversation ── */
    job('0a1b2c3d', { state: 'done', name: 'fix the tests', createdAt: iso(clock - 60e3), updatedAt: iso(clock), lastTerminalAt: iso(clock), output: { result: 'All 40 tests pass.' } });
    fs.writeFileSync(path.join(claudeHome, 'sessions', `${FP(120)}.json`), JSON.stringify({ pid: FP(120), procStart: '1200', kind: 'bg', status: 'idle', jobId: '0a1b2c3d' }));
    /* The conversation stopped the second one itself: no notice. */
    fs.appendFileSync(rollout, line(clock, { type: 'function_call', name: 'exec_command', call_id: 'c4', arguments: JSON.stringify({ cmd: 'claude stop 0b2c3d4e' }) }));
    job('0b2c3d4e', { state: 'stopped', name: 'lint', createdAt: iso(clock - 58e3), updatedAt: iso(clock), lastTerminalAt: iso(clock) });
    clock += 1000;
    await part.engine.scanLeftRunning();
    await flush();
    clock += bg.BATCH_QUIET_MS;
    await part.engine.scanLeftRunning();
    await flush();
    const told = (notices.get(T) || []).filter((n) => n.includes('claude --bg'));
    eq(told.map((n) => n.split('\n')), [[`${NOTICE_HEAD} news of a \`claude --bg\` session this conversation started.`,
      '- "fix the tests" (0a1b2c3d) finished at 2026-12-11 15:40 UTC. Its result: All 40 tests pass.',
      '`claude logs <id>` shows a session\'s output, and `claude attach <id>` answers one that is waiting.']],
    'a claude --bg session it launched that finishes is told in a notice of its own; one the conversation stopped itself is not');
    /* A record that says it runs with no process behind it for two minutes: it died. */
    drop(FP(122));
    fs.rmSync(path.join(claudeHome, 'sessions', `${FP(122)}.json`), { force: true });
    clock += 3 * 60e3;
    await part.engine.scanLeftRunning();
    await flush();
    clock += bg.BATCH_QUIET_MS;
    await part.engine.scanLeftRunning();
    await flush();
    eq(((notices.get(T) || []).filter((n) => n.includes('claude --bg')).pop() || '').split('\n')[1], '- "docs" (0c3d4e5f) stopped running before it finished: its process is gone',
      'one whose record still says it works with no process for two minutes is told as gone, a minute after the last notice');

    /* ── an end that came while the conversation was not open: not told when it is opened ── */
    put(FP(150), { comm: 'bash', argv: ['/bin/bash', '-c', 'nightly.sh'], env: { CODEX_THREAD_ID: U }, start: 1500 });
    await part.engine.scanLeftRunning();
    drop(FP(150));
    clock += 1000;
    await part.engine.scanLeftRunning();
    eq(fs.readdirSync(path.join(storage, 'left-running')).length, 1, 'the ends are kept in the machine\'s shared folder');
    clock += 5000;
    const u = conv(U, 'Nightly');
    open.set(U, u);
    part.conversation(u);
    await flush();
    await flush();
    clock += bg.BATCH_QUIET_MS;
    await part.engine.scanLeftRunning();
    await flush();
    clock += bg.BATCH_MS;
    await part.engine.scanLeftRunning();
    await flush();
    eq(notices.get(U) || [], [], 'a detached command that ends while its conversation is not open here gets no notice when the conversation is opened later, since that starts no turn');

    /* ── the foreign program's end is no notice ── */
    const before = (notices.get(T) || []).length;
    drop(FP(130));
    clock += 2 * 60e3;
    await part.engine.scanLeftRunning();
    await flush();
    eq((notices.get(T) || []).length, before, 'the end of a program the conversation did not name is not told');
  } finally {
    part.dispose();
  }

  /* ── the timer's reading: the shared one while it is young enough ── */
  ticks = [];
  const v = conv(V, 'Watcher');
  const second = make(new Map([[V, v]]), { focused: () => true });
  const reading = () => JSON.parse(fs.readFileSync(path.join(storage, 'left-running', fs.readdirSync(path.join(storage, 'left-running'))[0], 'reading.json'), 'utf8'));
  try {
    const vConv = second.conversation(v);
    put(FP(160), { comm: 'bash', argv: ['/bin/bash', 'loop.sh'], env: { CODEX_THREAD_ID: V }, start: 1600 });
    await second.engine.scanLeftRunning();
    const at = reading().at;
    eq([bg.LEFT_EVERY_MS, bg.SHARE_MS, bg.IDLE_SHARE_MS, bg.QUIET_MS], [10000, 9000, 57000, 60000],
      'the readings come every 10 seconds, the shared one stands for 9, and for 57 while no window is focused and nothing is written for a minute');
    put(FP(161), { comm: 'bash', argv: ['/bin/bash', 'late.sh'], env: { CODEX_THREAD_ID: V }, start: 1610 });
    clock += 5000;
    eq(ticks.length, 1, 'the engine reads on a timer of its own');
    if (ticks[0]) await ticks[0]();
    eq([reading().at, (await vConv.detached()).detached.map((d) => d.pid)], [at, [FP(160)]],
      'a timer five seconds after the last reading takes the shared one: it does not read /proc again');
    clock += 4500;
    if (ticks[0]) await ticks[0]();
    eq([reading().at > at, (await vConv.detached()).detached.map((d) => d.pid)], [true, [FP(160), FP(161)]],
      'one 9.5 seconds after it reads /proc');
  } finally {
    second.dispose();
  }

  /* ── no window focused and nothing written: a minute between readings ── */
  ticks = [];
  const w = conv(V, 'Watcher');
  const idle = make(new Map([[V, w]]), { focused: () => false });
  try {
    idle.conversation(w);
    clock += 120e3;
    await idle.engine.scanLeftRunning();
    const at = reading().at;
    const ats = [];
    for (let i = 0; i < 6; i++) { clock += 10000; if (ticks[0]) await ticks[0](); ats.push(reading().at - at); }
    eq(ats, [0, 0, 0, 0, 0, 60000], 'while no window is focused and no conversation writes, the timer takes a reading up to 57 seconds old, so /proc is read about once a minute');
  } finally {
    idle.dispose();
  }

  /* ── Show Status: the commands a turn runs now ── */
  const stub = { id: T, title: 'Parser fix', on: () => () => {}, backgroundWork: () => [], turnCommands: () => [{ id: 'c9', command: 'npm test', startedMs: Date.UTC(2026, 11, 13, 9, 30, 5) }] };
  const alone = bg.create({ ctx: { proc: path.join(proc, 'none'), timers: { setInterval: () => ({ unref() {} }), clearInterval: () => {} } }, log: () => {}, open: new Map([[T, stub]]),
    ownServers: () => [], codexHomeOf: () => '' });
  try {
    eq(alone.status()[0], 'Commands Codex runs in a turn now: npm test (since 09:30:05 UTC, in Parser fix)',
      'Show Status lists the commands a turn runs now, with when each started and its conversation');
  } finally {
    alone.dispose();
  }
};

module.exports = withScansHere(checks, ['codexThreads', 'codexOwned']);
