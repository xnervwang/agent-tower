// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation, when opened again, is told about the `claude --bg` sessions it launched
 * (src/engines/codex/background.js observeSessions() and tell(), claude-left.js changedAt()), against a folder standing
 * in for /proc, a Claude Code folder made for the check, and stand-in conversations:
 *   - opening an old conversation tells it nothing of its sessions: one that finished days ago, one whose record still
 *     says it works with its process long gone, one that waits for an answer with its process alive, one that finished
 *     half a minute before it was opened;
 *   - a session it launches while open is reported once when it finishes, and not again when the conversation is
 *     reopened;
 *   - one it launches while open that has already failed when first found is reported.
 * Ids, pids and times are made up.
 */
const fs = require('fs');
const path = require('path');
const { fakePid } = require('../lib/fake-pids');
const { withScansHere } = require('../lib/scan-here');

const checks = async ({ eq, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const bg = require(path.join(dir, 'background.js'));
  const FP = fakePid;
  const BOOT = 1797000000;
  const DAY = 24 * 3600e3;
  const flush = () => new Promise((r) => setImmediate(r));
  const iso = (ms) => new Date(ms).toISOString();

  const proc = tmp('codex-oldbg-proc');
  fs.writeFileSync(path.join(proc, 'stat'), `cpu 0 0 0\nbtime ${BOOT}\n`);
  const put = (pid, { comm, start = 100, argv }) => {
    const d = path.join(proc, String(pid));
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'stat'), `${pid} (${comm}) S 1 ${pid} ${pid} 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${start} 0 0\n`);
    fs.writeFileSync(path.join(d, 'cmdline'), `${argv.join('\0')}\0`);
    fs.writeFileSync(path.join(d, 'environ'), 'PATH=/usr/bin\0');
  };
  const claudeHome = tmp('codex-oldbg-claude');
  fs.mkdirSync(path.join(claudeHome, 'sessions'), { recursive: true });
  const record = (pid, d) => fs.writeFileSync(path.join(claudeHome, 'sessions', `${pid}.json`), JSON.stringify({ pid, ...d }));
  const job = (id, d) => { fs.mkdirSync(path.join(claudeHome, 'jobs', id), { recursive: true }); fs.writeFileSync(path.join(claudeHome, 'jobs', id, 'state.json'), JSON.stringify({ name: `job ${id}`, ...d })); };

  let clock = BOOT * 1000 + 30 * DAY;
  const line = (at, payload) => `${JSON.stringify({ timestamp: iso(at), type: 'response_item', payload })}\n`;
  const launch = (at, n, id) => line(at, { type: 'function_call', name: 'exec_command', call_id: `c${n}`, arguments: JSON.stringify({ cmd: `claude --bg 'task ${n}'` }) })
    + line(at + 1000, { type: 'function_call_output', call_id: `c${n}`, output: `backgrounded · ${id}\n  claude attach ${id}   open in this terminal\n` });
  const rollDir = tmp('codex-oldbg-rollouts');
  const O = '01a3dddd-0000-7000-8000-000000000001';
  const P = '01a3dddd-0000-7000-8000-000000000002';
  const rollouts = { [O]: path.join(rollDir, `rollout-${O}.jsonl`), [P]: path.join(rollDir, `rollout-${P}.jsonl`) };
  fs.writeFileSync(rollouts[P], '');

  const storage = tmp('codex-oldbg-storage');
  const notices = new Map();
  const conv = (id) => {
    const fns = new Set();
    return { id, status: 'idle', turnRunning: false, on: (fn) => { fns.add(fn); return () => fns.delete(fn); }, backgroundWork: () => [],
      rolloutPath: () => rollouts[id] || '', hasThread: () => true,
      sendNotice: async (text) => { if (!notices.has(id)) notices.set(id, []); notices.get(id).push(text); return { type: 'turnEnd' }; } };
  };
  const open = new Map();
  const part = bg.create({
    ctx: { proc, now: () => clock, storageDir: storage, claudeHome, codexSettings: () => ({ detachedEndNotices: true }),
      timers: { setInterval: () => ({ unref() {} }), clearInterval: () => {} } },
    log: () => {}, open, ownServers: () => [], codexHomeOf: () => '', fireSessions: () => {}, features: [] });
  const scan = async (ms = 0) => { clock += ms; await part.engine.scanLeftRunning(); await flush(); await flush(); };
  const opened = (id) => { const c = conv(id); open.set(id, c); part.conversation(c); return c; };
  const shut = (id) => open.delete(id);
  const bgNotices = (id) => (notices.get(id) || []).filter((n) => n.includes('claude --bg'));

  try {
    /* A window that has been scanning for a while: another conversation is open, with nothing launched. */
    opened(P);
    await scan();
    await scan(10e3);

    /* ── an old conversation, opened ── */
    const ids = ['0d1e0001', '0d1e0002', '0d1e0003', '0d1e0004'];
    fs.writeFileSync(rollouts[O], ids.map((id, i) => launch(clock - 4 * DAY + i * 5000, i + 1, id)).join(''));
    job(ids[0], { state: 'done', output: { result: 'All links work.' }, createdAt: iso(clock - 3 * DAY - 60e3), updatedAt: iso(clock - 3 * DAY), lastTerminalAt: iso(clock - 3 * DAY) });
    job(ids[1], { state: 'working', detail: 'Reading', createdAt: iso(clock - 2 * DAY - 60e3), updatedAt: iso(clock - 2 * DAY) });
    job(ids[2], { state: 'blocked', needs: 'login required — run /login', createdAt: iso(clock - 600e3), updatedAt: iso(clock - 590e3) });
    put(FP(210), { comm: 'claude', argv: ['claude', 'daemon-session'], start: 2100 });
    record(FP(210), { procStart: '2100', kind: 'bg', status: 'busy', jobId: ids[2] });
    job(ids[3], { state: 'done', output: { result: 'Done.' }, createdAt: iso(clock - 300e3), updatedAt: iso(clock - 30e3), lastTerminalAt: iso(clock - 30e3) });
    await scan(5000);
    opened(O);
    for (let i = 0; i < 4; i++) await scan(bg.BATCH_QUIET_MS + 1000);
    await scan(bg.BATCH_MS);
    eq(bgNotices(O), [], 'opening an old conversation reports none of the four claude --bg sessions it launched earlier');
    shut(O);
    opened(O);
    await scan(bg.BATCH_QUIET_MS + 1000);
    await scan(bg.BATCH_MS);
    eq(bgNotices(O), [], 'nor when it is opened again');

    /* ── a session launched while the conversation is open ── */
    fs.appendFileSync(rollouts[P], launch(clock, 7, '0d1e0007'));
    put(FP(220), { comm: 'claude', argv: ['claude', 'daemon-session'], start: 2200 });
    record(FP(220), { procStart: '2200', kind: 'bg', status: 'busy', jobId: '0d1e0007' });
    job('0d1e0007', { state: 'working', detail: 'Reading', createdAt: iso(clock), updatedAt: iso(clock) });
    await scan(10e3);
    job('0d1e0007', { state: 'done', output: { result: 'All 40 links work.' }, createdAt: iso(clock - 10e3), updatedAt: iso(clock), lastTerminalAt: iso(clock) });
    await scan(10e3);
    await scan(bg.BATCH_QUIET_MS + 1000);
    eq(bgNotices(P).filter((n) => n.includes('(0d1e0007) finished')).length, 1, 'a session the conversation launched while open is reported once when it finishes');
    shut(P);
    opened(P);
    await scan(bg.BATCH_QUIET_MS + 1000);
    await scan(bg.BATCH_MS);
    eq(bgNotices(P).filter((n) => n.includes('0d1e0007')).length, 1, 'and not again when the conversation is reopened');

    /* ── one that has failed already when first found ── */
    await scan(bg.BATCH_MS);
    fs.appendFileSync(rollouts[P], launch(clock, 8, '0d1e0008'));
    job('0d1e0008', { state: 'failed', detail: 'No docs folder.', createdAt: iso(clock), updatedAt: iso(clock + 500), lastTerminalAt: iso(clock + 500) });
    await scan(2000);
    await scan(bg.BATCH_QUIET_MS + 1000);
    await scan(bg.BATCH_MS);
    eq(bgNotices(P).filter((n) => n.includes('(0d1e0008) failed')).length, 1, 'a session that had already failed when first found is reported to the conversation that launched it');
  } finally {
    part.dispose();
  }
};

module.exports = withScansHere(checks, ['codexThreads']);
