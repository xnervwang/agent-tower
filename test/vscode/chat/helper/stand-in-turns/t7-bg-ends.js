// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:t7-bg-ends]`: the model starts a `claude -p`
 * worker and a `claude --bg` session with two Bash calls, and both run on after its turn.
 *
 * The worker is a Node process started on its own, outside the stand-in's process group, with what a `claude -p` run
 * leaves for others to read: its session record (sessions/<pid>.json in the Claude Code folder), whose entrypoint says
 * an SDK run, and the environment the Bash tool gives what it starts (CLAUDE_CODE_SESSION_ID, CLAUDE_PID), which is
 * how Linux tells whose worker it is; elsewhere the session id in the Bash command tells it. The worker starts a
 * process of its own. Their pids are written to ENDS.workerPid and ENDS.childPid beside the gates. The `claude --bg` session's record (jobs/<job id>/state.json) is written here, as the
 * session's own process keeps it, and kept fresh while it works; gate ENDS.fail ends it as failed.
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const kit = require('./t7-bg-kit');
/* The engine tells a worker from a later process that reuses its pid by the process's start time. It reads /proc's
   clock ticks on Linux, where Claude Code keeps procStart in the same unit, and ps's seconds since the epoch on
   macOS. */
const { startOf } = require(path.join(__dirname, '..', '..', '..', '..', '..', 'src', 'engines', 'claude', 'processes.js'));

const ENDS = Object.freeze({
  opening: 'I will start a worker on the changelog and a background session on the docs.',
  /* A made-up session id of the worker. */
  worker: Object.freeze({ sessionId: '5c2e8d41-7a3b-4f90-8e1d-2b6c4a9f0e13', name: 'Summarize the changelog' }),
  workerCommand: 'claude -p --session-id 5c2e8d41-7a3b-4f90-8e1d-2b6c4a9f0e13 "Summarize the changelog" > changelog-summary.txt 2>&1 &',
  workerDescription: 'Start a worker on the changelog',
  workerOutput: 'Started the worker in the background.',
  /* A made-up job and session of the `claude --bg` session. */
  session: Object.freeze({ job: '3f8b2a61', sessionId: '8a4f1e2d-6b3c-4d5e-9f70-1a2b3c4d5e6f', name: 'Check the docs links',
    intent: 'Check every link in the docs folder.', detail: 'Reading docs/links.md', error: 'The docs folder has no index.' }),
  launch: 'claude --bg "Check every link in the docs folder"',
  launchDescription: 'Start a background session',
  closing: 'The worker and the session go on in the background.',
  workerPid: 'ends-worker-pid',
  childPid: 'ends-worker-child-pid',
  fail: 'ends-session-fail',
});
const FRESH_MS = 20000;
/* The worker: it starts a process of its own, as a worker's tools do, writes that process's pid to the file its first
   argument names, and waits. */
const WORKER = "const kid = require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1 << 30)'], { stdio: 'ignore', windowsHide: true });"
  + " require('fs').writeFileSync(process.argv[1], String(kid.pid)); setInterval(() => {}, 1 << 30);";

async function play(ctx) {
  const sid = ctx.base().session_id;
  const workerCall = ctx.id('toolu'), launchCall = ctx.id('toolu');
  ctx.answer([{ type: 'text', text: ENDS.opening },
    { type: 'tool_use', id: workerCall, name: 'Bash', input: { command: ENDS.workerCommand, description: ENDS.workerDescription } }], 'tool_use');
  const w = ENDS.worker;
  const child = cp.spawn(process.execPath, ['-e', WORKER, kit.fileOf(ENDS.childPid)], { detached: true, stdio: 'ignore', windowsHide: true,
    env: { ...process.env, CLAUDE_CODE_SESSION_ID: sid, CLAUDE_PID: String(process.pid) } });
  child.unref();
  const sessions = path.join(kit.claudeHome(), 'sessions');
  fs.mkdirSync(sessions, { recursive: true });
  fs.writeFileSync(path.join(sessions, `${child.pid}.json`), JSON.stringify({ pid: child.pid, sessionId: w.sessionId, cwd: ctx.cwd, startedAt: Date.now(),
    procStart: startOf(child.pid), kind: 'interactive', entrypoint: 'sdk-cli', name: w.name, status: 'busy' }));
  fs.writeFileSync(kit.fileOf(ENDS.workerPid), String(child.pid));
  ctx.result(workerCall, ENDS.workerOutput, { stdout: ENDS.workerOutput, stderr: '', interrupted: false, isImage: false });

  const s = ENDS.session;
  const dir = path.join(kit.claudeHome(), 'jobs', s.job);
  const created = new Date().toISOString();
  const record = (fields) => {
    const at = new Date().toISOString();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({ state: 'working', detail: s.detail, name: s.name, intent: s.intent, tokens: 960,
      sessionId: s.sessionId, createdAt: created, updatedAt: at, ...fields(at) }));
  };
  record(() => ({}));
  const fresh = setInterval(() => record(() => ({})), FRESH_MS);
  ctx.answer([{ type: 'tool_use', id: launchCall, name: 'Bash', input: { command: ENDS.launch, description: ENDS.launchDescription } }], 'tool_use');
  const printed = [`backgrounded · ${s.job}`, `  claude attach ${s.job}   open in this terminal`, `  claude logs ${s.job}     show recent output`,
    `  claude stop ${s.job}     stop this session`].join('\n');
  ctx.result(launchCall, printed, { stdout: printed, stderr: '', interrupted: false, isImage: false });
  ctx.answer([{ type: 'text', text: ENDS.closing }], 'end_turn');
  ctx.end(ENDS.closing);

  kit.gate(ENDS.fail).then((words) => {
    clearInterval(fresh);
    if (words === null) return;
    record((at) => ({ state: 'failed', detail: '', error: s.error, output: { result: s.error }, firstTerminalAt: at, lastTerminalAt: at }));
  });
}

module.exports = { play, ENDS };
