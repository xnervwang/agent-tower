// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation left running when its model runs commands through the `exec` tool, a script that calls
 * exec_command, so that its rollout records each command as a custom_tool_call, and as a CommandExecution item once the
 * command ends, rather than as a function_call (src/engines/codex/background.js, detached-owner.js, claude-left.js):
 *
 *   - `setsid sh -c "sleep 150"` leaves `sleep` leading a session of its own, since the shell runs its only command in
 *     its own place: it is listed for the conversation, in Show Status and in the row's hover, and its end is told;
 *   - a session leader named only by a CommandExecution counts by the time that command started, not when it ended;
 *   - a tool's own helper that no command names, and one with a `__` word after its name, still do not count;
 *   - `claude --bg` sessions a script launched are found from the script's output, from its later wait output when the
 *     script ran on past its yield time, from a later script's write_stdin output when the command ran on, and from a
 *     CommandExecution's own output; a script that only printed an older launch back launched nothing;
 *   - a session a script stopped counts as stopped by the conversation.
 *
 * Against a folder standing in for /proc and stand-in conversations, with rollout lines of the shapes Codex writes.
 */
const fs = require('fs');
const path = require('path');
const { fakePid } = require('../lib/fake-pids');
const { withScansHere } = require('../lib/scan-here');

const checks = async ({ eq, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const bg = require(path.join(dir, 'background.js'));
  const claude = require(path.join(dir, 'claude-left.js'));
  const { NOTICE_HEAD } = require(path.join(dir, 'conversation.js'));
  const FP = fakePid;
  const BOOT = 1797000000;
  const flush = () => new Promise((r) => setImmediate(r));
  const iso = (ms) => new Date(ms).toISOString();

  const proc = tmp('codex-code-mode-proc');
  fs.writeFileSync(path.join(proc, 'stat'), `cpu 0 0 0\nbtime ${BOOT}\n`);
  const put = (pid, { comm, ppid = 1, sid = 0, start, argv, env = {} }) => {
    const d = path.join(proc, String(pid));
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'stat'), `${pid} (${comm}) S ${ppid} ${sid || pid} ${sid || pid} 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${start} 0 0\n`);
    fs.writeFileSync(path.join(d, 'cmdline'), `${argv.join('\0')}\0`);
    fs.writeFileSync(path.join(d, 'environ'), Object.entries({ PATH: '/usr/bin', ...env }).map(([k, v]) => `${k}=${v}`).join('\0') + '\0');
  };
  const drop = (pid) => fs.rmSync(path.join(proc, String(pid)), { recursive: true, force: true });
  /* A start time in clock ticks, n seconds into the second hour after boot, and the ms it stands for. */
  const ticks = (n) => 360000 + n * 100;
  const msOf = (n) => BOOT * 1000 + ticks(n) * 10;

  const claudeHome = tmp('codex-code-mode-claude');
  fs.mkdirSync(path.join(claudeHome, 'sessions'), { recursive: true });
  fs.mkdirSync(path.join(claudeHome, 'jobs'), { recursive: true });
  const record = (pid, d) => fs.writeFileSync(path.join(claudeHome, 'sessions', `${pid}.json`), JSON.stringify({ pid, ...d }));
  const job = (id, d) => { fs.mkdirSync(path.join(claudeHome, 'jobs', id), { recursive: true }); fs.writeFileSync(path.join(claudeHome, 'jobs', id, 'state.json'), JSON.stringify(d)); };

  const T = '01a2dddd-0000-7000-8000-000000000001';
  const rollout = path.join(tmp('codex-code-mode-rollouts'), `rollout-${T}.jsonl`);
  const item = (at, payload) => `${JSON.stringify({ timestamp: iso(at), type: 'response_item', payload })}\n`;
  /* A script the `exec` tool runs, and what it printed: parts of text, a command tool's answer printed whole. */
  const script = (at, id, input) => item(at, { type: 'custom_tool_call', id: `ctc_${id}`, status: 'completed', call_id: id, name: 'exec', namespace: 'functions', input });
  const exec = (cmd) => `text(await tools.exec_command({cmd:${JSON.stringify(cmd)},max_output_tokens:1000}));\n`;
  const said = (at, id, parts, type = 'custom_tool_call_output') => item(at, { type, call_id: id,
    output: typeof parts === 'string' ? parts : parts.map((p) => ({ type: 'input_text', text: typeof p === 'string' ? p : JSON.stringify(p) })) });
  const done = 'Script completed\nWall time 0.9 seconds\nOutput:\n';
  /* The event Codex records when a command ends: its argv, output and the time it started. */
  const ended = (startMs, endMs, cmd, output = '') => `${JSON.stringify({ timestamp: iso(endMs), type: 'event_msg', payload: { type: 'item_completed', thread_id: T,
    item: { type: 'CommandExecution', id: `exec-${startMs}`, process_id: '4242', command: ['/bin/bash', '-lc', cmd], cwd: 'file:///p', source: 'unified_exec_startup',
      status: 'completed', aggregated_output: output, exit_code: 0 }, started_at_ms: startMs, completed_at_ms: endMs } })}\n`;

  const sleepCmd = 'setsid sh -c "sleep 150" > /dev/null 2>&1 < /dev/null & sleep 1 ;';
  fs.writeFileSync(rollout, [
    /* The command that left `sleep` leading its own session, 1.8 seconds before it started, and its end. */
    script(msOf(10) - 1800, 'c1', exec(sleepCmd)),
    ended(msOf(10) - 100, msOf(10) + 1200, sleepCmd),
    said(msOf(10) + 1300, 'c1', [done, { chunk_id: 'a1', wall_time_seconds: 0.86, exit_code: 0, original_token_count: 0, output: '' }]),
    /* A build whose tool left its usage uploader behind, which no command names. */
    script(msOf(20) - 1000, 'c2', exec('kit build release')),
    /* A command that starts a tool in its helper mode. */
    script(msOf(30) - 1000, 'c3', exec('setsid tool serve __metrics &')),
    /* A server whose only record is the CommandExecution of the command that started it, which ran on for 20 seconds. */
    ended(msOf(40) - 500, msOf(40) + 20000, 'setsid srvd --port 7 & sleep 20'),
    /* claude --bg from a script: answered whole; after the script's yield time, by a wait on its cell; after the
       command's own yield time, by a later script's write_stdin; by a CommandExecution's output alone. */
    script(msOf(50), 'b1', exec("claude --bg 'fix the tests'")),
    said(msOf(50) + 900, 'b1', [done, { chunk_id: 'b1', exit_code: 0, output: 'backgrounded · 0a1b2c3d\n  claude attach 0a1b2c3d   open in this terminal\n' }]),
    script(msOf(52), 'b2', exec("claude --bg 'lint'")),
    said(msOf(52) + 31000, 'b2', 'Script running with cell ID 2\nWall time 31.0 seconds\nOutput:\n'),
    item(msOf(52) + 32000, { type: 'function_call', status: 'completed', name: 'wait', arguments: JSON.stringify({ cell_id: '2', max_tokens: 1000, yield_time_ms: 1000 }), call_id: 'b2w' }),
    said(msOf(52) + 33000, 'b2w', [done, { chunk_id: 'b2', exit_code: 0, output: 'backgrounded · 0b2c3d4e\n' }], 'function_call_output'),
    script(msOf(54), 'b3', exec("claude --bg 'docs'")),
    said(msOf(54) + 1000, 'b3', [done, { chunk_id: 'b3', wall_time_seconds: 1.0, session_id: 92391, original_token_count: 0, output: '' }]),
    script(msOf(54) + 2000, 'b3p', 'text(await tools.write_stdin({session_id:92391,chars:"",yield_time_ms:1000,max_output_tokens:1000}));\n'),
    said(msOf(54) + 3000, 'b3p', [done, { chunk_id: 'b3p', exit_code: 0, output: 'backgrounded · 0c3d4e5f\n' }]),
    ended(msOf(56), msOf(56) + 800, "claude --bg 'bench'", 'backgrounded · 0e5f6071\n'),
    /* A script that printed an older launch back. */
    script(msOf(58), 'b5', exec('grep backgrounded old.log')),
    said(msOf(58) + 500, 'b5', [done, { chunk_id: 'b5', exit_code: 0, output: 'backgrounded · 0d4e5f60\n' }]),
  ].join(''));

  let clock = msOf(70);
  const storage = tmp('codex-code-mode-storage');
  const notices = [];
  const fns = new Set();
  const t = { id: T, title: 'Import job', status: 'idle', turnRunning: false, on: (fn) => { fns.add(fn); return () => fns.delete(fn); }, backgroundWork: () => [],
    rolloutPath: () => rollout, hasThread: () => true, sendNotice: async (text) => { notices.push(text); return { type: 'turnEnd' }; } };
  const part = bg.create({
    ctx: { proc, now: () => clock, storageDir: storage, claudeHome, codexSettings: () => ({ detachedEndNotices: true }),
      timers: { setInterval: () => ({ unref() {} }), clearInterval: () => {} }, kill: () => {}, run: async () => ({ code: 0, stdout: '', stderr: '' }) },
    log: () => {}, open: new Map([[T, t]]), ownServers: () => [], codexHomeOf: () => '', fireSessions: () => {}, features: [] });
  const conv = part.conversation(t);
  try {
    put(FP(10), { comm: 'sleep', start: ticks(10), argv: ['sleep', '150'], env: { CODEX_THREAD_ID: T } });
    put(FP(20), { comm: 'kit-usage-uploa', start: ticks(20), argv: ['/home/u/.kit/tools/2.1/kit-usage-upload', '-t', 'kit', '--payload', 'x'], env: { CODEX_THREAD_ID: T } });
    put(FP(30), { comm: 'tool', start: ticks(30), argv: ['/opt/tool/bin/tool', 'serve', '__metrics'], env: { CODEX_THREAD_ID: T } });
    put(FP(40), { comm: 'srvd', start: ticks(40), argv: ['/opt/srv/bin/srvd', '--port', '7'], env: { CODEX_THREAD_ID: T } });
    const sessions = [[FP(50), '0a1b2c3d', 'fix the tests'], [FP(52), '0b2c3d4e', 'lint'], [FP(54), '0c3d4e5f', 'docs'], [FP(56), '0e5f6071', 'bench'], [FP(58), '0d4e5f60', 'old']];
    for (const [pid, id, name] of sessions) {
      const n = (pid - FP(0)) / 2;
      put(pid, { comm: 'claude', start: ticks(n), argv: ['claude', 'daemon-session'] });
      record(pid, { procStart: String(ticks(n)), kind: 'bg', status: 'busy', jobId: id, name });
      job(id, { state: 'working', name, createdAt: iso(msOf(n)), updatedAt: iso(clock) });
    }
    await part.engine.scanLeftRunning();
    await flush();
    const found = await conv.detached();

    /* ── the detached leaders ── */
    eq(found.detached.map((d) => [d.pid, d.command]), [[FP(10), 'sleep 150'], [FP(40), '/opt/srv/bin/srvd --port 7']],
      'a session leader that is not a shell, named by a script\'s exec_command or by a CommandExecution that started before it, is the conversation\'s; a helper no command names and one with a __ word after its name are not');
    const left = part.status().find((l) => l.startsWith('Commands that left Codex:')) || '';
    eq([left.includes('sleep 150 (pid'), left.includes('srvd --port 7 (pid'), left.includes('kit-usage-upload'), left.includes('__metrics')], [true, true, false, false],
      'Show Status lists them under the commands that left Codex, and not the helpers');
    eq((part.sessionInfo({ id: T }, { id: T }).hover || [])[0], 'A command it detached is still running', 'the row\'s hover says a command it detached still runs');

    /* ── claude --bg sessions a script launched ── */
    eq((found.sessions || []).map((s) => s.job), ['0a1b2c3d', '0b2c3d4e', '0c3d4e5f', '0e5f6071'],
      'a claude --bg session a script launched is found from the script\'s output, a wait on its cell, a later write_stdin on its command\'s session and a CommandExecution\'s output; a script that printed an older launch back launched nothing');

    /* ── the end of the detached `sleep`, told ── */
    drop(FP(10));
    clock += 1000;
    await part.engine.scanLeftRunning();
    clock += bg.BATCH_QUIET_MS;
    await part.engine.scanLeftRunning();
    await flush();
    eq(notices.map((n) => n.split('\n')[0]), [`${NOTICE_HEAD} No longer running: a command this conversation left running detached. Its exit code cannot be known; look at its output if you need the result.`],
      'the end of the detached sleep is told to the conversation');
  } finally {
    part.dispose();
  }

  /* ── a session a script stopped ── */
  const stop = (cmd) => script(clock, 's1', exec(cmd)).trim();
  const own = (lines) => claude.ownStopsIn(lines).has('0b2c3d4e');
  eq([own([stop('claude stop 0b2c3d4e')]), own([ended(clock, clock + 500, 'claude stop 0b2c3d4e').trim()]), own([stop('claude logs 0b2c3d4e')])], [true, true, false],
  'a session stopped by a script\'s command, or by a command a CommandExecution records, counts as stopped by the conversation; one whose output a script only read does not');
};

module.exports = withScansHere(checks, ['codexThreads']);
