// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Reading other processes' command lines and environments (/proc/<pid>/cmdline, /proc/<pid>/environ) on Linux, away
 * from the thread that asks, with a time limit.
 *
 * Such a read takes the target process's memory map lock for reading, and sleeps in the kernel, using no CPU, for as
 * long as that lock is held for writing or a writer waits for it. That happens while something reads the target's
 * memory in a way that may not let go of the lock, such as a read of /proc/<target>/mem, a debugger's or a core
 * dump's read of a page the target maps from a file system that does not answer (a hung network or FUSE mount), and a
 * thread of the target then maps or unmaps memory: every later reader of its command line, `ps` too, sleeps until the
 * file system answers. A synchronous read on an extension host's or the conversation host's main thread stops that
 * thread with it. An asynchronous one takes a thread of libuv's pool (four by default) for good, and once four are
 * taken every other asynchronous file read of the process waits. A thread stuck so cannot be ended either: a Worker's
 * terminate() does not settle, and process.exit() waits for the worker. A child process can be: SIGKILL ends that
 * sleep.
 *
 * So the scans that read these files (proc-scan-child.js JOBS) run in a child process: Node, or VS Code's program run
 * as Node in an extension host. run(job, args) resolves to { ok: true, value } with the job's answer, or, when the child
 * has not answered within `timeoutMs`, to { ok: false, timedOut: true, stuck } once the child is killed, `stuck` being
 * the pids it was reading; { ok: false, error } when it could not be run. It never rejects. Each caller says what a
 * reading that did not come means for it: none, or the last one it had. One run of a job with the same arguments
 * serves every caller that asks while it runs.
 *
 * A process whose file the child had open when it was killed, while one of the child's threads slept uninterruptibly,
 * is left out of the reads of the runs that follow for `skipMs` (by pid and start time, so that a pid since given to
 * another process is read again), and of the reads this process makes on its own thread (readable()): one stuck
 * process does not keep every later reading from finishing, and once that time is up it is read again.
 *
 * Only this user's processes are read (readable()). A process's /proc folder belongs to its effective user; another
 * user's environment cannot be read anyway, but its command line can, and its read takes the same lock. A process of
 * this user that made itself non-dumpable has a /proc folder owned by root, and is left out with the others.
 */
const childProcess = require('child_process');
const fs = require('fs');
const path = require('path');

/* How long a child has to answer. A scan of 3000 processes takes about 20 ms on an idle machine, and the child's start
   about 50 ms more; this leaves room for a machine that is very busy. */
const TIMEOUT_MS = 5000;
/* How long a process found stuck is left out of the reads. */
const SKIP_MS = 10 * 60000;
/* The most a child may write: the answer of a scan of a few thousand processes is far less. */
const MAX_ANSWER = 64 << 20;
const CHILD = path.join(__dirname, 'proc-scan-child.js');

const ownUid = () => (typeof process.geteuid === 'function' ? process.geteuid() : -1);
const ownerIn = (dir) => { try { return fs.statSync(dir).uid; } catch (_) { return -1; } };

/*
 * Whether the command line and environment of process `pid` in `proc` may be read: it is user `uid`'s (its folder's
 * owner, as `ownerOf(dir)` gives it, a stat of the folder that takes no lock of the process) and it is not one of
 * `skip` (a Set of pids found stuck; null for none). Without `skip`, as in a read on this process's own thread, the
 * processes this process's runner found stuck are left out, each while its pid still has the start time it had then.
 * Where there are no user ids (Windows) every process is.
 */
function readable(proc, pid, { uid = ownUid(), ownerOf = ownerIn, skip } = {}) {
  const n = Number(pid);
  if (skip === undefined ? leftOut(proc, n) : skip && skip.has(n)) return false;
  if (!(uid >= 0)) return true;
  return ownerOf(path.join(proc, String(pid))) === uid;
}

/* Whether the runner of this process found process `pid` in `proc` stuck, and it has not been replaced since: its
   stat line, which takes no lock of the process, is read only for a pid on that list. */
function leftOut(proc, pid) {
  const list = shared ? shared.skipped() : [];
  return list.some((s) => s.pid === pid && String(startOf(proc, pid)) === String(s.start));
}

/* Field 22 of process `pid`'s stat line in `proc`, its start time in clock ticks after boot, or ''. A stat line takes
   no lock of the process's memory. */
function startOf(proc, pid) {
  try {
    const s = fs.readFileSync(path.join(proc, String(pid), 'stat'), 'latin1');
    return s.slice(s.lastIndexOf(')') + 2).split(' ')[19] || '';
  } catch (_) { return ''; }
}

/*
 * The processes child `pid` is stuck reading: when one of its threads sleeps uninterruptibly (state D), each
 * /proc/<n>/cmdline or /proc/<n>/environ it has open, as { pid: n, start }; [] otherwise. Its own stat files and its
 * fd links are read, which take no lock of another process. `procRoot` is where the child's files are read and
 * `procOf` the folder its open files name (both /proc, but the checks give others).
 */
function stuckReads(pid, { procRoot = '/proc', procOf = '/proc' } = {}) {
  const dir = path.join(procRoot, String(pid));
  let asleep = false;
  try {
    for (const t of fs.readdirSync(path.join(dir, 'task'))) {
      let s = '';
      try { s = fs.readFileSync(path.join(dir, 'task', t, 'stat'), 'latin1'); } catch (_) { continue; }
      if (s.charAt(s.lastIndexOf(')') + 2) === 'D') { asleep = true; break; }
    }
  } catch (_) { asleep = false; }
  if (!asleep) return [];
  const out = [];
  const prefix = procOf.endsWith('/') ? procOf : `${procOf}/`;
  let fds = [];
  try { fds = fs.readdirSync(path.join(dir, 'fd')); } catch (_) { fds = []; }
  for (const fd of fds) {
    let to = '';
    try { to = fs.readlinkSync(path.join(dir, 'fd', fd)); } catch (_) { continue; }
    if (!to.startsWith(prefix)) continue;
    const m = /^(\d+)\/(cmdline|environ)$/.exec(to.slice(prefix.length));
    if (m && !out.some((x) => x.pid === Number(m[1]))) out.push({ pid: Number(m[1]), start: startOf(procOf, m[1]) });
  }
  return out;
}

/*
 * deps, all optional: spawn (child_process.spawn), execPath and electron (the program to run and whether it is
 * VS Code's, which then needs ELECTRON_RUN_AS_NODE=1), script (the child's file), timeoutMs, skipMs, now, timers
 * ({ setTimeout, clearTimeout }), stuck(childPid) (stuckReads()), log(line).
 */
function createRunner(deps = {}) {
  const spawn = deps.spawn || childProcess.spawn;
  const execPath = deps.execPath || process.execPath;
  const electron = deps.electron === undefined ? !!process.versions.electron : !!deps.electron;
  const script = deps.script || CHILD;
  const timeoutMs = deps.timeoutMs > 0 ? deps.timeoutMs : TIMEOUT_MS;
  const skipMs = deps.skipMs > 0 ? deps.skipMs : SKIP_MS;
  const now = typeof deps.now === 'function' ? deps.now : Date.now;
  const timers = deps.timers || {};
  const setTimer = timers.setTimeout || setTimeout;
  const clearTimer = timers.clearTimeout || clearTimeout;
  const stuck = typeof deps.stuck === 'function' ? deps.stuck : (p) => stuckReads(p);
  const log = typeof deps.log === 'function' ? deps.log : () => {};
  /* `${pid}:${start}` -> when it may be read again. */
  const skipped = new Map();
  const running = new Map();

  const skipList = () => {
    const t = now();
    for (const [k, until] of [...skipped]) if (until <= t) skipped.delete(k);
    return [...skipped.keys()].map((k) => { const [pid, start] = k.split(':'); return { pid: Number(pid), start }; });
  };

  function once(job, args) {
    return new Promise((resolve) => {
      let child = null;
      let timer = null;
      let out = '';
      let done = false;
      const finish = (r) => {
        if (done) return;
        done = true;
        if (timer) clearTimer(timer);
        resolve(r);
      };
      try {
        child = spawn(execPath, [script], { env: electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
      } catch (e) { finish({ ok: false, error: String((e && e.message) || e) }); return; }
      timer = setTimer(() => {
        let found = [];
        try { found = child.pid ? stuck(child.pid) : []; } catch (_) { found = []; }
        for (const s of found) skipped.set(`${s.pid}:${s.start}`, now() + skipMs);
        try { child.kill('SIGKILL'); } catch (_) { /* gone meanwhile */ }
        try { log(`reading the processes (${job}) did not finish in ${timeoutMs} ms${found.length ? `: stuck on process ${found.map((s) => s.pid).join(', ')}, left out for ${Math.round(skipMs / 60000)} min` : ''}`); } catch (_) { /* not logged */ }
        finish({ ok: false, timedOut: true, stuck: found.map((s) => s.pid) });
      }, timeoutMs);
      if (timer && typeof timer.unref === 'function') timer.unref();
      child.on('error', (e) => finish({ ok: false, error: String((e && e.message) || e) }));
      if (child.stdout) {
        child.stdout.setEncoding('utf8');
        child.stdout.on('data', (d) => {
          out += d;
          if (out.length > MAX_ANSWER) { try { child.kill('SIGKILL'); } catch (_) { /* gone */ } finish({ ok: false, error: 'the answer was too long' }); }
        });
      }
      child.on('close', (code, signal) => {
        if (done) return;
        let v = null;
        try { v = JSON.parse(out); } catch (_) { v = null; }
        if (v && v.ok === true) finish({ ok: true, value: v.value });
        else finish({ ok: false, error: (v && v.error) || `the reader ended with ${signal || code}` });
      });
      if (child.stdin) {
        child.stdin.on('error', () => { /* it ended before reading its job */ });
        child.stdin.end(JSON.stringify({ job, args, skip: skipList() }));
      }
    });
  }

  return {
    run(job, args = {}) {
      const key = `${job}\0${JSON.stringify(args)}`;
      if (running.has(key)) return running.get(key);
      const p = once(job, args).finally(() => running.delete(key));
      running.set(key, p);
      return p;
    },
    /* The processes left out now, as [{ pid, start }]. */
    skipped: () => skipList(),
  };
}

let shared = null;
/* The runner of this process: every scan in it shares the list of processes found stuck. */
const runner = () => shared || (shared = createRunner());

module.exports = { createRunner, runner, readable, stuckReads, startOf, ownUid, TIMEOUT_MS, SKIP_MS };
