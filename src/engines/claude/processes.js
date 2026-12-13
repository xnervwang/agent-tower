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
 * process's start time where the system gives one (Linux), to tell it from a later process with the same pid. A process
 * whose host still runs belongs to that window, which drives it. Only a process whose command line names the
 * conversation counts; where the command line cannot be read (Windows), none does, and the conversation's own record of
 * an open process (sessions.js openElsewhere) decides as before.
 */
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');

const FILE = 'claude-processes.json';
/* How long a window waits for the turn a process of an earlier window is finishing. */
const SETTLE_MS = 15 * 60 * 1000;
const POLL_MS = 500;

const isAlive = (pid) => {
  try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; }
};

/* The process's command line, or '' when it cannot be read here. */
function argsOf(pid, { platform = process.platform, proc = '/proc' } = {}) {
  try {
    if (platform === 'linux') return fs.readFileSync(path.join(proc, String(pid), 'cmdline'), 'utf8').split('\0').join(' ');
    if (platform === 'darwin') return childProcess.execFileSync('ps', ['-o', 'args=', '-p', String(pid)], { encoding: 'utf8', timeout: 2000 });
  } catch (_) { /* gone, or not readable */ }
  return '';
}

/* The process's start time in clock ticks since boot (Linux), or ''. */
function startOf(pid, { platform = process.platform, proc = '/proc' } = {}) {
  if (platform !== 'linux') return '';
  try {
    const stat = fs.readFileSync(path.join(proc, String(pid), 'stat'), 'utf8');
    return stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19] || '';
  } catch (_) { return ''; }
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
  /* Drops the entries of processes that are gone. */
  const live = (list) => list.filter((e) => alive(e.pid) && (!e.start || start(e.pid) === e.start));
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

module.exports = { createProcesses, argsOf, startOf, isAlive, FILE, SETTLE_MS };
