// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The claude processes the engine started, kept in a file of its storage folder so that the next extension host knows
 * them. A conversation does not stop with its window: when the extension host goes away (a window reloads or closes, a
 * remote connection drops), the claude process goes on with the turn it is in and exits at its end, its input being
 * closed. A window that opens the conversation meanwhile does not start a second process on it: settle() waits for that
 * one to finish, and the conversation goes on in a process of the new window after it.
 *
 * An entry is { pid, sessionId, host, start }: `host` is the pid of the extension host that started it, `start` the
 * process's start time where the system gives one (Linux, macOS: startOf), to tell it from a later process with the
 * same pid. A process whose host still runs belongs to that window, which drives it. Only a process whose command line
 * names the conversation counts; where the command line cannot be read (Windows), none does, and the conversation's own
 * record of an open process (sessions.js openElsewhere) decides as before.
 */
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');

const FILE = 'claude-processes.json';
/* How long a window waits for the turn a process of an earlier window is finishing. */
const SETTLE_MS = 15 * 60 * 1000;
const POLL_MS = 500;
/* ps gives a start time in whole seconds; a time kept to the millisecond is the same process within this many. */
const START_SLACK_S = 2;
/* ps -o lstart in the C locale: "Sun Dec 13 21:25:44 2026". */
const LSTART = /^\s*[A-Za-z]{3}\s+([A-Za-z]{3})\s+(\d{1,2})\s+(\d{1,2}):(\d{2}):(\d{2})\s+(\d{4})\s*$/;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const isAlive = (pid) => {
  try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; }
};

const ps = (args) => childProcess.execFileSync('ps', args, { encoding: 'utf8', timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' } });

/* The process's command line, or '' when it cannot be read here. `exec` runs ps (for the checks). */
function argsOf(pid, { platform = process.platform, proc = '/proc', exec = ps } = {}) {
  try {
    if (platform === 'linux') return fs.readFileSync(path.join(proc, String(pid), 'cmdline'), 'utf8').split('\0').join(' ');
    if (platform === 'darwin') return String(exec(['-o', 'args=', '-p', String(pid)]));
  } catch (_) { /* gone, or not readable */ }
  return '';
}

/*
 * The process's start time, or '' where it cannot be read: on Linux in clock ticks since boot, from /proc, as Claude
 * Code's procStart is; on macOS in seconds since the epoch, from ps (in UTC and the C locale, so that every window
 * reads the same). Windows gives none here. `exec` runs ps (for the checks).
 */
function startOf(pid, { platform = process.platform, proc = '/proc', exec = ps } = {}) {
  try {
    if (platform === 'linux') {
      const stat = fs.readFileSync(path.join(proc, String(pid), 'stat'), 'utf8');
      return stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19] || '';
    }
    if (platform === 'darwin') {
      const m = LSTART.exec(String(exec(['-o', 'lstart=', '-p', String(pid)])));
      const month = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
      return month < 0 ? '' : String(Date.UTC(Number(m[6]), month, Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5])) / 1000);
    }
  } catch (_) { /* gone, or not readable */ }
  return '';
}

/* A time in seconds since the epoch from one given in seconds or milliseconds since it, or null. */
function epochSeconds(v) {
  if (!/^\d+(?:\.\d+)?$/.test(String(v).trim())) return null;
  const n = Number(v);
  if (n >= 1e9 && n < 1e10) return n;
  if (n >= 1e12 && n < 1e13) return n / 1000;
  return null;
}

/*
 * Whether `now`, a start time startOf() read, and `kept`, one Claude Code kept as procStart, are those of the same
 * process: true, false, or null when that cannot be told (either is missing, or they are in forms that cannot be
 * compared). Times in the same form are the same or not: on Linux both are clock ticks since boot. On macOS startOf()
 * gives seconds since the epoch, and Claude Code's form there has not been seen: a `kept` in seconds or milliseconds
 * since the epoch is compared to within START_SLACK_S, and one in any other form tells nothing, so that the pid decides
 * as it did before macOS had a start time here.
 */
function sameStart(now, kept, platform = process.platform) {
  if (now === undefined || now === null || now === '' || kept === undefined || kept === null || kept === '') return null;
  if (String(now) === String(kept)) return true;
  if (platform === 'darwin') {
    const a = epochSeconds(now), b = epochSeconds(kept);
    if (a !== null && b !== null) return Math.abs(a - b) <= START_SLACK_S;
    if (a !== null || b !== null) return null;
  }
  return false;
}

/*
 * dir: the engine's storage folder; without one nothing is kept. host: this extension host's pid. The rest are for
 * the checks.
 */
function createProcesses({ dir = '', host = process.pid, log = () => {}, alive = isAlive, args = argsOf, start = startOf,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)), settleMs = SETTLE_MS, pollMs = POLL_MS } = {}) {
  const file = dir ? path.join(dir, FILE) : '';
  const read = () => {
    if (!file) return [];
    try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(d) ? d.filter((e) => e && Number.isInteger(e.pid)) : []; } catch (_) { return []; }
  };
  const write = (list) => {
    if (!file) return;
    try {
      fs.mkdirSync(dir, { recursive: true });
      const part = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(part, JSON.stringify(list));
      fs.renameSync(part, file);
    } catch (e) { log(`the claude processes could not be kept: ${e.message}`); }
  };
  /* Drops the entries of processes that are gone: not running, or running with another start time, which is a later
     process given the same pid. A start time that cannot be read now (ps did not answer) leaves the pid to decide. */
  const live = (list) => list.filter((e) => {
    if (!alive(e.pid)) return false;
    const now = e.start ? start(e.pid) : '';
    return !now || now === e.start;
  });
  /* The live processes of `sessionId` that no running window drives: their extension host is gone. */
  const left = (sessionId) => live(read()).filter((e) => e.sessionId === sessionId && e.host !== host && !alive(e.host)
    && args(e.pid).includes(sessionId));
  return {
    started(pid, sessionId) {
      if (!file || !Number.isInteger(pid) || !sessionId) return;
      write(live(read()).filter((e) => e.pid !== pid).concat({ pid, sessionId: String(sessionId), host, start: start(pid) }));
    },
    ended(pid) {
      if (!file) return;
      const list = read();
      if (list.some((e) => e.pid === pid)) write(live(list).filter((e) => e.pid !== pid));
    },
    /* The pids of the processes an earlier window left finishing a turn of `sessionId`. */
    left: (sessionId) => (file && sessionId ? left(sessionId).map((e) => e.pid) : []),
    /*
     * Waits until no process an earlier window left runs `sessionId`, for at most settleMs. `waiting(pids)` hears once
     * that there is one to wait for. Resolves to the pids still running then, [] when none.
     */
    async settle(sessionId, { waiting = () => {} } = {}) {
      if (!file || !sessionId) return [];
      let pids = left(sessionId).map((e) => e.pid);
      if (!pids.length) return [];
      log(`conversation ${sessionId} is finishing a turn in claude process ${pids.join(', ')}, which an earlier window started; waiting for it`);
      try { waiting(pids); } catch (_) { /* heard */ }
      const end = Date.now() + settleMs;
      while (pids.length && Date.now() < end) {
        await sleep(pollMs);
        pids = pids.filter((p) => alive(p));
      }
      write(live(read()));
      return pids;
    },
  };
}

module.exports = { createProcesses, argsOf, startOf, sameStart, isAlive, FILE, SETTLE_MS, START_SLACK_S };
