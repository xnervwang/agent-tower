// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How often a listing reads the processes of the machine to tell whether an idle process has a Bash shell under it
 * (src/engines/claude/index.js shellsOf, idleProcess): at most once in half the time a process has to be idle, rather
 * than at every listing a few seconds apart. Where thousands of processes run that reading takes a tenth of a second,
 * and every window's list asks for it. A reading that old still has every shell that counts: the process is asked about
 * only once its transcript has not changed for as long as it has to be idle, and a Bash command starts with a tool call
 * written there. The reading is made in a child process (src/proc-scan.js, its job `shells`), which the listing waits
 * for: the first listing already says the process is idle. The engine's clock is the checks' (ctx.now); the terminal's
 * claude is a stand-in process with a made-up conversation. Linux only, as the engine reads /proc.
 */
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');
const { withScansHere } = require('../lib/scan-here');

const checks = async ({ eq, note, tmp, root }) => {
  if (process.platform !== 'linux') { note('the reading of the machine\'s processes for an idle process: Linux only, as the engine reads /proc'); return; }
  const C = path.join(root, 'src', 'engines', 'claude');
  const S = require(path.join(C, 'sessions.js'));
  const { createEngine } = require(path.join(C, 'index.js'));
  const { startOf } = require(path.join(C, 'processes.js'));
  const { pidDomain } = require(path.join(C, 'machine.js'));
  const ID = '5e6f7a8b-1c2d-4e3f-8a4b-5c6d7e8f9a0b';
  const config = tmp('idle-shells-config');
  const sdir = path.join(config, 'sessions');
  fs.mkdirSync(sdir, { recursive: true });
  const cwd = tmp('idle-shells-cwd');
  const pdir = path.join(config, 'projects', S.projectName(cwd));
  fs.mkdirSync(pdir, { recursive: true });
  const file = path.join(pdir, `${ID}.jsonl`);
  fs.writeFileSync(file, JSON.stringify({ parentUuid: null, cwd, sessionId: ID, version: '2.1.346', entrypoint: 'cli', type: 'user',
    message: { role: 'user', content: 'Hello' }, uuid: '5e6f7a8b-aaaa-4aaa-8aaa-000000000001', timestamp: '2026-12-05T10:00:00.000Z', origin: { kind: 'human' } }) + '\n');
  const old = (Date.now() - 30 * 60000) / 1000;
  fs.utimesSync(file, old, old);
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const plainEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !['TERM_PROGRAM', 'TMUX', 'TMUX_PANE', 'STY'].includes(k)));
  const k = childProcess.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120000)'], { stdio: 'ignore', env: plainEnv });
  let clock = Date.now();
  const e = createEngine({ env, storageDir: tmp('idle-shells-store'), channels: () => [{ name: 'Fake', program: process.execPath, args: ['-e', ''], env: {} }], log: () => {},
    now: () => clock, leftRunning: { scan: async () => ({ jobs: [], workers: [] }) } });
  const runner = require(path.join(root, 'src', 'proc-scan.js')).runner();
  const { run } = runner;
  let reads = 0;
  runner.run = function (job, ...rest) { if (job === 'shells') reads++; return run.call(runner, job, ...rest); };
  try {
    fs.writeFileSync(path.join(sdir, `${k.pid}.json`), JSON.stringify({ pid: k.pid, sessionId: ID, cwd, kind: 'interactive', entrypoint: 'cli', status: 'idle',
      startedAt: Date.now() - 30 * 60000, statusUpdatedAt: Date.now() - 30 * 60000, procStart: startOf(k.pid), pidDomain: pidDomain() }));
    const idleNow = async () => (((await e.listSessions({ folders: [cwd] })).find((r) => r.id === ID) || {}).procs || []).map((p) => [p.pid, p.idle === true]);
    const first = await idleNow();
    const readFirst = reads;
    eq([first, readFirst], [[[k.pid, true]], 1], 'the terminal\'s process, idle for half an hour with no shell under it, is listed idle, from one reading of the processes');
    clock += 10000;
    eq([await idleNow(), reads - readFirst], [[[k.pid, true]], 0], 'a listing ten seconds later reads them no more');
    clock += 60000;
    eq([await idleNow(), reads - readFirst], [[[k.pid, true]], 1], 'one more than a minute after the reading reads them again');
  } finally {
    runner.run = run;
    try { k.kill(); } catch (_) { /* gone */ }
    await e.dispose();
  }
};

module.exports = withScansHere(checks, ['shells']);
