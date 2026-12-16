// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Stops what a Claude Code conversation left running after its turn (background.js): a command or a monitor it runs in
 * the background, a subagent it runs in the background, and a `claude --bg` session it started. stopWork() takes the id
 * the conversation's events gave the item and stops it the way its kind allows.
 *
 * Commands, monitors and subagents are tasks of the conversation's own program. They are stopped as Claude Code's own
 * panel stops them, with the stream-json control request stop_task { task_id } (2.1.346). The program answers it with
 * success whatever the id, one it does not know or one that has ended included; for a task it stops, it first sends
 * the task's task_updated (status killed), its task_notification (status stopped) and a background_tasks_changed
 * without it. So a task counts as stopped only once the conversation has seen it end (`running` false), which it is
 * given up to STOP_WAIT_MS after the answer to do. The program ends a command's or a monitor's process group. Stopping
 * a subagent makes the program begin a turn of its own, to tell the model; stopping a command or a monitor does not.
 *
 * A `claude --bg` session runs under Claude Code's daemon, which starts its process again when the process is killed,
 * so it is stopped with `claude stop <job id>`, which keeps its conversation for `claude attach`. The `claude` on PATH
 * can be a launcher that takes `stop <id>` for a prompt, so the command is run, without a shell, with a program known
 * to be Claude Code's own and to have that subcommand, the first of:
 *   1. the executable of the session's own process: the process its record names (~/.claude/sessions/<pid>.json with
 *      kind 'bg' and the job's id) while that pid still has the record's start time (procStart). Linux only, read from
 *      /proc/<pid>/exe; the daemon runs sessions with the program that has the subcommand, so it is not asked first;
 *   2. each of `programs` (the conversation's own program, then the ones inside Claude Code's VS Code extension) that is
 *      a native executable rather than a script and whose `stop --help` describes `claude stop <id>`. --help asks a
 *      program for its help rather than for a session, whatever it takes the rest of its arguments for.
 * A program that cannot be started is passed over for the next; one that answers decides. The answer counts only as
 * `stopped <id>` or `removed <id>` with exit 0 (an ended session is `stopped` again), and the session counts as stopped
 * only once its record (~/.claude/jobs/<id>/state.json) says it has ended, read again for up to STOP_WAIT_MS. The
 * command runs with the conversation's environment, so that it reads the same Claude Code folder (CLAUDE_CONFIG_DIR).
 * `claude stop` waits up to 10 seconds for the daemon to confirm, so it is given RUN_MS. A session whose record another
 * machine sharing this home folder wrote (its pidDomain, machine.js) is not stopped from here: `claude stop` signals
 * the pid that record names on the machine it runs on (2.1.346), and here that pid is some unrelated process's.
 *
 * A command the conversation left detached and a `claude -p` worker it started (left-running.js) are signalled from
 * here (stopProcess()), on Linux, once the process is found to be the same one: its start time must still be the one the
 * scan read, and a worker's session record (sessions/<pid>.json), read again, must still be this machine's and give the
 * worker's session id and that start time as procStart. A detached command that leads a process group (setsid) is ended
 * with its group, any other with the processes under it: SIGTERM, then SIGKILL to what is still there GRACE_MS later. A
 * worker gets SIGTERM, its group when it leads one, as Claude Code Plus stops one. This process, its ancestors and its
 * process group are never signalled. It counts as stopped once the process is gone, read again for up to STOP_WAIT_MS.
 *
 * Off Linux only workers are listed (left-running.js namedSnapshot()). On macOS one is stopped the same way, its start
 * time, parent and process group read with ps (stopWorkerByPs()). On Windows its session record, read again, must still
 * be this machine's and give the worker's session id, and a PowerShell run made just before must find its pid with a
 * process created no later than the record's startedAt and, when the listing read one, with the creation time the
 * listing read; that process is ended with the processes under it (win-stop.js, stopWorkerOnWindows()).
 */
const childProcess = require('child_process');
const fs = require('fs');
const path = require('path');
const { cleanEnv, extensionPrograms } = require('./launch');
const { startOf, sameStart, parentOf } = require('./processes');
const { statNow, startsMatch } = require('./left-running');
const { claudeRecordElsewhere } = require('./machine');
const { stopOnWindows } = require('./win-stop');

const STOP_WAIT_MS = 5000;
const POLL_MS = 100;
const RUN_MS = 30000;
const PROBE_MS = 15000;
const ANSWER_MAX = 4096;
const JOB_ID = /^[0-9a-f]{8}$/;
const ENDED_STATES = new Set(['done', 'failed', 'stopped']);
const STOP_HELP = /claude stop <id>/;
/* The first bytes of an executable: ELF, Mach-O (32 and 64 bit, either byte order, and universal), and Windows PE. */
const MAGIC = [[0x7f, 0x45, 0x4c, 0x46], [0xfe, 0xed, 0xfa, 0xce], [0xfe, 0xed, 0xfa, 0xcf], [0xce, 0xfa, 0xed, 0xfe], [0xcf, 0xfa, 0xed, 0xfe],
  [0xca, 0xfe, 0xba, 0xbe], [0x4d, 0x5a]];

const ENDED = 'It has already ended.';
const NOT_RUNNING = 'Claude Code is not running, so it cannot be stopped from here.';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const oneLine = (r) => String((r && (r.stderr || r.stdout)) || '').trim().split('\n')[0].slice(0, 200);

/* Whether `file` is a native executable, by its first bytes; a script, a missing file or a folder is not. */
function isNative(file) {
  let fd;
  try {
    if (!file || !fs.statSync(file).isFile()) return false;
    fd = fs.openSync(file, 'r');
    const b = Buffer.alloc(4);
    const n = fs.readSync(fd, b, 0, 4, 0);
    return MAGIC.some((m) => n >= m.length && m.every((x, i) => b[i] === x));
  } catch (_) {
    return false;
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch (_) { /* closed */ }
  }
}

/* Runs a program without a shell and with no input: Promise of { code, stdout, stderr, error }; `code` is null and
   `error` set when it could not start, and null when it was stopped at `timeoutMs`. */
function runFile(file, args, { timeoutMs = RUN_MS, env, cwd } = {}) {
  return new Promise((resolve) => {
    let out = '', err = '', done = false, child = null;
    const finish = (code, error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code, stdout: out, stderr: err, ...(error ? { error } : {}) });
    };
    const timer = setTimeout(() => {
      try { if (child) child.kill('SIGKILL'); } catch (_) { /* gone */ }
      if (!err) err = `no answer within ${Math.round(timeoutMs / 1000)} s`;
      finish(null);
    }, timeoutMs);
    try {
      child = childProcess.spawn(file, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, ...(env ? { env } : {}), ...(cwd ? { cwd } : {}) });
    } catch (e) { finish(null, (e && e.message) || String(e)); return; }
    child.stdout.on('data', (b) => { if (out.length < ANSWER_MAX) out += b; });
    child.stderr.on('data', (b) => { if (err.length < ANSWER_MAX) err += b; });
    child.on('error', (e) => finish(null, (e && e.message) || String(e)));
    child.on('close', (code) => finish(code));
  });
}

/* The record of `claude --bg` session `jobId` in Claude Code folder `home`, or null. */
function jobRecord(home, jobId) {
  try {
    const d = JSON.parse(fs.readFileSync(path.join(home, 'jobs', jobId, 'state.json'), 'utf8'));
    return d && typeof d === 'object' ? d : null;
  } catch (_) { return null; }
}

/*
 * The executable of the process that runs `claude --bg` session `jobId`, or '': the pid its session record in `home`
 * names, while that pid still has the record's start time, on Linux. A program that was replaced since it started is
 * looked for at its path. Another machine's record names no process here.
 */
function sessionProgram({ home, jobId, proc = '/proc', platform = process.platform, start = startOf } = {}) {
  if (platform !== 'linux') return '';
  let names = [];
  try { names = fs.readdirSync(path.join(home, 'sessions')).filter((n) => /^\d+\.json$/.test(n)); } catch (_) { return ''; }
  for (const n of names) {
    let d;
    try { d = JSON.parse(fs.readFileSync(path.join(home, 'sessions', n), 'utf8')); } catch (_) { continue; }
    if (!d || d.kind !== 'bg' || d.jobId !== jobId || !Number.isInteger(d.pid) || d.pid <= 1 || claudeRecordElsewhere(d.pidDomain, { platform })) continue;
    if (sameStart(start(d.pid, { platform, proc }), d.procStart, platform) !== true) continue;
    let exe = '';
    try { exe = fs.readlinkSync(path.join(proc, String(d.pid), 'exe')).replace(/ \(deleted\)$/, ''); } catch (_) { continue; }
    if (isNative(exe)) return exe;
  }
  return '';
}

/* Whether a session record in `home` of `claude --bg` session `jobId` is another machine's, one that shares this home
   folder (machine.js claudeRecordElsewhere): the session runs there. */
function jobOnOtherMachine({ home, jobId, platform = process.platform } = {}) {
  let names = [];
  try { names = fs.readdirSync(path.join(home, 'sessions')).filter((n) => /^\d+\.json$/.test(n)); } catch (_) { return false; }
  for (const n of names) {
    let d;
    try { d = JSON.parse(fs.readFileSync(path.join(home, 'sessions', n), 'utf8')); } catch (_) { continue; }
    if (d && d.kind === 'bg' && d.jobId === jobId && claudeRecordElsewhere(d.pidDomain, { platform })) return true;
  }
  return false;
}

/*
 * Stops task `taskId` of the conversation's program: `request(subtype, fields)` sends a control request (protocol.js
 * request), `running(taskId)` says whether the conversation still has the task running. Promise of { ok, said }, `said`
 * a sentence for the user when nothing was stopped.
 */
async function stopTask({ request, taskId, running, waitMs = STOP_WAIT_MS, pollMs = POLL_MS, wait = sleep } = {}) {
  const still = () => { try { return !!running(taskId); } catch (_) { return false; } };
  if (!taskId || !still()) return { ok: false, said: ENDED };
  if (typeof request !== 'function') return { ok: false, said: NOT_RUNNING };
  try {
    await request('stop_task', { task_id: taskId });
  } catch (e) {
    return { ok: false, said: e && e.code === 'closed' ? NOT_RUNNING : `Claude Code could not stop it: ${(e && e.message) || e}` };
  }
  for (let waited = 0; still() && waited < waitMs; waited += pollMs) await wait(pollMs);
  return still() ? { ok: false, said: 'Claude Code answered, but it still runs.' } : { ok: true, said: '' };
}

/*
 * Stops `claude --bg` session `jobId` of Claude Code folder `home` with `claude stop`, run with `env` (the
 * conversation's). `programs` are the programs to try after the session's own. Promise of { ok, said, program },
 * `program` the one that answered. `run`, `proc`, `platform`, `start` and `wait` are for the checks.
 */
async function stopSession({ jobId, home, env = process.env, programs = extensionPrograms(), run = runFile, proc = '/proc', platform = process.platform,
  start = startOf, waitMs = STOP_WAIT_MS, pollMs = POLL_MS, wait = sleep, log = () => {} } = {}) {
  const id = String(jobId || '');
  if (!JOB_ID.test(id)) return { ok: false, said: 'This is not a claude --bg session.', program: '' };
  const first = jobRecord(home, id);
  if (!first) return { ok: false, said: 'Claude Code has no record of this session.', program: '' };
  if (ENDED_STATES.has(first.state)) return { ok: false, said: ENDED, program: '' };
  if (jobOnOtherMachine({ home, jobId: id, platform })) {
    return { ok: false, program: '',
      said: `It runs on another machine that shares this home folder, so it is not stopped from here; \`claude stop ${id}\` in a terminal there stops it.` };
  }
  const runEnv = cleanEnv(env);
  const cwd = (() => { try { return fs.statSync(home).isDirectory() ? home : undefined; } catch (_) { return undefined; } })();
  const own = sessionProgram({ home, jobId: id, proc, platform, start });
  const seen = new Set();
  const tried = [];
  let answer = null, program = '';
  for (const p of [own, ...(Array.isArray(programs) ? programs : [])]) {
    if (!p || typeof p !== 'string') continue;
    let key = p;
    try { key = fs.realpathSync(p); } catch (_) { /* kept as given */ }
    if (seen.has(key)) continue;
    seen.add(key);
    if (p !== own) {
      if (!isNative(p)) continue;
      const help = await run(p, ['stop', '--help'], { timeoutMs: PROBE_MS, env: runEnv, cwd });
      if (!help || help.code !== 0 || !STOP_HELP.test(String(help.stdout || ''))) { log(`${p} has no claude stop; not used`); continue; }
    }
    const r = await run(p, ['stop', id], { timeoutMs: RUN_MS, env: runEnv, cwd });
    tried.push(p);
    if (r && r.code === null && r.error) { log(`${p} could not be started: ${r.error}`); continue; }
    answer = r;
    program = p;
    break;
  }
  if (!answer) {
    return { ok: false, program: '', said: tried.length ? `Claude Code's program could not be started, so the session still runs; \`claude stop ${id}\` in a terminal stops it.`
      : `Claude Code's own program was not found, so the session still runs; \`claude stop ${id}\` in a terminal stops it.` };
  }
  const m = answer.code === 0 ? /^(?:stopped|removed) ([0-9a-f]{8})$/.exec(String(answer.stdout || '').trim()) : null;
  if (!m || m[1] !== id) {
    log(`${program} stop ${id}: exit ${answer.code}: ${oneLine(answer) || 'no output'}`);
    return { ok: false, program, said: `claude stop did not stop it: ${oneLine(answer) || `it exited with ${answer.code}`}` };
  }
  let rec = jobRecord(home, id);
  for (let waited = 0; !(rec && ENDED_STATES.has(rec.state)) && waited < waitMs; waited += pollMs) {
    await wait(pollMs);
    rec = jobRecord(home, id);
  }
  if (rec && ENDED_STATES.has(rec.state)) return { ok: true, said: '', program };
  return { ok: false, program, said: `claude stop said it stopped the session, but its record still says ${(rec && rec.state) || 'nothing'}.` };
}

const GRACE_MS = 3000;
const SESSION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_TOLD = 'Its process cannot be told from a later one with the same pid, so it is not stopped.';

/* The process group of `pid` from ps, or 0. */
function groupOf(pid, { exec } = {}) {
  try {
    const run = exec || ((args) => childProcess.execFileSync('ps', args, { encoding: 'utf8', timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, LC_ALL: 'C' } }));
    return Number(String(run(['-o', 'pgid=', '-p', String(pid)])).trim()) || 0;
  } catch (_) { return 0; }
}
const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; } };

/*
 * Stops a `claude -p` worker where there is no /proc (macOS): its session record, read again, must still give the
 * worker's session id, and the start time ps gives for its pid must be the record's procStart (left-running.js
 * startsMatch()). It gets SIGTERM, its group when it leads one other than this process's. `start`, `parent`, `group`
 * and `alive` replace the readings with ps for the checks.
 */
async function stopWorkerByPs(w, { kill, self, platform, start = (pid) => startOf(pid, { platform }), parent = (pid) => parentOf(pid, { platform }),
  group = (pid) => groupOf(pid), alive = pidAlive, waitMs = STOP_WAIT_MS, graceMs = GRACE_MS, pollMs = POLL_MS, wait = sleep } = {}) {
  const pid = Number(w.pid) || 0;
  if (!(pid > 1)) return { ok: false, said: 'This is not a process that can be stopped.' };
  let rec = null;
  try { rec = JSON.parse(fs.readFileSync(path.join(String(w.home || ''), 'sessions', `${pid}.json`), 'utf8')); } catch (_) { rec = null; }
  if (rec && claudeRecordElsewhere(rec.pidDomain, { platform })) {
    return { ok: false, said: 'Its session record now names a process of another machine that shares this home folder, so it is not stopped.' };
  }
  if (!rec || !SESSION.test(String(rec.sessionId || '')) || String(rec.sessionId).toLowerCase() !== String(w.sessionId || '').toLowerCase() || !alive(pid)) return { ok: false, said: ENDED };
  if (!rec.procStart) return { ok: false, said: NOT_TOLD };
  const same = startsMatch(String(start(pid) || ''), rec.procStart, platform);
  if (same === false) return { ok: false, said: ENDED };
  if (same !== true) return { ok: false, said: NOT_TOLD };
  const mine = new Set([self]);
  for (let p = parent(self), hops = 0; p > 1 && hops < 64 && !mine.has(p); hops++) { mine.add(p); p = parent(p); }
  if (mine.has(pid)) return { ok: false, said: 'That is this extension\'s own process; it is not stopped.' };
  const leads = group(pid) === pid && group(self) !== pid;
  try { kill(leads ? -pid : pid, 'SIGTERM'); } catch (_) {
    if (!leads) return alive(pid) ? { ok: false, said: 'It could not be sent a signal.' } : { ok: true, said: '' };
    try { kill(pid, 'SIGTERM'); } catch (_e) { return alive(pid) ? { ok: false, said: 'It could not be sent a signal.' } : { ok: true, said: '' }; }
  }
  for (let waited = 0; alive(pid) && waited < graceMs + waitMs; waited += pollMs) await wait(pollMs);
  return alive(pid) ? { ok: false, said: 'It was sent SIGTERM and still runs.' } : { ok: true, said: '' };
}

/*
 * Stops a `claude -p` worker on Windows: its session record, read again, must still be this machine's and give the
 * worker's session id while its pid runs; win-stop.js stopOnWindows() then tells its process from a later one by the
 * record's startedAt and the creation time the listing read (`w.start`), and ends it with the processes under it.
 * `win` replaces stopOnWindows()'s readings and taskkill for the checks.
 */
async function stopWorkerOnWindows(w, { self, alive = pidAlive, waitMs = STOP_WAIT_MS, pollMs = POLL_MS, wait = sleep, log, win = {} } = {}) {
  const pid = Number(w.pid) || 0;
  if (!(pid > 1)) return { ok: false, said: 'This is not a process that can be stopped.' };
  let rec = null;
  try { rec = JSON.parse(fs.readFileSync(path.join(String(w.home || ''), 'sessions', `${pid}.json`), 'utf8')); } catch (_) { rec = null; }
  if (rec && claudeRecordElsewhere(rec.pidDomain, { platform: 'win32' })) {
    return { ok: false, said: 'Its session record now names a process of another machine that shares this home folder, so it is not stopped.' };
  }
  const isAlive = win.alive || alive;
  if (!rec || !SESSION.test(String(rec.sessionId || '')) || String(rec.sessionId).toLowerCase() !== String(w.sessionId || '').toLowerCase() || !isAlive(pid)) return { ok: false, said: ENDED };
  return stopOnWindows({ pid, startedAt: rec.startedAt, seen: w.start, self, waitMs, pollMs, wait, ...(log ? { log } : {}), ...win, alive: isAlive });
}

/* The pids under `pid` in `proc`, at most MAX_UNDER of them. */
const MAX_UNDER = 2000;
function under(pid, proc) {
  const kids = new Map();
  let names = [];
  try { names = fs.readdirSync(proc).filter((n) => /^\d+$/.test(n)); } catch (_) { return []; }
  for (const n of names) {
    const st = statNow(n, proc);
    if (!st) continue;
    if (!kids.has(st.ppid)) kids.set(st.ppid, []);
    kids.get(st.ppid).push(Number(n));
  }
  const out = [], stack = [pid];
  while (stack.length && out.length < MAX_UNDER) for (const k of kids.get(stack.pop()) || []) { out.push(k); stack.push(k); }
  return out;
}

/*
 * Stops `what`, a detached command or a worker as background.js stoppable() gives it ({ kind: 'detached', pid, start,
 * group } or { kind: 'worker', pid, start, sessionId, home }). `kill`, `proc`, `self`, `platform`, the waits, `ps`
 * (macOS) and `win` (Windows) are for the checks; `log` hears what happened on Windows. Promise of { ok, said }.
 */
async function stopProcess(what, { proc = '/proc', kill = (pid, sig) => process.kill(pid, sig), self = process.pid, platform = process.platform,
  waitMs = STOP_WAIT_MS, graceMs = GRACE_MS, pollMs = POLL_MS, wait = sleep, ps = {}, win = {}, log } = {}) {
  const w = what && typeof what === 'object' ? what : {};
  const pid = Number(w.pid) || 0;
  if (platform !== 'linux') {
    if (w.kind === 'worker' && platform === 'win32') return stopWorkerOnWindows(w, { self, waitMs, pollMs, wait, log, win });
    if (w.kind === 'worker') return stopWorkerByPs(w, { kill, self, platform, waitMs, graceMs, pollMs, wait, ...ps });
    return { ok: false, said: 'This cannot be stopped from here.' };
  }
  if (!(pid > 1)) return { ok: false, said: 'This is not a process that can be stopped.' };
  const same = () => { const st = statNow(pid, proc); return !!st && st.state !== 'Z' && String(st.start) === String(w.start); };
  if (!same()) return { ok: false, said: ENDED };
  /* This process and its ancestors, and its process group, are never signalled. */
  const mine = new Set([self]);
  for (let p = (statNow(self, proc) || {}).ppid, hops = 0; p > 1 && hops < 64 && !mine.has(p); hops++) { mine.add(p); p = (statNow(p, proc) || {}).ppid; }
  const ownGroup = (statNow(self, proc) || {}).pgrp;
  if (mine.has(pid)) return { ok: false, said: 'That is this extension\'s own process; it is not stopped.' };
  const st = statNow(pid, proc);
  const leads = !!st && st.pgrp === pid && ownGroup !== pid;
  let targets;
  if (w.kind === 'worker') {
    let rec = null;
    try { rec = JSON.parse(fs.readFileSync(path.join(String(w.home || ''), 'sessions', `${pid}.json`), 'utf8')); } catch (_) { rec = null; }
    /* Another machine's process with this pid has written over the worker's record. */
    if (rec && claudeRecordElsewhere(rec.pidDomain, { platform })) {
      return { ok: false, said: 'Its session record now names a process of another machine that shares this home folder, so it is not stopped.' };
    }
    if (!rec || !SESSION.test(String(rec.sessionId || '')) || String(rec.sessionId).toLowerCase() !== String(w.sessionId || '').toLowerCase()) return { ok: false, said: ENDED };
    if (!rec.procStart || String(rec.procStart) !== String(st.start)) {
      return { ok: false, said: rec.procStart ? ENDED : NOT_TOLD };
    }
    targets = leads ? [-pid] : [pid];
  } else if (w.kind === 'detached') {
    targets = leads ? [-pid] : [pid, ...under(pid, proc).filter((p) => !mine.has(p))];
  } else return { ok: false, said: 'This cannot be stopped from here.' };
  const send = (sig) => {
    let sent = 0;
    for (const t of targets) { try { kill(t, sig); sent++; } catch (_) { /* gone, or not ours */ } }
    return sent;
  };
  if (!send('SIGTERM')) return same() ? { ok: false, said: 'It could not be sent a signal.' } : { ok: true, said: '' };
  let waited = 0;
  for (; same() && waited < graceMs; waited += pollMs) await wait(pollMs);
  if (same() && w.kind === 'detached') send('SIGKILL');
  for (; same() && waited < graceMs + waitMs; waited += pollMs) await wait(pollMs);
  return same() ? { ok: false, said: 'It was sent SIGTERM and still runs.' } : { ok: true, said: '' };
}

/*
 * Stops item `id` of a conversation, an id its `background` or `subagent` events gave. deps:
 *   find(id)       background.js stoppable(): what stopping `id` stops, or null
 *   request        as stopTask's, for the conversation's program; may reject with code 'closed' when it is not running
 *   home, env, programs   as stopSession's
 * and the options of stopTask() and stopSession(). Promise of { ok, said }.
 */
async function stopWork(id, deps = {}) {
  const key = String(id || '');
  const what = key && typeof deps.find === 'function' ? deps.find(key) : null;
  if (!what) return { ok: false, said: ENDED };
  if (what.kind === 'task') {
    const running = (taskId) => { const w = deps.find(key); return !!w && w.kind === 'task' && w.taskId === taskId; };
    return stopTask({ ...deps, taskId: what.taskId, running });
  }
  if (what.kind === 'session') {
    const r = await stopSession({ ...deps, jobId: what.jobId });
    return { ok: r.ok, said: r.said };
  }
  if (what.kind === 'detached' || what.kind === 'worker') {
    const r = await stopProcess(what, deps);
    if (r.ok && typeof what.done === 'function') { try { what.done(); } catch (_) { /* heard */ } }
    return r;
  }
  return { ok: false, said: 'This cannot be stopped from here.' };
}

module.exports = { stopWork, stopTask, stopSession, stopProcess, stopWorkerByPs, stopWorkerOnWindows, sessionProgram, jobOnOtherMachine, jobRecord, isNative, runFile, STOP_WAIT_MS, RUN_MS,
  GRACE_MS };
