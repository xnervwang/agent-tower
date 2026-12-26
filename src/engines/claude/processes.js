// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The claude processes the engine started, kept in a file of its folder for the machine so that the next extension host
 * knows them. A conversation does not stop with its window: when the extension host goes away (a window reloads or
 * closes, a remote connection drops), the claude process goes on with the turn it is in and exits at its end, its input
 * being closed. A window that opens the conversation meanwhile does not start a second process on it: settle() waits
 * for that one to finish, and the conversation goes on in a process of the new window after it.
 *
 * An entry is { pid, sessionId, host, start, domain, at, letGo? }: `host` is the pid of the extension host that started
 * it, or of the conversation host (src/agent-host/host.js) when the engine runs there, `start` the process's start time
 * where the system gives one (Linux, macOS: startOf), to tell it from a later process with the same pid. A process
 * whose host still runs belongs to that window, which drives it, unless `letGo` is set: the conversation that started
 * it let go of it with a turn running (conversation.js dispose(), letGo()), and it finishes that turn by itself, as one
 * whose host is gone does. driverOf() names what drives a process, the conversation host among them (`background()`,
 * the pids of this machine's, tower-host.js). Only a process whose command line names the conversation counts. Windows
 * has no file with the command line: there it comes from a
 * PowerShell run (winprocs.js), started only when an entry is in question, so that left() gives what the last run said
 * and settle() waits for a run; when PowerShell does not answer, no process counts, and the conversation's own record of
 * an open process (sessions.js openElsewhere) decides as before.
 *
 * `domain` is the machine and pid namespace whose pids the entry's are (machine.js pidDomain), `at` when it was
 * written: machines sharing a home share this file. Only this machine's entries, and those written before entries had a
 * domain, are checked here; another machine's are kept as they are, up to FOREIGN_MS after they were written.
 *
 * The `claude --bg` sessions the conversations started are kept the same way, in a file of their own (createLaunches),
 * and runningJob() says whether one's work goes on.
 *
 * A program the conversation host started runs in a runner (src/agent-host/runner.js), which holds its input. One that
 * host left running for the next host, which no host took on, goes on after its turn waiting for input that never
 * comes: inputHeld() tells it from one whose input closed, which ends with its turn.
 */
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');
const { writeAtomic } = require('../../files');
const { pidDomain, isLocal } = require('./machine');
const { windowsTable } = require('./winprocs');

const FILE = 'claude-processes.json';
/* How long a window waits for the turn a process of an earlier window is finishing. */
const SETTLE_MS = 15 * 60 * 1000;
const POLL_MS = 500;
/* How long another machine's entry is kept without that machine writing the file again. */
const FOREIGN_MS = 30 * 24 * 3600 * 1000;
/* ps gives a start time in whole seconds; a time kept to the millisecond is the same process within this many. */
const START_SLACK_S = 2;
/* ps -o lstart in the C locale: "Sun Dec 13 21:25:44 2026". */
const LSTART = /^\s*[A-Za-z]{3}\s+([A-Za-z]{3})\s+(\d{1,2})\s+(\d{1,2}):(\d{2}):(\d{2})\s+(\d{4})\s*$/;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const isAlive = (pid) => {
  try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; }
};

const ps = (args) => childProcess.execFileSync('ps', args, { encoding: 'utf8', timeout: 2000, maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'],
  env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' } });

/* The fields of /proc/<pid>/stat after the command name: the state first, the parent's pid second, the start time 20th.
   Throws when the file cannot be read. */
function statFields(pid, proc) {
  const stat = fs.readFileSync(path.join(proc, String(pid), 'stat'), 'utf8');
  return stat.slice(stat.lastIndexOf(')') + 2).split(' ');
}

/* A start time as ps gives it with -o lstart, in seconds since the epoch, or ''. */
function lstartSeconds(text) {
  const m = LSTART.exec(String(text));
  const month = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
  return month < 0 ? '' : String(Date.UTC(Number(m[6]), month, Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5])) / 1000);
}

/* The process's command line, or '' when it cannot be read here at once (on Windows, see winprocs.js), or is another
   user's on Linux (`uid`, `ownerOf` and `skip` are src/proc-scan.js readable()'s). `exec` runs ps (for the checks). */
function argsOf(pid, { platform = process.platform, proc = '/proc', exec = ps, uid, ownerOf, skip } = {}) {
  try {
    if (platform === 'linux') return !require('../../proc-scan').readable(proc, pid, { uid, ownerOf, skip }) ? '' : fs.readFileSync(path.join(proc, String(pid), 'cmdline'), 'utf8').split('\0').join(' ');
    if (platform === 'darwin') return String(exec(['-o', 'args=', '-p', String(pid)]));
  } catch (_) { /* gone, or not readable */ }
  return '';
}

/* The process's parent, or 0 where it cannot be read: from /proc on Linux, from ps on macOS; Windows gives none. */
function parentOf(pid, { platform = process.platform, proc = '/proc', exec = ps } = {}) {
  try {
    if (platform === 'linux') return Number(statFields(pid, proc)[1]) || 0;
    if (platform === 'darwin') return Number(String(exec(['-o', 'ppid=', '-p', String(pid)])).trim()) || 0;
  } catch (_) { /* gone, or not readable */ }
  return 0;
}

/* Whether `pid` is one of `pids` or descends from one of them, looked up at most DEPTH parents up: the program a
   launcher starts, such as a wrapper script's claude, is a child of the process the engine started. */
function descendsFrom(pid, pids, { parent = parentOf, depth = 8 } = {}) {
  if (!pids.length) return false;
  let p = pid;
  for (let i = 0; i <= depth && p > 1; i++) {
    if (pids.includes(p)) return true;
    p = parent(p);
  }
  return false;
}

/*
 * The process's start time, or '' where it cannot be read: on Linux in clock ticks since boot, from /proc, as Claude
 * Code's procStart is; on macOS in seconds since the epoch, from ps (in UTC and the C locale, so that every window
 * reads the same). Windows gives none here. `exec` runs ps (for the checks).
 */
function startOf(pid, { platform = process.platform, proc = '/proc', exec = ps } = {}) {
  try {
    if (platform === 'linux') return statFields(pid, proc)[19] || '';
    if (platform === 'darwin') return lstartSeconds(exec(['-o', 'lstart=', '-p', String(pid)]));
  } catch (_) { /* gone, or not readable */ }
  return '';
}

/* Every process's { start, parent } as one ps run on macOS gives them, start as startOf() gives it: a Map by pid, or
   null when ps gives none. */
const EVERY_LINE = /^\s*(\d+)\s+(\d+)\s+(\S.*?)\s*$/;
function everyProcess(exec = ps) {
  let text = '';
  try { text = String(exec(['-axo', 'pid=,ppid=,lstart='])); } catch (_) { return null; }
  const out = new Map();
  for (const l of text.split('\n')) {
    const m = EVERY_LINE.exec(l);
    if (m) out.set(Number(m[1]), { start: lstartSeconds(m[3]), parent: Number(m[2]) || 0 });
  }
  return out.size ? out : null;
}

/*
 * The start times, parents and command lines of processes, each read once: what startOf(), parentOf() and argsOf()
 * give, for code that asks about the same processes many times over, as a session list does (the processes file, each
 * row's places and processes). On Linux one read of /proc/<pid>/stat gives both the start time and the parent. On
 * macOS, where each answer is a run of ps, the first one asked for runs ps once for every process; a pid that run did
 * not list is asked about alone when it runs (it started since) and is gone otherwise, and when that run gives nothing
 * each pid is asked about alone. A snapshot is for one pass and is dropped after it: a process that ends, or a pid that
 * a later process is given, is seen by the next snapshot. `alive` says whether a process runs.
 */
function processSnapshot({ platform = process.platform, proc = '/proc', exec = ps, alive = isAlive } = {}) {
  /* By pid: { start, parent } where one read gives both, null where each is asked for alone. */
  const both = new Map();
  let every;
  const bothOf = (pid) => {
    if (both.has(pid)) return both.get(pid);
    let b = null;
    if (platform === 'linux') {
      try { const f = statFields(pid, proc); b = { start: f[19] || '', parent: Number(f[1]) || 0 }; } catch (_) { b = { start: '', parent: 0 }; }
    } else if (platform === 'darwin') {
      if (every === undefined) every = everyProcess(exec);
      if (every) b = every.get(pid) || (alive(pid) ? null : { start: '', parent: 0 });
    }
    both.set(pid, b);
    return b;
  };
  const startOfPid = readOnce((pid) => { const b = bothOf(pid); return b ? b.start : startOf(pid, { platform, proc, exec }); });
  const parentOfPid = readOnce((pid) => { const b = bothOf(pid); return b ? b.parent : parentOf(pid, { platform, proc, exec }); });
  return {
    startOf: startOfPid,
    parentOf: parentOfPid,
    argsOf: readOnce((pid) => argsOf(pid, { platform, proc, exec })),
    descendsFrom: (pid, pids, o = {}) => descendsFrom(pid, pids, { ...o, parent: parentOfPid }),
  };
}

/* What the file descriptor `fd` of process `pid` is on Linux ('pipe:[<inode>]', a path, ...), or ''. */
function fdOf(pid, fd, proc) {
  try { return fs.readlinkSync(path.join(proc, String(pid), 'fd', String(fd))); } catch (_) { return ''; }
}
/* Whether process `pid` holds `what` among its file descriptors on Linux: true, false, or null when they cannot be read. */
function holds(pid, what, proc) {
  let names;
  try { names = fs.readdirSync(path.join(proc, String(pid), 'fd')); } catch (_) { return null; }
  return names.some((n) => fdOf(pid, n, proc) === what);
}
/* A runner's command line (src/agent-host/runner.js): Node running a file named runner.js. */
const RUNNER_ARGS = /(^|[\\/\s])runner\.js(\s|$)/;

/*
 * Whether the standard input of process `pid` is still held open by the runner the conversation host started it in
 * (src/agent-host/runner.js): its parent runs, its command line is a runner's, and on Linux, where both can be read, it
 * holds the other end of the pipe that is the process's standard input. A program left so goes on after its turn
 * waiting for input, rather than ending as one whose input closed does, and only a host connected to that runner can
 * write to it or read what it says. False where none of this holds or it cannot be read (Windows gives no parent here).
 * `parent`, `args` and `alive` are for the checks.
 */
function inputHeld(pid, { platform = process.platform, proc = '/proc', exec = ps, parent = null, args = null, alive = isAlive } = {}) {
  if (!Number.isInteger(pid) || pid <= 1 || platform === 'win32') return false;
  const pp = parent ? parent(pid) : parentOf(pid, { platform, proc, exec });
  if (!(pp > 1) || !alive(pp)) return false;
  if (!RUNNER_ARGS.test(args ? args(pp) : argsOf(pp, { platform, proc, exec }))) return false;
  if (platform === 'linux') {
    const input = fdOf(pid, 0, proc);
    if (/^pipe:\[\d+\]$/.test(input)) { const h = holds(pp, input, proc); if (h !== null) return h; }
  }
  return true;
}

/* `read(pid)`, called once for each pid: later calls give what the first gave. */
function readOnce(read) {
  const kept = new Map();
  return (pid) => {
    if (!kept.has(pid)) kept.set(pid, read(pid));
    return kept.get(pid);
  };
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
 * gives seconds since the epoch and Claude Code keeps ps's lstart in UTC, which only left-running.js startsMatch()
 * reads; here a `kept` in seconds or milliseconds since the epoch is compared to within START_SLACK_S, and one in any
 * other form tells nothing, so that the pid decides.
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

/* How many parents up from a process its launcher's entry is looked for (descendsFrom's depth). */
const LAUNCHER_DEPTH = 8;

/*
 * dir: the engine's folder; without one nothing is kept. host: this extension host's pid. table: on Windows,
 * where the command lines come from (winprocs.js; null elsewhere). background: the pids of this machine's conversation
 * host, as a Set or a list (tower-host.js pids()); none by default. The rest are for the checks: `args` replaces the
 * reading of command lines on every system, `domain` the machine's pid domain, `now` the clock, `parent` the reading of
 * a process's parent.
 */
function createProcesses({ dir = '', host = process.pid, log = () => {}, alive = isAlive, args, start = startOf,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)), settleMs = SETTLE_MS, pollMs = POLL_MS, platform = process.platform,
  table = platform === 'win32' && !args ? windowsTable() : null, domain = pidDomain(), now = Date.now, background = () => [],
  parent = null } = {}) {
  const parentNow = parent || ((pid) => parentOf(pid, { platform }));
  const file = dir ? path.join(dir, FILE) : '';
  /* The command line of a process, as far as it is known now. */
  const argsNow = args || (table ? (pid) => { const i = table.peek(pid); return i ? i.args : ''; } : (pid) => argsOf(pid, { platform }));
  const local = (e) => isLocal(e.domain, domain);
  const read = () => {
    if (!file) return [];
    try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(d) ? d.filter((e) => e && Number.isInteger(e.pid)) : []; } catch (_) { return []; }
  };
  const write = (list) => {
    if (!file) return;
    try {
      fs.mkdirSync(dir, { recursive: true });
      /* Through a temporary file whose name has a random part: machines sharing the folder can have the same pids. */
      writeAtomic(file, JSON.stringify(list));
    } catch (e) { log(`the claude processes could not be kept: ${e.message}`); }
  };
  /* Drops the entries of processes that are gone: not running, or running with another start time, which is a later
     process given the same pid. A start time that cannot be read now (ps did not answer) leaves the pid to decide.
     Another machine's entries are not checked here: they stay until FOREIGN_MS after they were written. On Windows, a
     process the last PowerShell run did not find, or found with a command line that does not name the conversation,
     is gone as well: its pid alone would keep the entry while an unrelated process has that number. */
  const live = (list, startOfPid = start) => list.filter((e) => {
    if (!local(e)) return !(Number.isFinite(e.at) && now() - e.at > FOREIGN_MS);
    if (!alive(e.pid)) return false;
    if (table) { const i = table.peek(e.pid); if (i === null || (i && !i.args.includes(String(e.sessionId)))) return false; }
    const at = e.start ? startOfPid(e.pid) : '';
    return !at || at === e.start;
  });
  /* Writes the file again when entries of it are gone. */
  const prune = () => { const l = read(), k = live(l); if (k.length !== l.length) write(k); };
  /* Whether nothing drives the process of entry `e` any more: its host let go of it, or is gone. */
  const free = (e) => e.letGo === true || !alive(e.host);
  /* Of `list`, live() entries: this machine's live processes of `sessionId` that no running window drives (their
     extension host is gone, or let go of them), and those of them whose command line, as `argsOfPid` reads it, names
     the conversation. */
  const candidatesIn = (list, sessionId) => list.filter((e) => local(e) && e.sessionId === sessionId && e.host !== host && free(e));
  const leftIn = (list, sessionId, argsOfPid = argsNow) => candidatesIn(list, sessionId).filter((e) => argsOfPid(e.pid).includes(sessionId));
  const candidates = (sessionId) => candidatesIn(live(read()), sessionId);
  const left = (sessionId) => leftIn(live(read()), sessionId);
  /* On Windows, the command lines of `list`'s processes, asked for where the table has no fresh answer about them. */
  const ask = (list) => (table && list.length ? Promise.resolve().then(() => table.fetch(list.map((e) => e.pid))).catch(() => false) : Promise.resolve(true));
  /* On Windows, asks about candidates `c` for the next call when the last PowerShell run told nothing of one of them. */
  const askAhead = (c) => { if (c.some((e) => table.peek(e.pid) === undefined)) ask(c).then(prune, () => {}); };
  const leftAllIn = (list, argsOfPid = argsNow) => {
    const out = new Map();
    for (const e of list) {
      if (!local(e) || e.host === host || !free(e) || !argsOfPid(e.pid).includes(String(e.sessionId))) continue;
      const id = String(e.sessionId);
      if (!out.has(id)) out.set(id, []);
      out.get(id).push(e.pid);
    }
    return out;
  };
  /* The entries of `list` whose process another live host drives: an extension host other than this one, or the
     conversation host, that has not let go of it. */
  const drivenEntries = (list) => list.filter((e) => local(e) && Number.isInteger(e.host) && e.host !== host && e.letGo !== true && alive(e.host));
  const drivenIn = (list) => new Set(drivenEntries(list).map((e) => e.pid));
  const backgroundPids = () => {
    let v = null;
    try { v = background(); } catch (_) { v = null; }
    return v instanceof Set ? v : new Set(Array.isArray(v) ? v : []);
  };
  /* What drives process `pid` from elsewhere, as `list` names it: { host, background }, `host` the pid of the host whose
     entry is the process's own or that of a launcher it runs under for the same conversation `sessionId` (a wrapper
     script's claude is the child of the process the engine started), looked for up to LAUNCHER_DEPTH parents up through
     `parentOfPid`, and `background` true when that host is the conversation host (`hostsOf()`); null when nothing
     does. A process an engine's program started for another conversation, such as a `claude -p` run its command
     started, is not driven by that program's host. */
  const driverIn = (list, pid, sessionId, parentOfPid = parentNow, hostsOf = backgroundPids) => {
    const driven = drivenEntries(list);
    if (!driven.length || !Number.isInteger(pid)) return null;
    const same = (x) => !!sessionId && String(x.sessionId) === String(sessionId);
    let p = pid;
    for (let i = 0; i <= LAUNCHER_DEPTH && p > 1; i++) {
      const e = driven.find((x) => x.pid === p && (p === pid || same(x)));
      if (e) return { host: e.host, background: hostsOf().has(e.host) };
      p = parentOfPid(p);
    }
    return null;
  };
  const entryIn = (list, pid) => {
    const e = list.find((x) => local(x) && x.pid === pid);
    return e ? { host: Number.isInteger(e.host) ? e.host : 0, at: Number.isFinite(e.at) ? e.at : 0 } : null;
  };
  return {
    started(pid, sessionId) {
      if (!file || !Number.isInteger(pid) || !sessionId) return;
      if (table && typeof table.forget === 'function') table.forget(pid);
      write(live(read()).filter((e) => !(local(e) && e.pid === pid)).concat({ pid, sessionId: String(sessionId), host, start: start(pid), domain, at: now() }));
    },
    ended(pid) {
      if (!file) return;
      const list = read();
      if (list.some((e) => local(e) && e.pid === pid)) write(live(list).filter((e) => !(local(e) && e.pid === pid)));
    },
    /* Notes that the conversation that started process `pid` let go of it with a turn running, which the process
       finishes by itself (`on`, the default), or that it took the process up again (`on` false). */
    letGo(pid, on = true) {
      if (!file || !Number.isInteger(pid)) return;
      const list = live(read());
      const i = list.findIndex((e) => local(e) && e.pid === pid);
      if (i < 0 || (list[i].letGo === true) === !!on) return;
      const e = { ...list[i] };
      if (on) e.letGo = true; else delete e.letGo;
      list[i] = e;
      write(list);
    },
    /* The pids of the processes an earlier window left finishing a turn of `sessionId`. On Windows, as far as the last
       PowerShell run tells; a process it has told nothing about yet is asked about for the next call. */
    left: (sessionId) => {
      if (!file || !sessionId) return [];
      if (table) askAhead(candidates(sessionId));
      return left(sessionId).map((e) => e.pid);
    },
    /* Every conversation an earlier window left a process finishing a turn of, as a Map of its session id to those
       processes' pids, read in one pass for a list. On Windows, as far as the last PowerShell run tells (left()). */
    leftAll: () => (file ? leftAllIn(live(read())) : new Map()),
    /* On Windows, asks PowerShell about the processes in question for `sessionId` that it has told nothing fresh about,
       so that left() answers from what runs now; elsewhere there is nothing to ask. */
    async look(sessionId) {
      if (!file || !sessionId || !table) return;
      const c = candidates(sessionId);
      if (c.length) { await ask(c); prune(); }
    },
    /*
     * Waits until no process an earlier window left runs `sessionId`, for at most settleMs. `waiting(pids)` hears once
     * that there is one to wait for. Resolves to the pids still running then, [] when none. On Windows a process in
     * question is asked about first.
     */
    async settle(sessionId, { waiting = () => {} } = {}) {
      if (!file || !sessionId) return [];
      if (table) { const c = candidates(sessionId); if (c.length) { await ask(c); prune(); } }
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
    /*
     * The pids of this machine's processes that another window drives: their extension host, not this one, still runs
     * and has not let go of them. For the session list, which names such a process "another VS Code window".
     */
    drivenElsewhere: () => drivenIn(live(read())),
    /* What drives this machine's process `pid` from elsewhere, the process itself or a launcher it runs under for
       conversation `sessionId`: { host, background }, `background` true for the conversation host; null when nothing
       does. */
    driverOf: (pid, sessionId) => driverIn(live(read()), pid, sessionId),
    /* What the file says of this machine's live process `pid`: { host, at }, the extension host that started it and when
       its entry was written, which is when it started; null for a process it does not name. */
    entryOf: (pid) => entryIn(live(read()), pid),
    /* Whether the input of process `pid`, one an earlier window or host left (left()), is still held open by the runner
       it runs in (inputHeld()): such a program does not end by itself. False for one let go of with its input closed. */
    inputHeld: (pid) => {
      if (!Number.isInteger(pid)) return false;
      const e = read().find((x) => local(x) && x.pid === pid);
      if (e && e.letGo === true) return false;
      return inputHeld(pid, { platform, alive, parent: parentNow, ...(args ? { args } : {}) });
    },
    /*
     * The answers of left(), leftAll(), drivenElsewhere(), driverOf() and entryOf() for one pass that asks many of
     * them, as a list does, from one reading of the file and one look at each process it names (processSnapshot()),
     * which the pass's other questions about processes share: startOf(), parentOf(), argsOf() and descendsFrom() as
     * processes.js has them, each pid read once. Another call of the methods above, or a later snapshot, reads
     * everything again. On Windows its left() asks PowerShell about the processes it knows nothing of, as left() does.
     */
    snapshot() {
      const sys = processSnapshot({ alive });
      const startOfPid = start === startOf ? sys.startOf : readOnce(start);
      const argsOfPid = readOnce(argsNow);
      const parentOfPid = parent ? readOnce(parent) : sys.parentOf;
      let kept = null;
      const entries = () => kept || (kept = live(read(), startOfPid));
      let hosts = null;
      const hostsOnce = () => hosts || (hosts = backgroundPids());
      return {
        left: (sessionId) => {
          if (!file || !sessionId) return [];
          if (table) askAhead(candidatesIn(entries(), sessionId));
          return leftIn(entries(), sessionId, argsOfPid).map((e) => e.pid);
        },
        leftAll: () => (file ? leftAllIn(entries(), argsOfPid) : new Map()),
        drivenElsewhere: () => drivenIn(entries()),
        driverOf: (pid, sessionId) => driverIn(entries(), pid, sessionId, parentOfPid, hostsOnce),
        entryOf: (pid) => entryIn(entries(), pid),
        startOf: sys.startOf,
        parentOf: sys.parentOf,
        argsOf: sys.argsOf,
        descendsFrom: sys.descendsFrom,
      };
    },
  };
}

/*
 * The `claude --bg` sessions the conversations of this engine started, by job id, kept in a file of its folder for the
 * machine so that a conversation no window has open is known to have started them: neither the session's process nor
 * its job record names the conversation that started it, and only that conversation's transcript does, which a list
 * does not read. An entry is { [job id]: { session, at, pid, procStart, sessionId } }, `session` the id of the
 * conversation that started it, `at` when the entry was written, and, once its process was seen, the pid and start time
 * of that process with the session's own id: a message the session sends another conversation names only its process,
 * whose record (sessions/<pid>.json in the Claude Code folder) is gone once the session ends, and a replay finds the
 * session here (peerOf()). Only the newest LAUNCH_MAX are kept. The windows of one VS Code share the folder, so a
 * change reads the file again and replaces it whole; a read is kept while the file keeps its size and modification
 * time.
 */
const LAUNCH_FILE = 'claude-bg-launches.json';
const LAUNCH_MAX = 1000;
const JOB_ID = /^[0-9a-f]{8}$/;
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function createLaunches({ dir = '', now = Date.now, log = () => {} } = {}) {
  const file = dir ? path.join(dir, LAUNCH_FILE) : '';
  let kept = null;
  const read = () => {
    if (!file) return {};
    let st = null;
    try { st = fs.statSync(file); } catch (_) { kept = null; return {}; }
    if (kept && kept.size === st.size && kept.mtimeMs === st.mtimeMs) return kept.data;
    let d = {};
    try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { d = {}; }
    const data = d && typeof d === 'object' && !Array.isArray(d) ? d : {};
    kept = { size: st.size, mtimeMs: st.mtimeMs, data };
    return data;
  };
  return {
    /* Notes that conversation `sessionId` started job `jobId`, and with `proc` ({ pid, procStart, sessionId }) the
       process that runs it; returns whether that changed the file. */
    add(jobId, sessionId, proc = null) {
      const job = String(jobId || ''), session = String(sessionId || '').toLowerCase();
      if (!file || !JOB_ID.test(job) || !SESSION_ID.test(session)) return false;
      const p = proc && Number.isInteger(proc.pid) && proc.pid > 0 && typeof proc.procStart === 'string' && proc.procStart && SESSION_ID.test(String(proc.sessionId || ''))
        ? { pid: proc.pid, procStart: proc.procStart, sessionId: String(proc.sessionId) } : null;
      const all = { ...read() };
      const was = all[job] && typeof all[job] === 'object' && all[job].session === session ? all[job] : null;
      if (was && (!p || (was.pid === p.pid && was.procStart === p.procStart && was.sessionId === p.sessionId))) return false;
      const ran = was && Number.isInteger(was.pid) ? { pid: was.pid, procStart: was.procStart, sessionId: was.sessionId } : {};
      all[job] = { session, at: now(), ...ran, ...(p || {}) };
      const list = Object.entries(all).filter(([k, e]) => JOB_ID.test(k) && e && typeof e === 'object' && SESSION_ID.test(String(e.session || '')))
        .sort((a, b) => (Number(b[1].at) || 0) - (Number(a[1].at) || 0)).slice(0, LAUNCH_MAX);
      try {
        fs.mkdirSync(dir, { recursive: true });
        writeAtomic(file, JSON.stringify(Object.fromEntries(list)));
      } catch (e) { log(`the claude --bg sessions a conversation started could not be kept: ${e.message}`); return false; }
      kept = null;
      return true;
    },
    /* The conversation that started job `jobId`, in lower case, or ''. */
    starterOf(jobId) {
      const e = read()[String(jobId || '')];
      return e && typeof e === 'object' && SESSION_ID.test(String(e.session || '')) ? String(e.session) : '';
    },
    /* The session id of the job whose process was `pid`, started at `procStart` (as Claude Code's records write it), or
       ''. */
    peerOf(pid, procStart) {
      const n = Number(pid), start = typeof procStart === 'string' ? procStart : String(procStart === undefined || procStart === null ? '' : procStart);
      if (!Number.isInteger(n) || n <= 0 || !start) return '';
      for (const e of Object.values(read())) {
        if (e && typeof e === 'object' && e.pid === n && e.procStart === start && SESSION_ID.test(String(e.sessionId || ''))) return String(e.sessionId);
      }
      return '';
    },
    /* Whether any job is noted. */
    any: () => Object.keys(read()).length > 0,
    /* Every job noted: [{ jobId, session, sessionId }], `sessionId` the session's own id once its process was seen,
       else ''. */
    jobs: () => Object.entries(read()).filter(([k, e]) => JOB_ID.test(k) && e && typeof e === 'object' && SESSION_ID.test(String(e.session || '')))
      .map(([jobId, e]) => ({ jobId, session: String(e.session), sessionId: SESSION_ID.test(String(e.sessionId || '')) ? String(e.sessionId) : '' })),
  };
}

/* The session id named by the record of `claude --bg` job `jobId` in Claude Code folder `config`
   (<config>/jobs/<id>/state.json), or ''. */
function jobSessionOf(config, jobId) {
  if (!config || !JOB_ID.test(String(jobId || ''))) return '';
  try {
    const d = JSON.parse(fs.readFileSync(path.join(config, 'jobs', String(jobId), 'state.json'), 'utf8'));
    return d && SESSION_ID.test(String(d.sessionId || '')) ? String(d.sessionId) : '';
  } catch (_) { return ''; }
}

/* { name } of `claude --bg` job `jobId` in the Claude Code folder `config` while its record says its work goes on
   (<config>/jobs/<id>/state.json), else null: no record, or one of background.js ENDED_STATES. That module is read
   here when it is used: it requires left-running.js, which requires this one. */
function runningJob(config, jobId) {
  if (!config || !JOB_ID.test(String(jobId || ''))) return null;
  let d = null;
  try { d = JSON.parse(fs.readFileSync(path.join(config, 'jobs', String(jobId), 'state.json'), 'utf8')); } catch (_) { return null; }
  if (!d || typeof d !== 'object' || require('./background').ENDED_STATES.has(String(d.state || ''))) return null;
  return { name: typeof d.name === 'string' ? d.name.replace(/\s+/g, ' ').trim().slice(0, 80) : '' };
}

module.exports = { createProcesses, createLaunches, runningJob, jobSessionOf, argsOf, startOf, parentOf, descendsFrom, inputHeld, processSnapshot, sameStart, isAlive, FILE, SETTLE_MS, START_SLACK_S, FOREIGN_MS,
  LAUNCH_FILE, LAUNCH_MAX };
