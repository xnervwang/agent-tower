// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether another process has a Codex conversation open. Whichever Codex process loads it (an editor's app-server,
 * the terminal interface, `codex exec`) holds an exclusive lock on CODEX_HOME/thread-writer-locks/<thread id>.lock
 * until it lets the conversation go; it takes the lock when it starts or resumes the conversation. An app-server lets
 * go about a minute after thread/unsubscribe, and within a few seconds of SIGTERM or of its standard input closing, as
 * when the extension host that started it goes.
 *
 * Linux lists every held lock in /proc/locks by device and inode, so the engine can name the holder before it tries to
 * open the conversation. On other systems the only sign is the app-server's refusal.
 *
 * Each Codex engine also keeps a host record, <engine folder>/hosts/<machine>/<extension host pid>.json: the
 * conversations it has open, the ones it let go of lately, and whether it is stopping. Every window on the machine
 * shares the engine folder, so a lock held by Agent Tower's app-server can be told apart: one whose extension host has
 * gone (the window reloaded or closed), one whose window let the conversation go or is closing, and one whose window
 * has it open. Off Linux the records alone say which Agent Tower window has a conversation open. There a window is
 * told to run only by whether a process has its id, and a window that was killed or crashed never says it is closing,
 * so once the system gave its id to another process its record would count as a window keeping its conversations open.
 * Each window therefore writes its record again every RECORD_BEAT_MS while its engine runs, and off Linux a record not
 * written for RECORD_STALE_MS is of a window that has gone. When the whole machine has slept, as a laptop with its lid
 * shut, every record is as old as the sleep, and the window that reads first after waking would take the others for
 * gone before their turn to write came; so a window that finds it has just woken writes its own record again and, for
 * a beat, takes another window for gone only when no process has its extension host's id (recordRuns `waking`,
 * elsewhere.js).
 *
 * <machine> is the machine's name as the conversation host's run folder has it (src/agent-host/dirs.js hostName()).
 * Machines that share a home folder over NFS share the engine folder too, and a process id, /proc and the lock list
 * mean something only on the machine they come from, so each machine reads and sweeps only its own records.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { hostName } = require('../../agent-host/dirs');
const { writeAtomic } = require('../../files');
const procScan = require('../../proc-scan');

const LOCK_DIR = 'thread-writer-locks';
const HOSTS_DIR = 'hosts';
/* Set in the environment of each app-server this engine starts, to the pid of the extension host that started it, so
   that another window can tell its holder is Agent Tower rather than Codex's own panel. */
const HOST_ENV = 'AGENT_TOWER_CODEX_HOST';
const HELD = /already has an active writer|failed to acquire thread writer lock/i;
/* How long a conversation a window let go of counts as being let go: Codex keeps the lock about 62 seconds after
   thread/unsubscribe. */
const LET_GO_MS = 70000;
/* How often a window writes its host record again while its engine runs, and how long after its last write a record no
   longer counts as a running window's where there is no /proc to read: twice that, as for the window entries of
   shared/host/window-entries.js. */
const RECORD_BEAT_MS = 60000;
const RECORD_STALE_MS = 2 * RECORD_BEAT_MS;
/* The holders that let go of the lock by themselves: an Agent Tower app-server whose extension host has gone, one whose
   window or background process has let the conversation go or is closing, and one of this window's that is stopping. */
const LEAVING = Object.freeze(['agentTowerGone', 'agentTowerLeaving', 'agentTowerBackgroundLeaving', 'agentTowerHere']);
/* The protocol's limits for a place (docs/protocol.md, Limits). */
const LABEL_MAX = 80;
const DETAIL_MAX = 200;

const codexHomeOf = (codexHome) => codexHome || process.env.CODEX_HOME || path.join(os.homedir(), '.codex');

/* `<major>:<minor>:<inode>` -> pids, for each held write lock. A line for a process waiting on a lock has `->` after
   its number and is passed over; the device numbers are hex. */
function heldLocks(text) {
  const out = new Map();
  for (const line of String(text || '').split('\n')) {
    const f = line.trim().split(/\s+/);
    if (f.length < 6 || f[1] === '->' || f[3] !== 'WRITE') continue;
    const pid = Number(f[4]);
    const m = /^([0-9a-f]+):([0-9a-f]+):(\d+)$/i.exec(f[5]);
    if (!m || !Number.isInteger(pid) || pid <= 0) continue;
    const key = `${parseInt(m[1], 16)}:${parseInt(m[2], 16)}:${m[3]}`;
    if (!out.has(key)) out.set(key, []);
    if (!out.get(key).includes(pid)) out.get(key).push(pid);
  }
  return out;
}

/* The heldLocks key for a stat result, with its device number split into major and minor as Linux encodes it. */
function keyOf(st) {
  const d = BigInt(st.dev);
  const major = ((d >> 8n) & 0xfffn) | ((d >> 32n) & ~0xfffn);
  const minor = (d & 0xffn) | ((d >> 12n) & ~0xffn);
  return `${major}:${minor}:${st.ino}`;
}

function parentOf(pid, { proc = '/proc', readFile = fs.readFileSync } = {}) {
  try {
    const st = String(readFile(path.join(proc, String(pid), 'stat'), 'utf8'));
    return Number(st.slice(st.lastIndexOf(')') + 2).split(' ')[1]) || 0;
  } catch (_) { return 0; }
}

/* Process `pid`'s command line and environment, [] when they cannot be read or the process is another user's (`uid`,
   `ownerOf` and `skip` are src/proc-scan.js readable()'s): another user's command line can be read, and its read takes
   that process's memory lock all the same (src/proc-scan.js says why that matters). */
const argvOf = (pid, { proc = '/proc', readFile = fs.readFileSync, uid, ownerOf, skip } = {}) => {
  if (!procScan.readable(proc, pid, { uid, ownerOf, skip })) return [];
  try { return String(readFile(path.join(proc, String(pid), 'cmdline'), 'utf8')).split('\0').filter(Boolean); } catch (_) { return []; }
};
const envOf = (pid, { proc = '/proc', readFile = fs.readFileSync, uid, ownerOf, skip } = {}) => {
  if (!procScan.readable(proc, pid, { uid, ownerOf, skip })) return [];
  try { return String(readFile(path.join(proc, String(pid), 'environ'), 'utf8')).split('\0'); } catch (_) { return []; }
};
/* An editor's extension host, or Agent Tower's conversation host (src/agent-host/main.js), which starts this engine's
   app-servers through runners when the engine runs there. A desktop VS Code's extension host is not told by its command
   line, which it rewrites, as it does the environment /proc shows for it; see startedAt() and underHost(). */
const isHost = (argv) => argv.some((a) => a === '--type=extensionHost' || a.includes('extensionHost') || /[\\/]agent-host[\\/]main\.js$/.test(a));
/* Agent Tower's conversation host itself, the background process that runs conversations while no window does. */
const isAgentHost = (argv) => argv.some((a) => /[\\/]agent-host[\\/]main\.js$/.test(a));
/* What an extension host passes on to the processes it starts, such as Codex's own app-server: its VSCODE_ variables.
   A process of the integrated terminal has the terminal's own values. */
const HOST_MARKS = Object.freeze(['VSCODE_CRASH_REPORTER_PROCESS_TYPE=extensionHost', 'VSCODE_ESM_ENTRYPOINT=vs/workbench/api/node/extensionHostProcess']);
const underHost = (pid, { proc = '/proc', readFile = fs.readFileSync, uid, ownerOf, skip } = {}) => envOf(pid, { proc, readFile, uid, ownerOf, skip }).some((e) => HOST_MARKS.includes(e));
/* The extension host process `pid` runs under: the first of its parents with an extension host's command line, or the
   parent of the last of it and its parents that has the variables an extension host passes on, since a desktop VS
   Code's extension host shows neither; 0 when there is none. */
function hostOf(pid, { proc = '/proc', readFile = fs.readFileSync, uid, ownerOf, skip } = {}) {
  const o = { proc, readFile, uid, ownerOf, skip };
  let marked = underHost(pid, o);
  for (let p = parentOf(pid, { proc, readFile }), n = 0; p > 1 && n < 64; p = parentOf(p, { proc, readFile }), n++) {
    if (isHost(argvOf(p, o))) return p;
    if (marked && !underHost(p, o)) return p;
  }
  return 0;
}
/* How much later than a time on the clock a start time read here may be: the boot time /proc/stat gives is in whole
   seconds. Two start times read here are compared as they are. */
const START_SLACK_MS = 2000;
/* When process `pid` started, in ms since the epoch: its start time in /proc/<pid>/stat, in clock ticks since boot
   (USER_HZ, 100 on Linux), after the boot time in /proc/stat. 0 when either cannot be read. */
function startedAt(pid, { proc = '/proc', readFile = fs.readFileSync } = {}) {
  try {
    const st = String(readFile(path.join(proc, String(pid), 'stat'), 'utf8'));
    const ticks = Number(st.slice(st.lastIndexOf(')') + 2).split(' ')[19]);
    const boot = /^btime (\d+)$/m.exec(String(readFile(path.join(proc, 'stat'), 'utf8')));
    return Number.isFinite(ticks) && ticks > 0 && boot ? Number(boot[1]) * 1000 + ticks * 10 : 0;
  } catch (_) { return 0; }
}

/*
 * The pids holding `threadId`'s writer lock in the lock list `text` (the contents of /proc/locks), leaving out `exclude`
 * (this window's own app-servers) and every process under them: the program started may be a launcher whose child is
 * the Codex process that takes the lock.
 */
function holdersIn(text, threadId, { codexHome = '', proc = '/proc', exclude = [], stat = (f) => fs.statSync(f, { bigint: true }), readFile = fs.readFileSync, locks = null } = {}) {
  let st;
  try { st = stat(path.join(codexHomeOf(codexHome), LOCK_DIR, `${String(threadId).toLowerCase()}.lock`)); } catch (_) { return []; }
  const skip = new Set(exclude.map(Number).filter((pid) => pid > 1));
  const ours = (pid) => {
    for (let p = pid, n = 0; p > 1 && n < 64; p = parentOf(p, { proc, readFile }), n++) if (skip.has(p)) return true;
    return false;
  };
  return ((locks || heldLocks(text)).get(keyOf(st)) || []).filter((pid) => !ours(pid));
}

/* holdersIn() for the lock list read now: null when this system has no lock list to read, [] when no other process
   holds the lock. */
function lockHolders(threadId, opts = {}) {
  const { proc = '/proc', readFile = fs.readFileSync } = opts;
  let text;
  try { text = readFile(path.join(proc, 'locks'), 'utf8'); } catch (_) { return null; }
  return holdersIn(text, threadId, opts);
}

/* Whether `pid` is `ancestor` or runs under it. */
function isUnder(pid, ancestor, { proc = '/proc', readFile = fs.readFileSync } = {}) {
  for (let p = Number(pid), n = 0; p > 1 && n < 64; p = parentOf(p, { proc, readFile }), n++) if (p === Number(ancestor)) return true;
  return false;
}

/* Whether `pid` is a live extension host, read from /proc: there, not a zombie, and either with an extension host's
   command line or started no later than `since`, when it was known to run (it started an app-server then, or wrote its
   host record), so that a pid another process has taken since does not count. `slack`, how much later it may have
   started: none for a start time read here, START_SLACK_MS for a time on the clock. */
function hostAlive(pid, { proc = '/proc', readFile = fs.readFileSync, since = 0, slack = START_SLACK_MS } = {}) {
  if (!(Number(pid) > 1)) return false;
  let st;
  try { st = String(readFile(path.join(proc, String(pid), 'stat'), 'utf8')); } catch (_) { return false; }
  const state = st.slice(st.lastIndexOf(')') + 2).split(' ')[0];
  if (state === 'Z' || state === 'X' || state === 'x') return false;
  if (isHost(argvOf(pid, { proc, readFile }))) return true;
  const started = since > 0 ? startedAt(pid, { proc, readFile }) : 0;
  return started > 0 && started <= since + slack;
}

/* Whether a process `pid` runs, where there is no /proc to read. */
function pidAlive(pid) {
  if (!(Number(pid) > 0)) return false;
  try { process.kill(Number(pid), 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; }
}

/* ── host records ── */

/* A machine's name as a folder name: `host` as given, made safe, or this machine's. */
const machineOf = (host) => (host ? String(host).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64) || 'localhost' : hostName());
/* The folder of the records of machine `host` (this machine's when not given) in the records folder `dir`. */
const recordFolder = (dir, host) => path.join(dir, machineOf(host));
const recordFile = (dir, pid, host) => path.join(recordFolder(dir, host), `${Number(pid)}.json`);
/* Records of the layout before machines were kept apart, <dir>/<pid>.json, are removed once not written for this long:
   a window of a build that still writes them rewrites its record each time it opens or closes a conversation. */
const FLAT_RECORD_MS = 86400e3;

/* A record as written, or null: { pid, host, at, open: [thread id], closed: { thread id: when let go }, stopping,
   servers }. `servers` are the pids of the app-servers the window started, null in a record of a build that did not
   name them. */
function tidyRecord(rec) {
  if (!rec || typeof rec !== 'object' || !Number.isInteger(rec.pid) || rec.pid <= 0) return null;
  const open = Array.isArray(rec.open) ? rec.open.filter((x) => typeof x === 'string').map((x) => x.toLowerCase()) : [];
  const closed = {};
  for (const [k, v] of Object.entries(rec.closed && typeof rec.closed === 'object' ? rec.closed : {})) if (Number.isFinite(v)) closed[k.toLowerCase()] = v;
  const servers = Array.isArray(rec.servers) ? rec.servers.map(Number).filter((p) => Number.isInteger(p) && p > 0) : null;
  return { pid: rec.pid, host: typeof rec.host === 'string' ? rec.host : '', at: Number(rec.at) || 0, open, closed, stopping: rec.stopping === true, servers };
}

/* Machine `host`'s record of extension host `pid`, or null. One that names another machine is not that machine's,
   wherever it lies. */
function readHostRecord(dir, pid, { host = '' } = {}) {
  if (!dir) return null;
  let r;
  try { r = tidyRecord(JSON.parse(fs.readFileSync(recordFile(dir, pid, host), 'utf8'))); } catch (_) { return null; }
  return r && r.host && r.host !== machineOf(host) ? null : r;
}

/* Every record of machine `host`, this machine's when not given. */
function readHostRecords(dir, { host = '' } = {}) {
  if (!dir) return [];
  let names;
  try { names = fs.readdirSync(recordFolder(dir, host)).filter((n) => /^\d+\.json$/.test(n)); } catch (_) { return []; }
  return names.map((n) => readHostRecord(dir, Number(n.slice(0, -5)), { host })).filter(Boolean);
}

/* Writes the record, as machine `host`'s (this machine's when not given), whole under another name and renames it into
   place, so that a reader never sees half of one. Entries let go of more than twice LET_GO_MS ago are dropped. Returns
   whether it was written. */
function writeHostRecord(dir, rec, { now = Date.now(), host = '' } = {}) {
  const r = tidyRecord(rec);
  if (!dir || !r) return false;
  for (const [k, v] of Object.entries(r.closed)) if (now - v > 2 * LET_GO_MS || r.open.includes(k)) delete r.closed[k];
  const folder = recordFolder(dir, host);
  const file = recordFile(dir, r.pid, host);
  try {
    fs.mkdirSync(folder, { recursive: true });
    writeAtomic(file, JSON.stringify({ ...r, host: machineOf(host), at: now }));
    return true;
  } catch (_) {
    return false;
  }
}

function dropHostRecord(dir, pid, { host = '' } = {}) {
  try { fs.unlinkSync(recordFile(dir, pid, host)); } catch (_) { /* gone */ }
}

/* Removes the records of the earlier layout in `dir` that have not been written for FLAT_RECORD_MS. Which machine wrote
   one cannot be told, so none is judged by its process id. */
function dropFlatRecords(dir, { now = Date.now() } = {}) {
  if (!dir) return;
  let names;
  try { names = fs.readdirSync(dir).filter((n) => /^\d+\.json$/.test(n)); } catch (_) { return; }
  for (const n of names) {
    try { if (now - fs.statSync(path.join(dir, n)).mtimeMs > FLAT_RECORD_MS) fs.unlinkSync(path.join(dir, n)); } catch (_) { /* gone */ }
  }
}

/* Whether the window of record `rec` runs, where there is no /proc: `alive(pid)` says a process has its id, and the
   record was written in the last RECORD_STALE_MS. While the window reading it has just woken with the machine
   (`waking`), the record's age is not held against it: the window that wrote it slept as long, and its turn to write it
   again may not have come yet. */
const recordRuns = (rec, alive, now = Date.now(), { waking = false } = {}) => !!rec && (waking || now - rec.at < RECORD_STALE_MS) && !!alive(rec.pid);

/* Whether the window of record `rec` is letting `threadId` go: it is stopping, or it let the conversation go lately and
   has not opened it again. */
const lettingGo = (rec, threadId, now = Date.now()) => {
  const id = String(threadId || '').toLowerCase();
  if (!rec) return false;
  if (rec.stopping) return true;
  return !!id && !rec.open.includes(id) && Number.isFinite(rec.closed[id]) && now - rec.closed[id] < LET_GO_MS;
};

/* ── what a holder is ── */

/*
 * What a holder is, read from /proc/<pid>/cmdline, /proc/<pid>/environ and /proc/<pid>/stat up the parent chain:
 *   'exec'              `codex exec`
 *   'agentTower'         an app-server this engine started in another window: HOST_ENV in its environment names another
 *                       extension host, which runs and, as its host record says, has the conversation open
 *   'agentTowerGone'     one whose extension host is gone, as after a reload or once the window closed
 *   'agentTowerLeaving'  one whose window is closing or let `threadId` go lately (its record in `hosts`)
 *   'agentTowerHere'     one HOST_ENV names `hostPid`, this window's, for an app-server this window is stopping
 *   'agentTowerBackground', 'agentTowerBackgroundLeaving'
 *                       'agentTower' and 'agentTowerLeaving' for one HOST_ENV names Agent Tower's conversation host,
 *                       the background process (src/agent-host/main.js), rather than a window's extension host
 *   'panel'             any other process under an editor's extension host, as Codex's own extension runs its
 *                       app-server: one of its parents has an extension host's command line, or, as under a desktop
 *                       VS Code's, it has the variables an extension host passes on (HOST_MARKS); 'panelHere' when
 *                       one of its parents is `hostPid`
 *   ''                  anything else, such as Codex's terminal interface
 * Without `hosts` (no engine folder) an app-server of another live extension host is 'agentTower'.
 *
 * An app-server that a conversation host left running for the next one (src/engines/codex/index.js suspend()) still
 * carries the HOST_ENV of the host that started it, which has exited. It counts as the app-server of the host that took
 * it over (takerOf) while that host runs.
 */
function holderKind(pid, { proc = '/proc', readFile = fs.readFileSync, hostPid = 0, hosts = '', threadId = '', now = Date.now() } = {}) {
  const own = argvOf(pid, { proc, readFile });
  if (own.includes('exec')) return 'exec';
  const mark = envOf(pid, { proc, readFile }).find((e) => e.startsWith(`${HOST_ENV}=`));
  if (mark) {
    let host = Number(mark.slice(HOST_ENV.length + 1));
    if (host !== Number(hostPid) && !hostAlive(host, { proc, readFile, since: startedAt(pid, { proc, readFile }), slack: 0 })) {
      const taker = takerOf(pid, { proc, readFile, hosts });
      if (!taker) return 'agentTowerGone';
      host = taker.pid;
    }
    if (host === Number(hostPid)) return 'agentTowerHere';
    const background = isAgentHost(argvOf(host, { proc, readFile }));
    if (hosts && lettingGo(readHostRecord(hosts, host), threadId, now)) return background ? 'agentTowerBackgroundLeaving' : 'agentTowerLeaving';
    return background ? 'agentTowerBackground' : 'agentTower';
  }
  for (let p = parentOf(pid, { proc, readFile }), n = 0; p > 1 && n < 64; p = parentOf(p, { proc, readFile }), n++) {
    if (p === Number(hostPid)) return 'panelHere';
    if (isHost(argvOf(p, { proc, readFile }))) return 'panel';
  }
  return underHost(pid, { proc, readFile }) ? 'panel' : '';
}

/* The host record whose `servers` list app-server `pid`, from a host whose extension host has run since it wrote the
   record; null for none. */
function takerOf(pid, { proc = '/proc', readFile = fs.readFileSync, hosts = '' } = {}) {
  if (!hosts) return null;
  for (const rec of readHostRecords(hosts)) {
    if (!rec.servers || !rec.servers.includes(Number(pid))) continue;
    if (hostAlive(rec.pid, { proc, readFile, since: rec.at })) return rec;
  }
  return null;
}

/* `folder` written with ~ for the home folder, whether it is given through home's symbolic link or its real path. */
function tilde(folder, home = os.homedir()) {
  let real = home;
  try { real = fs.realpathSync(home); } catch (_) { /* as given */ }
  for (const h of [home, real]) if (h && (folder === h || folder.startsWith(h + path.sep))) return '~' + folder.slice(h.length);
  return folder;
}

const readLinkOf = (file) => { try { return fs.readlinkSync(file); } catch (_) { return ''; } };
/* A time as the session list's hover writes a conversation's own (src/session-list.js stampOf): local, to the minute. */
const localTime = (ms) => {
  const d = new Date(ms), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/* The name /proc/<pid>/stat gives the process, or ''. */
function commOf(pid, { proc = '/proc', readFile = fs.readFileSync } = {}) {
  try {
    const st = String(readFile(path.join(proc, String(pid), 'stat'), 'utf8'));
    const open = st.indexOf('('), close = st.lastIndexOf(')');
    return open >= 0 && close > open ? st.slice(open + 1, close) : '';
  } catch (_) { return ''; }
}

/*
 * Where holder `pid` of kind `kind` is, for the session list and for messages: { where, place }. `where` is a phrase
 * such as "the terminal interface on pts/3 in ~/proj"; `place` is the list row's `elsewhere` entry, { kind: 'vscode' |
 * 'terminal' | 'exec' | 'other', label, detail, running: false }, or null for a holder letting go. Another process's
 * turn cannot be seen from here (Codex reports a conversation another process has loaded as notLoaded), so `running`
 * is false. An app-server under another editor window, Codex's own or this extension's, is "another VS Code window in
 * <folder>", and a holder of no kind known here "<name> process <pid>".
 */
/* The place of a holder in Codex's panel of the window asking, built by `at(kind, label)`. */
const thisWindowPlace = (at) => ({ ...at('other', 'Codex\'s panel in this window'), official: 'codex', thisWindow: true });

/*
 * The listing rows `rows` as the window whose extension host is `hostPid` sees them: a place in Codex's panel under
 * that extension host (`extensionHost`, as placeOf() gives for a holder under another one) is Codex's panel in this
 * window, with `thisWindow`. The same process in the row's `procs` (its list of processes) is labelled as this window's
 * too, and loses its `host` (the extension host it runs under). `extensionHost` itself is left out. A row with nothing
 * to change is the same object.
 */
function forWindow(rows, hostPid = 0) {
  if (!Array.isArray(rows)) return rows;
  const asker = Number(hostPid) || 0;
  const marked = (list) => Array.isArray(list) && list.some((e) => e && 'extensionHost' in e);
  return rows.map((r) => {
    if (!r || (!marked(r.elsewhere) && !marked(r.procs))) return r;
    const out = { ...r };
    if (marked(r.elsewhere)) {
      out.elsewhere = r.elsewhere.map((e) => {
        if (!e || !('extensionHost' in e)) return e;
        const { extensionHost, ...rest } = e;
        if (!asker || extensionHost !== asker) return rest;
        return { ...rest, ...thisWindowPlace((kind, label) => ({ ...rest, kind, label: label.slice(0, LABEL_MAX) })) };
      });
    }
    if (marked(r.procs)) {
      out.procs = r.procs.map((p) => {
        if (!p || !('extensionHost' in p)) return p;
        const { extensionHost, ...rest } = p;
        if (!asker || extensionHost !== asker) return rest;
        const here = { ...rest, kind: 'other', label: thisWindowPlace((kind, label) => ({ kind, label })).label };
        delete here.host;
        return here;
      });
    }
    return out;
  });
}

function placeOf(pid, kind, { proc = '/proc', readFile = fs.readFileSync, readLink = readLinkOf, home = os.homedir(), pids = [pid] } = {}) {
  const argv = argvOf(pid, { proc, readFile });
  const cwd = readLink(path.join(proc, String(pid), 'cwd'));
  const inFolder = cwd ? ` in ${tilde(cwd, home)}` : '';
  const tty = /^\/dev\/(pts\/\d+|tty\w*)$/.exec(readLink(path.join(proc, String(pid), 'fd', '0')) || '');
  /* The hover's lines: the process with when it started, so that the time is not read as the conversation's own
     Started, and its command. Its folder is in the label where the label names it, and a line of its own elsewhere. */
  const started = startedAt(pid, { proc, readFile });
  const detail = [`process ${pid}${started ? `, started ${localTime(started)}` : ''}`];
  if (argv.length) detail.push(`command ${argv.join(' ')}`);
  const at = (k, label) => {
    const lines = cwd && !label.endsWith(inFolder) ? [detail[0], `folder ${cwd}`, ...detail.slice(1)] : detail;
    return { kind: k, label: label.slice(0, LABEL_MAX), detail: lines.map((d) => d.slice(0, DETAIL_MAX)), running: false };
  };
  switch (kind) {
    case 'exec': return { where: '`codex exec`', place: at('exec', `codex exec${inFolder}`) };
    case 'agentTower': return { where: 'Agent Tower in another window', place: at('vscode', `another VS Code window${inFolder}`) };
    case 'panel': return { where: 'Codex\'s panel in another editor window',
      place: { ...at('vscode', `another VS Code window${inFolder}`), official: 'codex', pid, extensionHost: hostOf(pid, { proc, readFile }) } };
    case 'panelHere': return { where: 'Codex\'s panel in this window', place: { ...thisWindowPlace(at), pid } };
    case 'agentTowerGone': return { where: 'Agent Tower in a window that has reloaded or closed', place: null };
    case 'agentTowerLeaving': return { where: 'Agent Tower in another window, which has let it go', place: null };
    case 'agentTowerBackground': return { where: 'the Agent Tower background process', place: at('other', 'Agent Tower background process') };
    case 'agentTowerBackgroundLeaving': return { where: 'the Agent Tower background process, which has let it go', place: null };
    case 'agentTowerHere': return { where: 'an app-server of this window that is stopping', place: null };
    default: break;
  }
  if (tty) {
    const env = envOf(pid, { proc, readFile });
    if (env.some((e) => e.startsWith('TMUX='))) detail.push('in tmux');
    /* A terminal of VS Code is named as VS Code's, as a Claude Code one is (src/engines/claude/sessions.js placeOf): VS
       Code names its terminals by their shells, not by their devices, which go in the details. */
    else if (env.includes('TERM_PROGRAM=vscode')) {
      detail.push(`device /dev/${tty[1]}`);
      return { where: `the terminal interface in a VS Code terminal${inFolder}`, place: at('terminal', `a VS Code terminal${inFolder}`) };
    }
    return { where: `the terminal interface on ${tty[1]}${inFolder}`, place: at('terminal', `terminal ${tty[1]}${inFolder}`) };
  }
  const name = commOf(pid, { proc, readFile }) || path.basename(argv[0] || '') || 'process';
  return { where: `another Codex process (pid ${pids.join(', ')})`, place: at('other', `${name} process ${pid}`) };
}

/*
 * Who other than this window holds `threadId`: null when no process does, or when this system cannot tell before trying
 * and no host record says; else { pid, kind, leaving, where, place }, leaving being true for a holder that lets go by
 * itself (LEAVING).
 *   codexHome, proc, exclude, stat, readFile   as for lockHolders(); `text` a lock list already read
 *   hostPid, hosts                             this extension host, and the folder of the host records ('' for none)
 *   alive(pid)                                 whether a process runs, where there is no /proc (pidAlive)
 *   now, waking                                the time, and whether this window has just woken with the machine
 * Without a lock list, an id a live record has open is in that window, and one a record let go lately, or that the
 * record of a gone or stopping host has open, is being let go. A record is live while a process has its extension host's
 * id and it was written in the last RECORD_STALE_MS, or whatever its age while this window has just woken (recordRuns).
 */
function holderOfThread(threadId, opts = {}) {
  const { proc = '/proc', readFile = fs.readFileSync, hostPid = 0, hosts = '', now = Date.now(), alive = pidAlive, waking = false } = opts;
  const id = String(threadId || '').toLowerCase();
  let pids;
  if (typeof opts.text === 'string') pids = holdersIn(opts.text, id, opts);
  else pids = lockHolders(id, opts);
  const info = (pid, kind, list) => {
    const { where, place } = placeOf(pid, kind, { ...opts, pids: list });
    return { pid, kind, leaving: LEAVING.includes(kind), where, place };
  };
  if (pids) {
    if (!pids.length) return null;
    return info(pids[0], holderKind(pids[0], { proc, readFile, hostPid, hosts, threadId: id, now }), pids);
  }
  /* A record names an extension host, not the app-server holding the lock, so its place has the host's pid. */
  const ofRecord = (rec, kind) => ({ pid: rec.pid, kind, leaving: LEAVING.includes(kind), where: placeOf(rec.pid, kind, { readFile: () => '', readLink: () => '' }).where,
    place: kind === 'agentTower' ? { kind: 'vscode', label: 'another VS Code window', detail: [`extension host ${rec.pid}`], running: false } : null });
  for (const rec of readHostRecords(hosts)) {
    const mine = rec.pid === Number(hostPid);
    if (!mine && rec.open.includes(id)) return ofRecord(rec, !recordRuns(rec, alive, now, { waking }) ? 'agentTowerGone' : rec.stopping ? 'agentTowerLeaving' : 'agentTower');
    if (!rec.open.includes(id) && Number.isFinite(rec.closed[id]) && now - rec.closed[id] < LET_GO_MS) return ofRecord(rec, mine ? 'agentTowerHere' : 'agentTowerLeaving');
  }
  return null;
}

/*
 * Every process other than this window that holds `threadId` (holderOfThread() gives only the first): [] when none does
 * or this system cannot tell; else [{ pid, kind, leaving, where, place, startedAt, host, record }], in the order the
 * lock list or the host records give them. `startedAt` is when the holder started (0 where that cannot be read). `host`
 * is the extension host whose window it runs in, for another window's app-server, Agent Tower's (HOST_ENV) or Codex's
 * panel's (hostOf), else 0. `record` is true for a holder named only by a host record; its `pid` is then that window's
 * extension host rather than a Codex process. Opts as for holderOfThread().
 */
function holdersOfThread(threadId, opts = {}) {
  const { proc = '/proc', readFile = fs.readFileSync, hostPid = 0, hosts = '', now = Date.now(), alive = pidAlive, waking = false } = opts;
  const id = String(threadId || '').toLowerCase();
  const pids = typeof opts.text === 'string' ? holdersIn(opts.text, id, opts) : lockHolders(id, opts);
  if (pids) {
    return pids.map((pid) => {
      const kind = holderKind(pid, { proc, readFile, hostPid, hosts, threadId: id, now });
      const { where, place } = placeOf(pid, kind, { ...opts, pids: [pid] });
      const mark = kind === 'agentTower' ? envOf(pid, { proc, readFile }).find((e) => e.startsWith(`${HOST_ENV}=`)) : '';
      const host = mark ? Number(mark.slice(HOST_ENV.length + 1)) || 0 : place && Number(place.extensionHost) > 0 ? Number(place.extensionHost) : 0;
      return { pid, kind, leaving: LEAVING.includes(kind), where, place, startedAt: startedAt(pid, { proc, readFile }), host, record: false };
    });
  }
  const out = [];
  const ofRecord = (rec, kind) => ({ pid: rec.pid, kind, leaving: LEAVING.includes(kind), where: placeOf(rec.pid, kind, { readFile: () => '', readLink: () => '' }).where,
    place: kind === 'agentTower' ? { kind: 'vscode', label: 'another VS Code window', detail: [`extension host ${rec.pid}`], running: false } : null,
    startedAt: 0, host: kind === 'agentTower' ? rec.pid : 0, record: true });
  for (const rec of readHostRecords(hosts)) {
    const mine = rec.pid === Number(hostPid);
    if (!mine && rec.open.includes(id)) out.push(ofRecord(rec, !recordRuns(rec, alive, now, { waking }) ? 'agentTowerGone' : rec.stopping ? 'agentTowerLeaving' : 'agentTower'));
    else if (!rec.open.includes(id) && Number.isFinite(rec.closed[id]) && now - rec.closed[id] < LET_GO_MS) out.push(ofRecord(rec, mine ? 'agentTowerHere' : 'agentTowerLeaving'));
  }
  return out;
}

/* Whether this system lists held locks, so that a conversation no listed process holds is free. */
function seesLocks({ proc = '/proc' } = {}) {
  try { return fs.statSync(path.join(proc, 'locks')).isFile(); } catch (_) { return false; }
}

const isHeldError = (e) => HELD.test(String((e && e.message) || e || ''));

module.exports = {
  lockHolders, holdersIn, holderKind, takerOf, startedAt, underHost, hostOf, forWindow, holderOfThread, holdersOfThread, placeOf, hostAlive, pidAlive, isUnder, isHeldError, heldLocks, keyOf, seesLocks, tilde,
  readHostRecord, readHostRecords, writeHostRecord, dropHostRecord, dropFlatRecords, recordFolder, lettingGo, recordRuns,
  LOCK_DIR, HOSTS_DIR, HOST_ENV, LET_GO_MS, LEAVING, RECORD_BEAT_MS, RECORD_STALE_MS,
};
