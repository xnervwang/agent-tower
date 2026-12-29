// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Codex engine's log says of the detached commands a conversation leaves behind (src/engines/codex/background.js
 * observe()), so that an end that was never told can be traced to the step that dropped it:
 *
 *   - a session leader the conversation's model started with `setsid` from the `exec` tool is logged once when a reading
 *     first lists it for the conversation;
 *   - a leader no command of the conversation names is logged once as not its conversation's work, however many readings
 *     list it;
 *   - when a reading no longer finds a listed command, the log says its end was written down to be told, or why not.
 *
 * Against a folder standing in for /proc and a stand-in conversation, with rollout lines of the shapes Codex writes.
 */
const fs = require('fs');
const path = require('path');
const { fakePid } = require('../lib/fake-pids');
const { withScansHere } = require('../lib/scan-here');

const checks = async ({ eq, tmp, root }) => {
  const bg = require(path.join(root, 'src', 'engines', 'codex', 'background.js'));
  const FP = fakePid;
  const BOOT = 1797000000;
  const iso = (ms) => new Date(ms).toISOString();

  const proc = tmp('codex-cxsetsid-proc');
  fs.writeFileSync(path.join(proc, 'stat'), `cpu 0 0 0\nbtime ${BOOT}\n`);
  const put = (pid, { comm, ppid = 1, start, argv, env = {} }) => {
    const d = path.join(proc, String(pid));
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'stat'), `${pid} (${comm}) S ${ppid} ${pid} ${pid} 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${start} 0 0\n`);
    fs.writeFileSync(path.join(d, 'cmdline'), `${argv.join('\0')}\0`);
    fs.writeFileSync(path.join(d, 'environ'), Object.entries({ PATH: '/usr/bin', ...env }).map(([k, v]) => `${k}=${v}`).join('\0') + '\0');
  };
  const drop = (pid) => fs.rmSync(path.join(proc, String(pid)), { recursive: true, force: true });
  /* A start time in clock ticks, n seconds into the second hour after boot, and the ms it stands for. */
  const ticks = (n) => 360000 + n * 100;
  const msOf = (n) => BOOT * 1000 + ticks(n) * 10;

  const T = '01a2eeee-0000-7000-8000-000000000001';
  const cmd = 'setsid sleep 50 > /dev/null 2>&1 < /dev/null &';
  const rollout = path.join(tmp('codex-cxsetsid-rollouts'), `rollout-${T}.jsonl`);
  /* The script the `exec` tool ran, asking for the sandbox to be left, and the event Codex records when the command ends. */
  fs.writeFileSync(rollout, [
    JSON.stringify({ timestamp: iso(msOf(10) - 120), type: 'response_item', payload: { type: 'custom_tool_call', id: 'ctc_1', status: 'completed', call_id: 'c1',
      name: 'exec', namespace: 'functions', input: `text(await tools.exec_command({cmd:${JSON.stringify(cmd)},"sandbox_permissions":"require_escalated","yield_time_ms":1000}));\n` } }),
    JSON.stringify({ timestamp: iso(msOf(10) + 530), type: 'event_msg', payload: { type: 'item_completed', thread_id: T, item: { type: 'CommandExecution', id: 'exec-1',
      process_id: '1079', command: ['/bin/bash', '-lc', cmd], status: 'completed', aggregated_output: '', exit_code: 0 }, started_at_ms: msOf(10), completed_at_ms: msOf(10) + 530 } }),
  ].join('\n') + '\n');

  put(FP(500), { comm: 'sleep', argv: ['sleep', '50'], start: ticks(10), env: { CODEX_THREAD_ID: T } });
  /* A helper some tool started, which carries the conversation's id though no command of it names it. */
  put(FP(501), { comm: 'uploadd', argv: ['uploadd', '--batch'], start: ticks(12), env: { CODEX_THREAD_ID: T } });

  let clock = msOf(20);
  const logs = [];
  const t = { id: T, title: 'Detached sleep', status: 'idle', turnRunning: false, on: () => () => {}, backgroundWork: () => [],
    rolloutPath: () => rollout, hasThread: () => true, sendNotice: async () => ({ type: 'turnEnd' }) };
  const part = bg.create({
    ctx: { proc, now: () => clock, storageDir: tmp('codex-cxsetsid-storage'), claudeHome: tmp('codex-cxsetsid-claude'), codexSettings: () => ({ detachedEndNotices: true }),
      timers: { setInterval: () => ({ unref() {} }), clearInterval: () => {} }, kill: () => {}, run: async () => ({ code: 0, stdout: '', stderr: '' }) },
    log: (l) => logs.push(l), open: new Map([[T, t]]), ownServers: () => [], codexHomeOf: () => '', fireSessions: () => {}, features: [] });
  part.conversation(t);
  const about = (word) => logs.filter((l) => l.includes(word));
  try {
    await part.engine.scanLeftRunning();
    eq(about('`sleep 50`').map((l) => l.includes(`${T}: \`sleep 50\` (pid ${FP(500)}) listed as a command it left running detached`)), [true],
      'a leader the conversation started with setsid from the exec tool is logged once as listed for it');
    clock += 15000;
    await part.engine.scanLeftRunning();
    eq(about('uploadd').map((l) => l.includes('is not its conversation\'s work')), [true],
      'a leader no command names is logged once as not its conversation\'s work, over two readings');
    eq(about('`sleep 50`').length, 1, 'a leader still listed is not logged again');

    drop(FP(500));
    clock += 15000;
    await part.engine.scanLeftRunning();
    eq(about('`sleep 50`').slice(1).map((l) => l.endsWith(`(pid ${FP(500)}) ended, written down to be told`)), [true],
      'the end of a listed leader is logged as written down to be told');
  } finally {
    part.dispose();
  }
};

module.exports = withScansHere(checks, ['codexThreads']);
