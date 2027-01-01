// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two guards for the chat tests, so that a test that cannot go on fails and says what it was waiting for, rather than
 * keeping its process, and the run waiting for that process, there for good:
 *
 *   within(promise, ms, what, { unref, linger })
 *       the promise's value, or an Error after `ms` that names `what`, the thing waited for. For the awaits a check makes
 *       outside its own until(): one that never settles fails the check in `ms`, with the reason in its error. With
 *       `unref` the time limit does not keep the process alive by itself (for a wait a caller may leave behind). What
 *       the wait was for can still keep the process alive once the check has failed (a child process, a timer, a
 *       server), and then the file never ends: LINGER_MS after a wait ran out of time, a process still running writes
 *       to standard error what keeps it alive and exits with status 1. AT_TEST_LINGER_MS sets another LINGER_MS.
 *       `linger: false` leaves that out, for a process that goes on after a wait that ran out of time, as a window test
 *       does with its next step (test/vscode/steps/supervisor-panel.js); its runner has a time limit of its own.
 *   watch()
 *       once per process: a thread of its own looks every second at whether this process's main thread ran in the last
 *       WATCH_MS. A main thread stuck in a synchronous call (a read that does not return, a wait with no end) runs no
 *       timer and no promise, so within() cannot end its check, and the process does not even collect its children,
 *       which stay as zombies. After WATCH_MS the thread writes to standard error what the main thread is stuck in, as
 *       Linux's /proc gives it (the system call, and the file or path it is on), and what the process's other threads
 *       are in, and ends the process with SIGKILL.
 *       AT_TEST_WATCH_MS sets another WATCH_MS (the guard's own checks use a short one). On Windows a process that has
 *       started a worker thread does not end while an fs.watch, even an unref'd one, stays open on a folder that was
 *       removed before the event loop turned: a test closes what watches a folder before it removes the folder.
 *
 * WAIT_MS, the limit the chat tests give such an await, LINGER_MS and WATCH_MS are many times what those waits take:
 * alone each takes under two seconds, and a whole test file under five; with 144 test files running at once on a
 * machine of 32 CPUs, 64 busy loops beside them and the tests at nice 15, the slowest whole file took about a minute,
 * and under two minutes with three thousand more processes on the machine, which the chat pages' scans of every process
 * read one by one. LINGER_MS leaves the tests after the one that ran out of time that long to end. The main thread waits synchronously
 * for 35 s at most (src/supervisors/lock.js WAIT_MS), well inside WATCH_MS.
 */
const WAIT_MS = 90000;
const LINGER_MS = 90000;
const WATCH_MS = 120000;
const envMs = (name, dflt) => (Number(process.env[name]) > 0 ? Number(process.env[name]) : dflt);
/* A time in seconds, with its tenths under ten. */
const secs = (ms) => `${ms >= 10000 ? Math.round(ms / 1000) : Math.round(ms / 100) / 10} s`;

/* Once a wait ran out of time: a timer that does not keep the process alive, and ends it if it is still there. */
let ending = null;
function endLater() {
  if (ending) return;
  const ms = envMs('AT_TEST_LINGER_MS', LINGER_MS);
  ending = setTimeout(() => {
    const kept = {};
    for (const r of process.getActiveResourcesInfo ? process.getActiveResourcesInfo() : []) kept[r] = (kept[r] || 0) + 1;
    const list = Object.entries(kept).map(([r, n]) => (n > 1 ? `${r} x${n}` : r)).join(', ') || 'nothing it lists';
    try { require('fs').writeSync(2, `\nhang-guard: a wait in this test file ran out of time ${secs(ms)} ago and the process still runs, kept alive by ${list}. Ending it.\n`); } catch (_) { /* no stderr */ }
    process.exit(1);
  }, ms);
  ending.unref();
}

function within(promise, ms, what, { unref = false, linger = true } = {}) {
  let timer = null;
  const late = new Promise((resolve, reject) => {
    timer = setTimeout(() => { if (linger) endLater(); reject(new Error(`${what}: still waiting after ${secs(ms)}`)); }, ms);
    if (unref && timer && typeof timer.unref === 'function') timer.unref();
  });
  return Promise.race([Promise.resolve(promise), late]).finally(() => clearTimeout(timer));
}

/* The watching thread: `beat` holds the seconds after `t0` at which the main thread last ran, `quiet` the most it may
   stay still. Linux system call numbers by architecture, those whose first argument is a file descriptor, and those
   with a path at their first or second argument. */
const WATCHER = `
const fs = require('fs');
const { workerData } = require('worker_threads');
const { beat, t0, quiet, pid } = workerData;
const nap = new Int32Array(new SharedArrayBuffer(4));
const CALLS = {
  x64: { 0: 'read', 1: 'write', 2: 'open', 4: 'stat', 6: 'lstat', 7: 'poll', 17: 'pread64', 18: 'pwrite64', 35: 'nanosleep',
    61: 'wait4', 89: 'readlink', 202: 'futex', 232: 'epoll_wait', 257: 'openat', 262: 'newfstatat', 267: 'readlinkat',
    271: 'ppoll', 281: 'epoll_pwait' },
  arm64: { 22: 'epoll_pwait', 56: 'openat', 63: 'read', 64: 'write', 67: 'pread64', 68: 'pwrite64', 73: 'ppoll', 78: 'readlinkat',
    79: 'newfstatat', 98: 'futex', 101: 'nanosleep', 260: 'wait4' },
};
const ON_FD = new Set(['read', 'write', 'pread64', 'pwrite64']);
const PATH_AT = { open: 1, stat: 1, lstat: 1, readlink: 1, openat: 2, newfstatat: 2, readlinkat: 2 };
const read = (f) => { try { return fs.readFileSync(f, 'utf8').trim(); } catch (_) { return ''; } };
/* The string at address \`at\` of this process's memory, or ''. */
function stringAt(at) {
  let fd = null;
  try {
    fd = fs.openSync('/proc/' + pid + '/mem', 'r');
    const buf = Buffer.alloc(4096);
    const n = fs.readSync(fd, buf, 0, buf.length, at);
    const end = buf.indexOf(0);
    return buf.subarray(0, end >= 0 && end < n ? end : n).toString('utf8');
  } catch (_) { return ''; } finally { if (fd !== null) try { fs.closeSync(fd); } catch (_) {} }
}
/* What the main thread is in, as /proc gives it on Linux. */
function stuckIn() {
  const task = '/proc/' + pid + '/task/' + pid;
  const words = read(task + '/syscall').split(' ');
  const stat = read(task + '/stat');
  const state = stat ? stat.slice(stat.lastIndexOf(')') + 2).split(' ')[0] : '';
  if (!words[0]) return 'a call /proc does not show';
  if (words[0] === 'running') return 'no system call: it is running JavaScript or native code that does not return' + (state ? ' (state ' + state + ')' : '');
  const name = (CALLS[process.arch] || {})[Number(words[0])] || 'system call ' + words[0];
  let on = '';
  if (ON_FD.has(name)) {
    const fd = Number(BigInt(words[1] || '0x0'));
    let file = '';
    try { file = fs.readlinkSync('/proc/' + pid + '/fd/' + fd); } catch (_) { file = 'a descriptor that is gone'; }
    on = ' on ' + file + ' (fd ' + fd + ')';
  } else if (PATH_AT[name]) {
    const p = stringAt(BigInt(words[PATH_AT[name]] || '0x0'));
    if (p) on = ' on ' + p;
  }
  const wchan = read(task + '/wchan');
  return name + on + (state ? ', state ' + state : '') + (wchan && wchan !== '0' ? ', waiting in ' + wchan : '');
}
/* The process's other threads, this one among them, each by its name and the call it is in, those alike counted
   together: what the main thread may be waiting for. */
function others() {
  let tids = [];
  try { tids = fs.readdirSync('/proc/' + pid + '/task').filter((t) => Number(t) !== pid); } catch (_) { return ''; }
  const count = new Map();
  for (const t of tids) {
    const d = '/proc/' + pid + '/task/' + t;
    const stat = read(d + '/stat');
    const word = read(d + '/syscall').split(' ')[0];
    const call = !word ? '?' : word === 'running' ? 'running' : (CALLS[process.arch] || {})[Number(word)] || 'system call ' + word;
    const k = read(d + '/comm') + ' in ' + call + (stat ? ' (state ' + stat.slice(stat.lastIndexOf(')') + 2).split(' ')[0] + ')' : '');
    count.set(k, (count.get(k) || 0) + 1);
  }
  return [...count].map(([k, n]) => (n > 1 ? n + ' x ' : '') + k).join(', ');
}
for (;;) {
  Atomics.wait(nap, 0, 0, 1000);
  const still = Math.floor((Date.now() - t0) / 1000) - Atomics.load(beat, 0);
  if (still * 1000 < quiet) continue;
  const rest = process.platform === 'linux' ? others() : '';
  const where = (process.platform === 'linux' ? stuckIn() : 'a call this system does not show') + (rest ? '; its other threads: ' + rest : '');
  try { fs.writeSync(2, '\\nhang-guard: the main thread of test process ' + pid + ' has not run for ' + still + ' s, so it is stuck in a synchronous call: ' + where + '. Ending the process.\\n'); } catch (_) {}
  process.kill(pid, 'SIGKILL');
}
`;

/* The main thread never waits for the watching thread: new Worker() returns before the thread runs, and a thread that
   could not be made (node throws ERR_WORKER_INIT_FAILED then) or that fails later leaves the tests to go on without the
   guard, which says so on standard error. As the process ends node waits for the thread to end, as for any Worker. */
let watching = null;
function watch() {
  if (watching) return watching;
  const { Worker } = require('worker_threads');
  const quiet = envMs('AT_TEST_WATCH_MS', WATCH_MS);
  const t0 = Date.now();
  const beat = new Int32Array(new SharedArrayBuffer(4));
  const tick = setInterval(() => Atomics.store(beat, 0, Math.floor((Date.now() - t0) / 1000)), 1000);
  tick.unref();
  const unwatched = (e) => {
    clearInterval(tick);
    try { require('fs').writeSync(2, `\nhang-guard: the thread that watches this process's main thread ${e && e.code ? `failed (${e.code})` : 'failed'}: ${e && e.message}; the tests go on without it.\n`); } catch (_) { /* no stderr */ }
  };
  let worker = null;
  try {
    worker = new Worker(WATCHER, { eval: true, workerData: { beat, t0, quiet, pid: process.pid } });
    worker.unref();
    worker.on('error', unwatched);
  } catch (e) {
    unwatched(e);
  }
  watching = { quiet, worker };
  return watching;
}

module.exports = { within, watch, WAIT_MS, LINGER_MS, WATCH_MS };
