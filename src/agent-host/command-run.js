// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The keeper of one run of a scheduled task that runs a command: a small process that starts the command, writes its
 * output to the run's log, stops it when its time limit is used up or the host asks, and leaves the result in a file.
 * The conversation host starts it (src/agent-host/schedule-commands.js) detached and lets go of it, so that the command
 * goes on while the host stops, crashes or is replaced, and the next host finds the result, or the keeper still at
 * work, by the files below. It uses only Node's own modules and is copied by the hash of its bytes, as runner.js is: a
 * host of a later build still has to read what the keeper of an earlier one wrote, so the files keep their shape.
 *
 *   <node> command-run.js <claim folder>      what to run comes on standard input, as one JSON object:
 *     { format, runId, nonce, log, file, args, verbatim, cwd, env, timeoutMs }
 *
 * It comes on standard input, not in a file, because `env` is the whole environment of the command, which may hold
 * tokens. A keeper that cannot read it whole within SPEC_WAIT_MS ends without starting anything.
 *
 * In the claim folder (the task's <id>.running/, whose owner.json the host wrote):
 *
 *   keeper.json            { format, runId, nonce, pid, procStart, startedAt }, written before the command starts, and
 *                          again with childPid, pgid and childStart once it has: a folder without it means the command
 *                          never started
 *   beat.json              { runId, nonce, at, activeMs, bytes }, every BEAT_MS
 *   stop.json              written by the host: { runId, reason } asks for the command to be stopped
 *   result-<runId>.json    { format, runId, nonce, exitCode, signal, timedOut, stopped, startError, startedAt, endedAt,
 *                          activeMs, bytes, logBytes, truncated, leftBehind, logError, tailB64 }, written once
 *
 * In order, the keeper:
 *   1. Reads what to run, and checks that owner.json names this run (runId and nonce): a claim that is not this run's
 *      any more (the host that wrote it stopped and another took the task on) is left alone, and nothing starts.
 *   2. Writes keeper.json, then creates the log with O_NOFOLLOW | O_CREAT | O_EXCL, 0600.
 *   3. Starts the command with no input and a pipe for each of its standard output and error: on Linux and macOS
 *      detached, as the leader of a process group of its own, so that the group can be stopped whole; on Windows not
 *      detached and with its console window hidden, as the keeper has no console of its own.
 *   4. Writes what comes on either pipe to the log as it comes. The first HEAD_CAP bytes go straight to it; what comes
 *      after is kept in memory, the latest TAIL_CAP bytes of it, and added once the command has ended: whole when it fits
 *      under LOG_CAP, else after a line that says how much was left out. A log that cannot be written is noted
 *      (logError) and the pipes are read on all the same, so that the command never stops on a full pipe.
 *   5. Counts the time the command runs (activeMs): once a second it adds the time since the last count, at most
 *      TICK_MAX_MS, so that time the machine slept does not count, on every system alike. When the count reaches
 *      timeoutMs it stops the command (timedOut). It looks for stop.json at each count as well, and stops the command
 *      for the reason it gives (stopped).
 *   6. Takes the command as ended once its shell process has exited, not once the pipes close: a process the command
 *      left running in the background holds them open. It reads on for up to DRAIN_MS, then lets go of the pipes; when
 *      processes of the group are still running then, leftBehind says so, and they are left running, as cron leaves
 *      them.
 *   7. Writes the result, the last TAIL_KEEP bytes of the output in it as base64 (the host decodes them, in case the
 *      log could not be written), and ends.
 *
 * Stopping: on Linux and macOS SIGTERM to the process group, then SIGKILL once TERM_GRACE_MS has gone by and the group
 * still has a process in it, telling it by the group, not by its leader, which is often gone first. On Windows
 * taskkill /T /F from the system folder on the shell's process, which reaches only the processes still under it.
 *
 * createKeeper(deps).run() does all of it and resolves the result, null when the claim is not this run's; the checks
 * give it stand-ins for the process, the files and the clock. No editor API here.
 */
const childProcess = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const FORMAT = 1;
const SPEC_MAX = 4 * 1024 * 1024;
const SPEC_WAIT_MS = 10000;
const TICK_MS = 1000;
const TICK_MAX_MS = 2000;
const BEAT_MS = 30000;
const DRAIN_MS = 5000;
const TERM_GRACE_MS = 10000;
const KILL_GRACE_MS = 5000;
const GROUP_POLL_MS = 200;
const LOG_CAP = 10 * 1024 * 1024;
const HEAD_CAP = 8 * 1024 * 1024;
/* Room for the line that says how much was left out. */
const MARK_ROOM = 128;
const TAIL_CAP = LOG_CAP - HEAD_CAP - MARK_ROOM;
const TAIL_KEEP = 64 * 1024;
const NOFOLLOW = fs.constants.O_NOFOLLOW || 0;

/* The JSON object in `file`, or null. */
function readJson(file) {
  try { const v = JSON.parse(fs.readFileSync(file, 'utf8')); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch (_) { return null; }
}

/* Replaces `file` with `value` through a new temporary file beside it, readable by its owner only. */
function writeJson(file, value) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const fd = fs.openSync(tmp, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | NOFOLLOW, 0o600);
  try { fs.writeSync(fd, `${JSON.stringify(value)}\n`); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
}

/* When process `pid` started, in the form src/supervisors/proc-start.js gives it; null where that cannot be read. */
function procStart(pid, platform = process.platform) {
  if (!(Number.isInteger(pid) && pid > 0) || platform === 'win32') return null;
  if (platform === 'linux') {
    try {
      const s = fs.readFileSync(`/proc/${pid}/stat`, 'latin1');
      const f = s.slice(s.lastIndexOf(')') + 2).split(' ');
      return f[19] || null;
    } catch (_) { return null; }
  }
  try {
    const out = childProcess.execFileSync('/bin/ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', timeout: 1000, stdio: ['ignore', 'pipe', 'ignore'],
      env: Object.assign({}, process.env, { LC_ALL: 'C', TZ: 'UTC' }) }).trim();
    return out || null;
  } catch (_) { return null; }
}

/* The latest `cap` bytes of what is added. */
function byteRing(cap) {
  /* One buffer of `cap` bytes, made with the first piece, written round from `at`: a piece costs a copy of itself, however
     many came before it, which a command that flushes a line at a time sends tens of thousands of. */
  let ring = null;
  let at = 0;
  let size = 0;
  return {
    add(buf) {
      if (cap <= 0 || !buf.length) return;
      if (!ring) ring = Buffer.allocUnsafe(cap);
      const b = buf.length > cap ? buf.subarray(buf.length - cap) : buf;
      const first = Math.min(b.length, cap - at);
      b.copy(ring, at, 0, first);
      if (first < b.length) b.copy(ring, 0, first);
      at = (at + b.length) % cap;
      size = Math.min(cap, size + b.length);
    },
    /* Until it is full, what it holds starts at 0 and ends at `at`. */
    bytes() {
      if (!ring || !size) return Buffer.alloc(0);
      return size < cap ? Buffer.from(ring.subarray(0, size)) : Buffer.concat([ring.subarray(at), ring.subarray(0, at)]);
    },
    get size() { return size; },
  };
}

/* What a system process the keeper needs is: the system's own taskkill, wherever PATH points. */
const taskkillPath = (env = process.env) => path.join(env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows', 'System32', 'taskkill.exe');

/*
 * deps (each has a default but `dir` and `spec`): dir (the claim folder), spec (what to run), platform, now(), timers
 * { setTimeout, clearTimeout }, spawn (child_process.spawn), killGroup(pgid, signal) (true when it was sent),
 * groupAlive(pgid), taskkill(pid) (a Promise), pid (this process's), procStart(pid), write (fs.writeSync, for the
 * log), limits (to override the times and sizes above, for the checks).
 */
function createKeeper(deps) {
  const dir = deps.dir;
  const spec = deps.spec || {};
  const platform = deps.platform || process.platform;
  const now = deps.now || Date.now;
  const timers = deps.timers || { setTimeout, clearTimeout };
  const spawn = deps.spawn || childProcess.spawn;
  const lim = Object.assign({ TICK_MS, TICK_MAX_MS, BEAT_MS, DRAIN_MS, TERM_GRACE_MS, KILL_GRACE_MS, GROUP_POLL_MS, HEAD_CAP, TAIL_CAP, TAIL_KEEP }, deps.limits || {});
  const killGroup = deps.killGroup || ((pgid, sig) => { try { process.kill(-pgid, sig); return true; } catch (_) { return false; } });
  const groupAlive = deps.groupAlive || ((pgid) => { try { process.kill(-pgid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; } });
  const taskkill = deps.taskkill || ((pid) => new Promise((resolve) => {
    try {
      const p = childProcess.spawn(taskkillPath(), ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
      p.on('error', () => resolve(false));
      p.on('exit', (code) => resolve(code === 0));
    } catch (_) { resolve(false); }
  }));
  const pid = deps.pid || process.pid;
  const write = deps.write || fs.writeSync;
  const startOf = deps.procStart || ((p) => procStart(p, platform));
  const file = (name) => path.join(dir, name);
  const sleep = (ms) => new Promise((r) => timers.setTimeout(r, ms));

  async function run() {
    const owner = readJson(file('owner.json'));
    if (!owner || owner.runId !== spec.runId || owner.nonce !== spec.nonce) return null;
    const startedAt = now();
    const result = { format: FORMAT, runId: spec.runId, nonce: spec.nonce, exitCode: null, signal: null, timedOut: false, stopped: null, startError: null, startedAt, endedAt: 0,
      activeMs: 0, bytes: 0, logBytes: 0, truncated: false, leftBehind: false, logError: null, tailB64: '' };
    const meta = { format: FORMAT, runId: spec.runId, nonce: spec.nonce, pid, procStart: startOf(pid), startedAt };
    writeJson(file('keeper.json'), meta);
    const finish = () => {
      result.endedAt = now();
      writeJson(file(`result-${spec.runId}.json`), result);
      return result;
    };
    let fd = -1;
    try {
      fd = fs.openSync(spec.log, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | NOFOLLOW, 0o600);
    } catch (e) { result.startError = `log: ${String((e && e.message) || e).slice(0, 200)}`; return finish(); }

    const after = byteRing(lim.TAIL_CAP);
    const tail = byteRing(lim.TAIL_KEEP);
    let afterBytes = 0;
    const writeLog = (buf) => {
      if (fd < 0) return;
      try {
        let off = 0;
        while (off < buf.length) off += write(fd, buf, off, buf.length - off);
        result.logBytes += buf.length;
      } catch (e) { result.logError = String((e && e.message) || e).slice(0, 200); try { fs.closeSync(fd); } catch (_) { /* closed */ } fd = -1; }
    };
    const onData = (buf) => {
      result.bytes += buf.length;
      tail.add(buf);
      const room = Math.max(0, lim.HEAD_CAP - result.logBytes);
      if (fd >= 0 && afterBytes === 0 && room > 0) {
        const head = buf.length <= room ? buf : buf.subarray(0, room);
        writeLog(head);
        if (head.length < buf.length) { after.add(buf.subarray(head.length)); afterBytes += buf.length - head.length; }
        return;
      }
      after.add(buf);
      afterBytes += buf.length;
    };

    let child;
    try {
      child = spawn(spec.file, Array.isArray(spec.args) ? spec.args : [], { cwd: spec.cwd, env: spec.env, stdio: ['ignore', 'pipe', 'pipe'],
        detached: platform !== 'win32', windowsHide: true, windowsVerbatimArguments: spec.verbatim === true });
    } catch (e) { result.startError = String((e && e.message) || e).slice(0, 200); try { fs.closeSync(fd); } catch (_) { /* closed */ } return finish(); }

    let exited = false, outEnded = !child.stdout, errEnded = !child.stderr, spawnError = null;
    let exitDone = null;
    const exitP = new Promise((r) => { exitDone = r; });
    child.on('error', (e) => { spawnError = e; if (!child.pid) { exited = true; exitDone(); } });
    child.on('exit', (code, signal) => { exited = true; result.exitCode = typeof code === 'number' ? code : null; result.signal = signal || null; exitDone(); });
    if (child.stdout) { child.stdout.on('data', onData); child.stdout.on('end', () => { outEnded = true; }); child.stdout.on('error', () => { outEnded = true; }); }
    if (child.stderr) { child.stderr.on('data', onData); child.stderr.on('end', () => { errEnded = true; }); child.stderr.on('error', () => { errEnded = true; }); }
    const pgid = platform !== 'win32' && child.pid ? child.pid : null;
    if (child.pid) {
      Object.assign(meta, { childPid: child.pid, pgid, childStart: startOf(child.pid) });
      try { writeJson(file('keeper.json'), meta); } catch (_) { /* the first one says it started */ }
    }

    /* Stops the command, once. */
    let stopping = null;
    const stop = (why) => {
      if (stopping) return stopping;
      if (why === 'timeout') result.timedOut = true; else result.stopped = String(why || 'stopped').slice(0, 40);
      stopping = (async () => {
        if (platform === 'win32') {
          if (!exited && child.pid) await taskkill(child.pid);
          return;
        }
        if (!pgid) return;
        killGroup(pgid, 'SIGTERM');
        for (let t = 0; t < lim.TERM_GRACE_MS && groupAlive(pgid); t += lim.GROUP_POLL_MS) await sleep(lim.GROUP_POLL_MS);
        if (groupAlive(pgid)) {
          killGroup(pgid, 'SIGKILL');
          for (let t = 0; t < lim.KILL_GRACE_MS && groupAlive(pgid); t += lim.GROUP_POLL_MS) await sleep(lim.GROUP_POLL_MS);
        }
      })();
      return stopping;
    };

    /* The count of the time it runs, the stop the host asks for and the heartbeat. */
    let last = now(), beatAt = 0, ticker = null;
    const beat = () => {
      beatAt = now();
      try { writeJson(file('beat.json'), { runId: spec.runId, nonce: spec.nonce, at: beatAt, activeMs: result.activeMs, bytes: result.bytes }); } catch (_) { /* the next one */ }
    };
    const tick = () => {
      const t = now();
      result.activeMs += Math.min(lim.TICK_MAX_MS, Math.max(0, t - last));
      last = t;
      if (!exited && !stopping && Number(spec.timeoutMs) > 0 && result.activeMs >= Number(spec.timeoutMs)) stop('timeout');
      const asked = readJson(file('stop.json'));
      if (asked && asked.runId === spec.runId && !stopping) stop(asked.reason);
      if (t - beatAt >= lim.BEAT_MS) beat();
      ticker = timers.setTimeout(tick, lim.TICK_MS);
    };
    beat();
    ticker = timers.setTimeout(tick, lim.TICK_MS);

    await exitP;
    if (spawnError && !child.pid) result.startError = String(spawnError.message || spawnError).slice(0, 200);
    /* What the pipes still hold, for at most DRAIN_MS; then they are let go of. */
    if (child.pid) for (let t = 0; t < lim.DRAIN_MS && !(outEnded && errEnded); t += lim.GROUP_POLL_MS) await sleep(lim.GROUP_POLL_MS);
    for (const s of [child.stdout, child.stderr]) { if (s) { try { s.destroy(); } catch (_) { /* closed */ } } }
    if (stopping) await stopping;
    if (pgid && groupAlive(pgid)) result.leftBehind = true;
    timers.clearTimeout(ticker);
    /* The rest of the output, whole when it fits, else after the line that says how much was left out. */
    if (afterBytes > 0) {
      if (afterBytes > lim.TAIL_CAP) {
        writeLog(Buffer.from(`\n[Agent Tower: ${afterBytes - lim.TAIL_CAP} bytes of output were left out here]\n`, 'utf8'));
        result.truncated = true;
      }
      writeLog(after.bytes());
    }
    if (fd >= 0) { try { fs.closeSync(fd); } catch (_) { /* closed */ } }
    result.activeMs += Math.min(lim.TICK_MAX_MS, Math.max(0, now() - last));
    result.tailB64 = tail.bytes().toString('base64');
    return finish();
  }

  return { run };
}

/* Reads standard input up to `max` bytes within `ms`: the text, or null when it did not come whole. */
function readInput(max = SPEC_MAX, ms = SPEC_WAIT_MS) {
  return new Promise((resolve) => {
    const parts = [];
    let size = 0, done = false;
    const end = (v) => { if (done) return; done = true; clearTimeout(timer); resolve(v); };
    const timer = setTimeout(() => end(null), ms);
    process.stdin.on('data', (b) => { size += b.length; if (size > max) end(null); else parts.push(b); });
    process.stdin.on('end', () => end(Buffer.concat(parts).toString('utf8')));
    process.stdin.on('error', () => end(null));
  });
}

async function main() {
  const dir = process.argv[2];
  if (!dir || !path.isAbsolute(dir)) process.exit(2);
  const text = await readInput();
  let spec = null;
  try { spec = text ? JSON.parse(text) : null; } catch (_) { spec = null; }
  if (!spec || spec.format !== FORMAT || typeof spec.runId !== 'string' || typeof spec.nonce !== 'string') process.exit(3);
  try { process.stdin.destroy(); } catch (_) { /* closed */ }
  try { await createKeeper({ dir, spec }).run(); } catch (_) { process.exit(1); }
  process.exit(0);
}

if (require.main === module) main();

module.exports = { createKeeper, procStart, byteRing, taskkillPath, FORMAT, LOG_CAP, HEAD_CAP, TAIL_CAP, TAIL_KEEP, TICK_MS, TICK_MAX_MS, BEAT_MS, DRAIN_MS, TERM_GRACE_MS, KILL_GRACE_MS };
