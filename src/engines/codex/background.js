// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation started that has left Codex and still runs. Codex sets CODEX_THREAD_ID to the thread's id
 * in the environment of every command it runs; whatever such a command starts inherits it, and /proc/<pid>/environ
 * keeps the environment a process started with. So on Linux a process that carries a conversation's id is that
 * conversation's work. The kinds, by where the process sits:
 *
 *   command       a child of a codex process: a command Codex still runs for the thread, in this window's app-server
 *                 or another process's. Codex kills these when its app-server exits.
 *   detached      outside every codex and claude process, and either a shell or `timeout` by argv[0] (`nohup … &` from a
 *                 shell that has since exited, a script) or the leader of a session of its own (`setsid <program>`).
 *                 Only the top of each tree is listed. A leader that is not a shell is the conversation's only when one
 *                 of its commands named the program (src/engines/codex/detached-owner.js); the others are `foreign`.
 *   codexExec     a `codex exec` outside every codex and claude process.
 *   claudeWorker  a `claude -p` whose Claude Code record says it is not idle (src/engines/codex/claude-left.js).
 *   claudeBg      a `claude --bg` session whose record says it is busy, launched by one of the conversation's commands,
 *                 as its rollout shows (claude-left.js launches()), unless another of them stopped or removed it
 *                 (claude-left.js ownStopsIn()), as its record may say busy for a while after the CLI said it stopped.
 *
 * A command Codex itself still runs after its turn is a child of this window's app-server, and the conversation has it
 * from Codex (backgroundWork() in src/engines/codex/conversation.js). Codex does not say which process runs such a
 * command (thread/backgroundTerminals/list gives no osPid), so commandProcesses() finds the processes under this
 * window's app-servers that Codex started for a conversation, for the conversation to name each command's process.
 *
 * /proc is read every LEFT_EVERY_MS, when a turn that ran a command ends, when the page asks (detached()), and when the
 * session list is read and the last reading is older than ROW_MS. A reading covers every conversation on the machine,
 * and the windows share it: each writes the one it made to <engine folder>/left-running/<machine>/reading.json
 * (machines that share a home folder share the engine folder, and a pid means something only on its own machine),
 * and a window that would read /proc takes that file instead while it is younger than SHARE_MS, or IDLE_SHARE_MS while
 * the window is not focused (ctx.focused()), the last reading could read /proc and no open conversation has written for
 * QUIET_MS, unless it needs the processes as they are now (a turn that ran a command ended, a stop). The reading also
 * keeps /proc/locks while Codex's lock folder holds a lock file, for the session list's places (elsewhere.js), and the
 * verdicts on whose work each detached leader is, so a verdict holds while the program runs, whichever window reads
 * next. One reading serves every open conversation for KEEP_MS, and each process's environment is read once while it
 * keeps its start time and name. A reading goes through every process on the machine, tens of milliseconds where
 * thousands run, and a read of a process's environment or command line can sleep in the kernel for as long as another
 * holds that process's memory lock, so it runs in a child process with a time limit (src/proc-scan.js says why; a
 * worker thread stuck so cannot be ended, nor can the process it runs in exit): one that does not finish in time gives
 * no reading, and the last one stays. Only this user's processes are read. Other systems have no such list.
 *
 * When a reading no longer finds a detached command that an earlier one listed, and notices are on
 * (ctx.codexSettings().detachedEndNotices, which the token mode decides), its end is written down for its conversation
 * (src/engines/codex/left-ends.js), open here or not, and the conversation is told with a turn of its own
 * (sendNotice()) once it is open here and idle, at most once every BATCH_MS; ends that come meanwhile wait for the
 * next. Only what happened while it was open here is told: an end written down before the conversation was opened in
 * this window (`openedAt`), or a `claude --bg` session's change (below) that happened before then (its `changedAt`), is
 * dropped when this window claims the conversation's ends, so that opening a conversation never starts a turn.
 * Ends that come close together go in one notice, as the Claude engine's do (src/engines/claude/notices.js): it waits
 * until BATCH_QUIET_MS have passed since the latest end written down for the conversation, or BATCH_MAX_MS since the
 * oldest, so that commands a script stops one after another open one turn, not one each.
 * This extension did not start the process, so its exit code cannot be known. A `claude --bg` session a conversation
 * launched is told the same way when it finishes, fails, is stopped, dies or waits for an answer, unless the
 * conversation stopped or removed it itself and it did not fail (claude-left.js signature(), ownStopsIn()), which is
 * looked at as its change is written down and again as the notice goes, since the conversation may stop a session it
 * has seen finish before the notice is due; the states last seen are kept in the same
 * folder, so that every window tells a change once, with the time of the last look (`lookedAt`, renewed at least every
 * LOOK_EVERY_MS). A session found for the first time, as when a conversation's rollout is first read, is news only if
 * its change came after that look (claude-left.js changedAt()); otherwise it is recorded as it stands, with no notice.
 *
 * A conversation's sub-agents, at any depth (src/engines/codex/subagent-work.js kinOf), are its own as well: what a
 * reading finds of theirs is listed with its own, each with the sub-agent's `threadId`, and stopped as its own; the end
 * of one is no notice to this conversation, since the command was the sub-agent's.
 *
 * A listed row gets `hover`, one line for each kind of thing its conversation left running (HOVER_WORDS, in KINDS
 * order), and a row of a conversation not open here, from the last reading, also `leftRunning`, { detached, codexExec,
 * workers, sessions, commands }, how many of each still run (commands: those another Codex process still runs for it).
 * The session list is told ({}) when a reading changes what its rows of conversations not open here show; the work of
 * a conversation it has no row of, such as another project's command, changes none of them.
 *
 * stopDetached() signals one of them: SIGTERM to its whole process group when it leads one (a command started with
 * setsid), else to the process alone; a `claude --bg` session is stopped with
 * `claude stop <job>`, run with the session's own program, and counts as stopped once it answers `stopped <job>` or
 * `removed <job>`. Its start time must still be the one the reading found, so a pid the system has since given to
 * another process is left alone, and this extension host, its parents and the app-servers are never signalled.
 */
const fs = require('fs');
const path = require('path');
const owner = require('./detached-owner');
const claude = require('./claude-left');
const { createEnds } = require('./left-ends');
const procScan = require('../../proc-scan');
const { writeAtomic } = require('../../files');

const THREAD_KEY = 'CODEX_THREAD_ID=';
const THREAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STARTERS = new Set(['bash', 'sh', 'dash', 'zsh', 'ksh', 'timeout']);
const AGENTS = new Set(['codex', 'claude']);
const MAX_DEPTH = 64;
const MAX_LISTED = 20;
const CMD_MAX = 1000;
/* /proc's clock ticks per second (USER_HZ), the unit of a stat file's start time. */
const TICKS = 100;
const KEEP_MS = 2000;
/* How often /proc is read. */
const LEFT_EVERY_MS = 10000;
/* How long another window's reading stands for this one's; while this window is not focused and nothing is written,
   IDLE_SHARE_MS, so the fifth timer after a reading finds it under a minute old and the sixth renews it; and how old the
   reading the session list's rows take may be before /proc is read again for them. */
const SHARE_MS = 9000;
const IDLE_SHARE_MS = 57000;
const QUIET_MS = 60000;
const ROW_MS = 60000;
const SHARE_DIR = 'left-running';
/* The shared file's format: 2 added the commands, the Claude Code work, the verdicts and the lock list. */
const SHARE_FORMAT = 2;
/* A reading's file is read again at most this often for the rows of one listing. */
const SHARED_READ_MS = 1000;
const BATCH_MS = 60000;
/* How often the `claude --bg` sessions' states are written again when none changed, to renew `lookedAt`. */
const LOOK_EVERY_MS = 60000;
/* The changes of a `claude --bg` session the conversation stopped or removed itself that are not told: all but a
   failure. */
const OWN_KINDS = new Set(['done', 'stopped', 'died', 'blocked']);
/* A conversation's ends are told once none has come for BATCH_QUIET_MS, or BATCH_MAX_MS after the oldest. */
const BATCH_QUIET_MS = 15000;
const BATCH_MAX_MS = 60000;
const POLL_MS = 100;
/* The reading and the check before a stop compute a start time the same way; the slack covers only rounding. */
const START_SLACK_MS = 1000;
const MAX_TREE = 200;
/* The rollouts read for launches and verdicts: the open conversations' and those of the listed rows written lately. */
const ROLLOUTS_MAX = 100;
const ROLLOUT_RECENT_MS = 2 * 24 * 3600e3;
/* The conversations the session list's rows were last given of that are kept (sessionInfo), the oldest let go first. */
const SHOWN_MAX = 5000;
/* The kinds in the order a row's hover lists them, and what it says of each, one line each. */
const KINDS = Object.freeze(['subagent', 'command', 'detached', 'codexExec', 'claudeWorker', 'claudeBg']);
const HOVER_WORDS = Object.freeze({
  subagent: 'A sub-agent is still running',
  command: 'A background command is still running',
  detached: 'A command it detached is still running',
  codexExec: 'A codex exec it started is still running',
  claudeWorker: 'A claude -p worker it started is still running',
  claudeBg: 'A claude --bg session it started is still busy',
});
const LOCK_DIR = 'thread-writer-locks';

const readText = (file) => { try { return fs.readFileSync(file, 'latin1'); } catch (_) { return null; } };
const NO_WORK = () => ({ detached: [], codexExec: [], commands: [], workers: [], sessions: [] });
const keyOf = (thread, e) => `${thread}.${e.pid}.${e.start}`;

/* A stat file read with one read call into a shared buffer: readFileSync needs a second call to find the end of a file
   that /proc reports as empty, and a reading opens every process's. One that fills the buffer is read again whole. */
const STAT_BUF = Buffer.alloc(4096);
function readStat(file) {
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch (_) { return null; }
  let n;
  try { n = fs.readSync(fd, STAT_BUF, 0, STAT_BUF.length, null); } catch (_) { return null; } finally {
    try { fs.closeSync(fd); } catch (_) { /* closed */ }
  }
  return n < STAT_BUF.length ? STAT_BUF.toString('latin1', 0, n) : readText(file);
}

/* { comm, state, ppid, pgrp, sid, start } from /proc/<pid>/stat, `start` in clock ticks after boot, or null. */
function statOf(proc, pid) {
  const s = readStat(path.join(proc, String(pid), 'stat'));
  if (!s) return null;
  const open = s.indexOf('('), close = s.lastIndexOf(')');
  if (open < 0 || close < open) return null;
  const rest = s.slice(close + 2).split(' ');
  return { comm: s.slice(open + 1, close), state: rest[0] || '', ppid: Number(rest[1]) || 0, pgrp: Number(rest[2]) || 0, sid: Number(rest[3]) || 0, start: rest[19] || '' };
}

function bootMs(proc) {
  const m = /^btime (\d+)$/m.exec(readText(path.join(proc, 'stat')) || '');
  return m ? Number(m[1]) * 1000 : 0;
}

const startMsOf = (st, boot) => (boot && st && st.start ? Math.round(boot + (Number(st.start) / TICKS) * 1000) : 0);
/* Process `pid`'s command line, [] when it cannot be read or `may(pid)` says it is not to be (src/proc-scan.js
   readable()). */
const argvOf = (proc, pid, may = () => true) => (may(pid) ? (readText(path.join(proc, String(pid), 'cmdline')) || '') : '').split('\0').filter((a, i, all) => a || i < all.length - 1);

/* The value of `key` in a NUL-separated environment, or ''. */
function envValue(env, key) {
  const text = env || '';
  for (let at = text.indexOf(key); at !== -1; at = text.indexOf(key, at + 1)) {
    if (at > 0 && text[at - 1] !== '\0') continue;
    const end = text.indexOf('\0', at);
    return text.slice(at + key.length, end === -1 ? text.length : end);
  }
  return '';
}

/* Whether argv names the exec subcommand (alias e) of a codex program, past any options before it. */
function isCodexExec(argv) {
  if (path.basename(argv[0] || '') !== 'codex') return false;
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-c' || a === '--config' || a === '-p' || a === '--profile' || a === '-C' || a === '--cd') { i++; continue; }
    if (a.startsWith('-')) continue;
    return a === 'exec' || a === 'e';
  }
  return false;
}

/* Whether one of `dirs` holds a lock file. */
const anyLock = (dirs) => (dirs || []).some((d) => { try { return fs.readdirSync(d).some((n) => n.endsWith('.lock')); } catch (_) { return false; } });

/*
 * One reading of `proc` for the conversations whose ids (lower case) are in `want`, or for every conversation when
 * `want` is null: { found, foreign, checked, launched, live, locks }, or null when /proc cannot be read.
 *   found     Map from each id that has any to { detached, codexExec, commands, workers, sessions }, each a list of
 *             { pid, start, startedAt, command } oldest first, at most MAX_LISTED; a worker also has name, sessionId and
 *             state, a session job, name, sessionId and state
 *   foreign   the detached leaders that are not their conversation's work, each with its `threadId`
 *   checked   the verdicts on whose work each detached leader is, by `<thread>.<pid>.<start>`
 *   launched  [[thread id, [job id]]], the `claude --bg` sessions each rollout of `rollouts` launched
 *   live      the job ids of the `claude --bg` sessions whose process is alive
 *   locks     /proc/locks, or null when no folder of `lockDirs` holds a lock file
 * `environs` maps a pid to { start, comm, id } from earlier readings; `rollouts` is { [thread id]: rollout path };
 * `checked` the verdicts of the last reading; `sessionsDir` and `jobsDir` Claude Code's folders of process records and
 * job states; `cache` keeps how far each rollout has been read for launches.
 */
function scanThreads({ proc = '/proc', want = null, environs = null, rollouts = {}, checked = {}, sessionsDir = '', jobsDir = '', cache = null, lockDirs = [], uid, ownerOf, skip } = {}) {
  const may = (pid) => procScan.readable(proc, pid, { uid, ownerOf, skip });
  let names;
  try { names = fs.readdirSync(proc).filter((n) => /^\d+$/.test(n)); } catch (_) { return null; }
  const all = new Map();
  for (const n of names) { const st = statOf(proc, n); if (st) all.set(Number(n), st); }
  const comm = (pid) => (all.get(pid) || {}).comm;
  const records = sessionsDir ? claude.readRecords(sessionsDir, all) : [];
  const recordPids = new Set(records.map((r) => r.pid));
  const isAgent = (pid) => recordPids.has(pid) || AGENTS.has(comm(pid));
  const memo = new Map();
  /* Whether a codex or claude process is among the ancestors of `pid`, not counting itself. */
  const under = (pid) => {
    const trail = [];
    let found = false;
    for (let p = (all.get(pid) || {}).ppid, hops = 0; p > 1 && hops < MAX_DEPTH; hops++) {
      if (memo.has(p)) { found = memo.get(p); break; }
      trail.push(p);
      if (isAgent(p)) { found = true; break; }
      const info = all.get(p);
      if (!info) break;
      p = info.ppid;
    }
    for (const p of trail) memo.set(p, found);
    return found;
  };
  const threadOf = (pid) => {
    const st = all.get(pid);
    if (!st) return '';
    const kept = environs ? environs.get(pid) : null;
    if (kept && kept.start === st.start && kept.comm === st.comm) return kept.id;
    const id = may(pid) ? envValue(readText(path.join(proc, String(pid), 'environ')), THREAD_KEY).toLowerCase() : '';
    if (environs) environs.set(pid, { start: st.start, comm: st.comm, id });
    return id;
  };
  const boot = bootMs(proc);
  const counted = new Map();
  const leaders = new Set();
  const execs = [];
  const commands = [];
  for (const [pid, st] of all) {
    if (st.state === 'Z' || st.state === 'X') continue;
    const self = isAgent(pid);
    let kind = '';
    if (comm(st.ppid) === 'codex' && !self) kind = 'command';
    else if (!under(pid)) kind = self ? (st.comm === 'codex' ? 'codexExec' : '') : 'detached';
    if (!kind) continue;
    const id = threadOf(pid);
    if (!THREAD_ID.test(id) || (want && !want.has(id))) continue;
    /* A process whose codex parent carries the same id got it from that codex, a `codex exec`: its own command. */
    if (kind === 'command') { if (threadOf(st.ppid) !== id) commands.push([pid, id, argvOf(proc, pid, may)]); continue; }
    const argv = argvOf(proc, pid, may);
    if (kind === 'codexExec') { if (isCodexExec(argv)) execs.push([pid, id, argv]); continue; }
    const leader = !STARTERS.has(path.basename(argv[0] || ''));
    if (leader && st.sid !== pid) continue;
    counted.set(pid, { id, argv });
    if (leader) leaders.add(pid);
  }
  if (environs) for (const [pid, kept] of environs) { const st = all.get(pid); if (!st || st.start !== kept.start || st.comm !== kept.comm) environs.delete(pid); }
  const entry = (pid, argv) => ({ pid, start: all.get(pid).start, startedAt: startMsOf(all.get(pid), boot), command: argv.join(' ').slice(0, CMD_MAX) });
  const found = new Map();
  const bucket = (id) => { if (!found.has(id)) found.set(id, NO_WORK()); return found.get(id); };
  const foreign = [];
  const verdicts = {};
  for (const [pid, { id, argv }] of counted) {
    let top = true;
    for (let q = (all.get(pid) || {}).ppid, hops = 0; q > 1 && hops < MAX_DEPTH; hops++) {
      if (counted.has(q) && counted.get(q).id === id) { top = false; break; }
      const info = all.get(q);
      if (!info) break;
      q = info.ppid;
    }
    if (!top) continue;
    const e = entry(pid, argv);
    if (leaders.has(pid)) {
      const key = keyOf(id, e);
      let v = typeof checked[key] === 'boolean' ? checked[key] : null;
      if (v === null) {
        const file = Object.prototype.hasOwnProperty.call(rollouts, id) ? rollouts[id] : null;
        v = owner.owns(e, file === null ? null : (/\.(zst|gz)$/i.test(String(file)) ? '' : file));
      }
      if (typeof v === 'boolean') verdicts[key] = v;
      if (v === false) { foreign.push({ ...e, threadId: id }); continue; }
    }
    bucket(id).detached.push(e);
  }
  for (const [pid, id, argv] of execs) bucket(id).codexExec.push(entry(pid, argv));
  for (const [pid, id, argv] of commands) bucket(id).commands.push(entry(pid, argv));
  for (const r of records) {
    if (!claude.isWorker(r)) continue;
    const id = threadOf(r.pid);
    if (!THREAD_ID.test(id) || (want && !want.has(id))) continue;
    bucket(id).workers.push({ ...entry(r.pid, argvOf(proc, r.pid, may)), name: r.name, sessionId: r.sessionId, state: r.status });
  }
  /* Each rollout is read for launches only while Claude Code keeps a job, so a machine that runs no claude --bg session
     reads none. */
  const jobs = jobsDir ? new Set(claude.jobIds(jobsDir)) : new Set();
  const launched = [];
  if (jobs.size && cache) {
    for (const [id, file] of Object.entries(rollouts || {})) {
      if (!THREAD_ID.test(id) || !file) continue;
      const mine = [...claude.launches(file, cache)].filter((j) => jobs.has(j));
      if (mine.length) launched.push([id.toLowerCase(), mine]);
    }
    const keep = new Set(Object.values(rollouts || {}));
    for (const f of [...cache.keys()]) if (!keep.has(f)) cache.delete(f);
  }
  const busy = new Map(records.filter(claude.isBusyBg).map((r) => [r.jobId, r]));
  for (const [id, mine] of launched) {
    if (want && !want.has(id)) continue;
    for (const j of mine) {
      const r = busy.get(j);
      if (!r) continue;
      const st = all.get(r.pid);
      bucket(id).sessions.push({ pid: r.pid, start: st ? st.start : '', startedAt: startMsOf(st, boot) || r.startedAt, command: '', job: j, name: r.name, sessionId: r.sessionId, state: r.status });
    }
  }
  const order = (a, b) => a.startedAt - b.startedAt || a.pid - b.pid;
  for (const b of found.values()) for (const k of Object.keys(b)) b[k] = b[k].sort(order).slice(0, MAX_LISTED);
  const locks = anyLock(lockDirs) ? readText(path.join(proc, 'locks')) : null;
  return { found, foreign, checked: verdicts, launched, live: claude.liveJobs(records), locks };
}

const pad = (n) => String(n).padStart(2, '0');
function utc(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}
function span(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m ${s % 60}s` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

/* The words a notice starts with (src/engines/codex/conversation.js NOTICE_HEAD), read when the first notice is made:
   the worker thread never makes one. */
const noticeHead = () => require('./conversation').NOTICE_HEAD;

/* When the ends `list` written down for a conversation (left-ends.js waiting(), each with its `at`) are due to be told:
   BATCH_QUIET_MS after the latest, or BATCH_MAX_MS after the oldest, whichever is sooner. */
function dueAt(list) {
  const ats = list.map((e) => Number(e.at) || 0);
  return Math.min(Math.max(...ats) + BATCH_QUIET_MS, Math.min(...ats) + BATCH_MAX_MS);
}

/* The notice for `ends`, [{ pid, startedAt, endedAt, command }]: what it is, then a line for each command. It says
   what happened first ("No longer running:"), since the chat page folds the notice to its first sentence and a narrow
   log cuts that line at its end. */
function noticeText(ends) {
  const one = ends.length === 1;
  const head = one
    ? `${noticeHead()} No longer running: a command this conversation left running detached. Its exit code cannot be known; look at its output if you need the result.`
    : `${noticeHead()} No longer running: ${ends.length} commands this conversation left running detached. Their exit codes cannot be known; look at their output if you need the results.`;
  const lines = ends.map((e) => `- ${String(e.command || '').slice(0, 300)} (pid ${e.pid}, started ${e.startedAt ? utc(e.startedAt) : 'at an unknown time'}`
    + `${e.startedAt && e.endedAt ? `, ran for about ${span(e.endedAt - e.startedAt)}` : ''})`);
  return [head, ...lines].join('\n');
}

/*
 * The process stopping `pid` signals, { pid, start, pgrp }, or null when `pid` is not that conversation's process now:
 * it must carry `threadId`, have the start time `startedAt` (0 skips that check) and be none of `protect`, this process
 * and its parents (in the child process of src/proc-scan.js that runs this as its job `codexOwned`, its parent is the
 * extension host). `uid`, `ownerOf` and `skip` are src/proc-scan.js readable()'s.
 */
function ownedProcess({ proc = '/proc', pid, threadId, startedAt = 0, protect = [], uid, ownerOf, skip }) {
  const root = Math.floor(Number(pid));
  const id = String(threadId || '').toLowerCase();
  if (!THREAD_ID.test(id) || !(root > 1)) return null;
  const guarded = new Set([process.pid, process.ppid, ...protect].map(Number).filter((p) => p > 0));
  for (let p = process.ppid, hops = 0; p > 1 && hops < MAX_DEPTH; hops++) { guarded.add(p); const s = statOf(proc, p); p = s ? s.ppid : 0; }
  const st = statOf(proc, root);
  if (!st || st.state === 'Z' || guarded.has(root) || !procScan.readable(proc, root, { uid, ownerOf, skip })) return null;
  if (envValue(readText(path.join(proc, String(root), 'environ')), THREAD_KEY).toLowerCase() !== id) return null;
  const at = startMsOf(st, bootMs(proc));
  if (Number(startedAt) > 0 && at && Math.abs(at - Number(startedAt)) > START_SLACK_MS) return null;
  return { pid: root, start: st.start, pgrp: st.pgrp };
}

/*
 * The processes Codex runs for thread `threadId` under the app-servers `roots` (their pids): each child of a codex
 * process of those trees that carries the thread's CODEX_THREAD_ID, as [{ pid, start, startedAt, argv }], oldest first.
 * The trees are walked through codex processes and what starts them (a launcher), not into the commands. [] where /proc
 * cannot be read. Read here at once: what the child process of src/proc-scan.js runs (its job `codexCommands`); `uid`,
 * `ownerOf` and `skip` are its readable()'s.
 */
function commandProcesses({ proc = '/proc', roots = [], threadId, uid, ownerOf, skip }) {
  const may = (pid) => procScan.readable(proc, pid, { uid, ownerOf, skip });
  const id = String(threadId || '').toLowerCase();
  const tops = [...new Set((Array.isArray(roots) ? roots : []).map((p) => Math.floor(Number(p))).filter((p) => p > 1))];
  if (!THREAD_ID.test(id) || !tops.length) return [];
  let names;
  try { names = fs.readdirSync(proc).filter((n) => /^\d+$/.test(n)); } catch (_) { return []; }
  const all = new Map();
  const kids = new Map();
  for (const n of names) {
    const st = statOf(proc, n);
    if (!st) continue;
    all.set(Number(n), st);
    if (!kids.has(st.ppid)) kids.set(st.ppid, []);
    kids.get(st.ppid).push(Number(n));
  }
  const boot = bootMs(proc);
  const out = [];
  const queue = tops.filter((p) => all.has(p));
  const seen = new Set(queue);
  while (queue.length && seen.size < MAX_TREE * 10) {
    const p = queue.shift();
    const fromCodex = all.get(p).comm === 'codex';
    for (const k of kids.get(p) || []) {
      if (seen.has(k)) continue;
      seen.add(k);
      const st = all.get(k);
      if (st.state === 'Z' || st.state === 'X') continue;
      if (fromCodex && st.comm !== 'codex') {
        if (may(k) && envValue(readText(path.join(proc, String(k), 'environ')), THREAD_KEY).toLowerCase() === id) {
          out.push({ pid: k, start: st.start, startedAt: startMsOf(st, boot), argv: argvOf(proc, k, may) });
        }
        continue;
      }
      queue.push(k);
    }
  }
  return out.sort((a, b) => a.startedAt - b.startedAt || a.pid - b.pid);
}

/* Promise of commandProcesses() for `opts`, read in a child process by `runner` (src/proc-scan.js, this process's by
   default); [] when the reading did not finish in time or could not be made. */
async function commandProcessesAway({ proc = '/proc', roots = [], threadId, runner = procScan.runner() } = {}) {
  const r = await runner.run('codexCommands', { proc, roots, threadId });
  return r.ok && Array.isArray(r.value) ? r.value : [];
}

const NOT_OURS = 'It has already ended, or it is no longer a process of this conversation.';
const NOT_READ = 'Its processes could not be read in time, so nothing was stopped.';

/* Stops ownedProcess()'s process, which a child process finds (src/proc-scan.js, `runner`): SIGTERM to its process group
   when it leads one and this process is not in it, else to the process alone, and nothing more: { ok, signalled,
   killed, group, said }, `said` a sentence for the user when nothing was stopped, as when the processes could not be
   read in time. `kill(pid, signal)` is process.kill, which the checks replace. */
async function stopProcess({ proc = '/proc', kill = (p, sig) => process.kill(p, sig), runner = null, pid, threadId, startedAt = 0, protect = [] }) {
  const r = await (runner || procScan.runner()).run('codexOwned', { proc, pid, threadId, startedAt, protect });
  if (!r.ok) return { ok: false, signalled: [], killed: [], group: false, said: NOT_READ };
  const p = r.value;
  if (!p) return { ok: false, signalled: [], killed: [], group: false, said: NOT_OURS };
  const own = statOf(proc, process.pid);
  if (p.pgrp === p.pid && !(own && own.pgrp === p.pid)) {
    try { kill(-p.pid, 'SIGTERM'); return { ok: true, signalled: [p.pid], killed: [], group: true, said: '' }; } catch (e) {
      if (e && e.code === 'ESRCH') return { ok: false, signalled: [], killed: [], group: true, said: NOT_OURS };
    }
  }
  try { kill(p.pid, 'SIGTERM'); return { ok: true, signalled: [p.pid], killed: [], group: false, said: '' }; } catch (e) {
    if (e && e.code === 'ESRCH') return { ok: false, signalled: [], killed: [], group: false, said: NOT_OURS };
    return { ok: false, signalled: [], killed: [], group: false, said: `Process ${p.pid} could not be stopped: ${(e && e.message) || e}` };
  }
}

/* Stops `claude --bg` session `job`, whose process the reading found at `pid` with start `start`: `claude stop <job>`
   run with that process's own program. Promise of { ok, said }. `run(file, args)` is claude-left.js runFile. */
async function stopSession({ proc = '/proc', pid, start, job, run = claude.runFile }) {
  if (!claude.JOB_ID.test(String(job || ''))) return { ok: false, said: 'This is not a claude --bg session.' };
  const st = statOf(proc, pid);
  if (!st || !start || String(st.start) !== String(start)) return { ok: false, said: NOT_OURS };
  let file = '';
  try { file = fs.readlinkSync(path.join(proc, String(pid), 'exe')); } catch (_) { file = ''; }
  let onDisk = false;
  try { onDisk = fs.statSync(file).isFile(); } catch (_) { onDisk = false; }
  if (!claude.isClaude(file) || !onDisk) return { ok: false, said: `Claude Code's own program for it was not found; \`claude stop ${job}\` in a terminal stops it.` };
  const r = await run(file, ['stop', job]);
  if (claude.stopConfirmed(r, job)) return { ok: true, said: '' };
  const said = String((r && (r.stderr || r.stdout)) || '').trim().split('\n')[0].slice(0, 200);
  return { ok: false, said: `claude stop did not stop it: ${said || `it exited with ${r ? r.code : 'nothing'}`}` };
}

function supported(proc) {
  try { return fs.statSync(path.join(proc, 'self')).isDirectory(); } catch (_) { return false; }
}

const timeOf = (ms) => new Date(ms).toISOString().slice(11, 19);

/* The rollout cache of claude-left.js launches() as plain values, and back: each file's state with its Sets as
   { set: [...] }. */
const plainCache = (cache) => [...cache].map(([file, c]) => [file, Object.fromEntries(Object.entries(c || {}).map(([k, v]) => [k, v instanceof Set ? { set: [...v] } : v]))]);
const cacheOf = (list) => new Map((Array.isArray(list) ? list : []).map(([file, c]) => [file,
  Object.fromEntries(Object.entries(c || {}).map(([k, v]) => [k, v && typeof v === 'object' && Array.isArray(v.set) ? new Set(v.set) : v]))]));

/*
 * scanThreads() with what is kept from one reading to the next as plain values, for the child process of
 * src/proc-scan.js (its job `codexThreads`): `environs` as [[pid, kept]], `cache` as plainCache() gives it and `want` as
 * an array. The answer has `found` as [[id, work]] and the `environs` and `cache` to keep; null where /proc cannot be
 * read.
 */
function scanThreadsPlain({ environs = [], cache = [], want = null, ...rest } = {}) {
  const kept = new Map(Array.isArray(environs) ? environs : []);
  const rolled = cacheOf(cache);
  const r = scanThreads({ ...rest, want: Array.isArray(want) ? new Set(want) : null, environs: kept, cache: rolled });
  return r ? { ...r, found: [...r.found], environs: [...kept], cache: plainCache(rolled) } : null;
}

/* Readings of `proc` in a child process with a time limit (src/proc-scan.js, `runner`): read(opts) resolves with
   scanThreads()'s answer, or null when /proc could not be read or the reading did not finish in time. What scanThreads()
   keeps from one reading to the next (each process's thread id, how far each rollout has been read) is kept here and
   given to the next. */
function createReader(proc, log, { runner = null } = {}) {
  let environs = [];
  let cache = [];
  let disposed = false;
  return {
    async read(o = {}) {
      if (disposed) return null;
      const r = await (runner || procScan.runner()).run('codexThreads', { proc, ...o, want: o.want ? [...o.want] : null, environs, cache });
      if (!r.ok) { log(`left running reader: ${r.timedOut ? 'the reading did not finish in time' : r.error}`); return null; }
      if (!r.value) return null;
      environs = Array.isArray(r.value.environs) ? r.value.environs : [];
      cache = Array.isArray(r.value.cache) ? r.value.cache : [];
      const reading = { ...r.value, found: new Map(r.value.found) };
      delete reading.environs;
      delete reading.cache;
      return reading;
    },
    dispose() { disposed = true; },
  };
}

/*
 * ctx (src/engines/codex/index.js) may also give, for the checks: proc (the /proc folder), now(), timers
 * ({ setInterval, clearInterval }), kill(pid, signal) for stopDetached(), run(file, args) for `claude stop`, leftRowMs (in
 * place of ROW_MS), platform (in place of process.platform: without proc, /proc is read only on Linux), claudeHome (in
 * place of CLAUDE_CONFIG_DIR or ~/.claude), and focused(), whether a window of the extension is focused (focused when
 * not given).
 */
function create(api) {
  const ctx = api.ctx || {};
  const proc = ctx.proc || '/proc';
  const now = typeof ctx.now === 'function' ? ctx.now : Date.now;
  const timers = ctx.timers || {};
  const startTimer = timers.setInterval || setInterval;
  const stopTimer = timers.clearInterval || clearInterval;
  const can = ctx.proc ? true : (ctx.platform || process.platform) === 'linux' && supported(proc);
  const reader = createReader(proc, (line) => api.log(line));
  const claudeHome = () => ctx.claudeHome || claude.claudeHomeOf(ctx.env || process.env);
  /* Per open conversation id: { found, family (the same of its sub-agents, each entry with threadId), key (of the last
     list told), ran (a command ran in its running turn) }. */
  const state = new Map();
  const listeners = new Set();
  /* The sub-agents each open conversation has running: id → Map(childId → title). */
  const children = new Map();
  let last = null;
  let reading = null;
  /* The reading that starts when the one under way ends, for the callers that need /proc as it is after they asked. */
  let readingAgain = null;
  let timer = null;
  let disposed = false;
  /* The newest reading taken in, by its time, and the detached commands it listed on the machine (key → entry), whose
     ends are written down. */
  let appliedAt = 0;
  let appliedLast = null;
  const seen = new Map();
  /* When an open conversation last did anything, for the idle rate. */
  let activeAt = now();

  const noticesOn = () => {
    try { return !!(typeof ctx.codexSettings === 'function' && (ctx.codexSettings() || {}).detachedEndNotices === true); } catch (_) { return false; }
  };
  const fire = (id) => { for (const fn of [...listeners]) { try { fn({ sessionId: id }); } catch (e) { api.log(`left running listener: ${e.message}`); } } };
  /* The key take() gives a reading that found nothing for a conversation, so that a first such reading is no change. */
  const workKey = (found, family) => JSON.stringify([found, family].flatMap((b) => Object.keys(NO_WORK()).map((k) => (b[k] || []).map((e) => `${e.pid}:${e.start}`))));
  const NOTHING_FOUND = workKey(NO_WORK(), NO_WORK());
  const stateOf = (id) => {
    if (!state.has(id)) state.set(id, { found: NO_WORK(), family: NO_WORK(), key: NOTHING_FOUND, ran: false });
    return state.get(id);
  };
  /* The sub-agents of open conversation `id`, in lower case (subagent-work.js). */
  const kinOf = (id) => {
    const f = (api.features || []).find((x) => x && typeof x.kinOf === 'function');
    try { return f ? f.kinOf(id).map((k) => String(k).toLowerCase()) : []; } catch (_) { return []; }
  };
  /* What reading `r` found of the sub-agents of conversation `id`, each entry with its sub-agent's threadId. */
  const familyIn = (r, id) => {
    const out = NO_WORK();
    for (const k of kinOf(id)) {
      const b = r.found.get(k);
      if (!b) continue;
      for (const kind of Object.keys(out)) for (const e of b[kind] || []) out[kind].push({ ...e, threadId: k });
    }
    return out;
  };
  const openIds = () => new Set([...api.open.keys()].map((k) => String(k).toLowerCase()));
  const convOf = (id) => { for (const [k, c] of api.open) if (String(k).toLowerCase() === id) return c; return null; };
  /* When each conversation object was opened here (conversation()). */
  const openedAt = new WeakMap();

  /* ── the conversations' rollouts, for the verdicts and the claude --bg launches ── */
  /* Rows listed lately: id → { path, at }; and the open conversations' asked of their app-server once. */
  const rows = new Map();
  const asked = new Map();
  /* The conversations the session list was given rows of (sessionInfo), in lower case, the latest last: what a reading
     finds of any other conversation is on no row (rowsKey). */
  const rowsShown = new Map();
  function rolloutOf(id) {
    const conv = convOf(id);
    const own = conv && typeof conv.rolloutPath === 'function' ? String(conv.rolloutPath() || '') : '';
    if (own) return own;
    if (asked.has(id) && asked.get(id)) return asked.get(id);
    const row = rows.get(id);
    if (row && row.path) return row.path;
    if (conv && !asked.has(id) && conv._server && typeof conv._server.request === 'function' && typeof conv.hasThread === 'function' && conv.hasThread()) {
      asked.set(id, '');
      conv._server.request('thread/read', { threadId: conv.id, includeTurns: false })
        .then((r) => { asked.set(id, String((r && r.thread && r.thread.path) || '')); }, () => {});
    }
    return '';
  }
  /* { [id]: rollout } for a reading: the open conversations' and their sub-agents', and the listed rows' written in the
     last ROLLOUT_RECENT_MS, at most ROLLOUTS_MAX. */
  function rollouts() {
    const out = {};
    const add = (id) => { if (Object.keys(out).length >= ROLLOUTS_MAX || out[id]) return; const f = rolloutOf(id); if (f) out[id] = f; };
    for (const id of openIds()) { add(id); for (const k of kinOf(id)) add(k); }
    for (const [id, row] of [...rows].sort((a, b) => b[1].at - a[1].at)) if (now() - row.at < ROLLOUT_RECENT_MS) add(id);
    return out;
  }
  const lockDirs = () => {
    if (typeof api.codexHomeOf !== 'function') return [];
    const own = typeof api.ownServers === 'function' ? api.ownServers() : [];
    return [...new Set(own.map((o) => api.codexHomeOf(o)).concat([api.codexHomeOf(null)]).filter(Boolean))].map((h) => path.join(h, LOCK_DIR));
  };

  /* ── the reading the windows of this machine share ── */
  /* In the engine's own folder for the whole machine (index.js), else its storage folder. */
  const ownDir = ctx.dataDir || ctx.storageDir;
  const shareDir = ownDir ? require('./holders').recordFolder(path.join(ownDir, SHARE_DIR)) : '';
  const shareFile = shareDir ? path.join(shareDir, 'reading.json') : '';
  let shared = { checkedAt: 0, reading: null };
  /* The reading in the shared file, or null; the file is read at most every SHARED_READ_MS. One of an earlier format
     is not taken: it lacks the verdicts. */
  function readShared() {
    if (!shareFile) return null;
    if (now() - shared.checkedAt < SHARED_READ_MS) return shared.reading;
    let r = null;
    try {
      const d = JSON.parse(fs.readFileSync(shareFile, 'utf8'));
      if (d && d.format === SHARE_FORMAT && Number(d.at) > 0 && Array.isArray(d.found)) {
        r = { at: Number(d.at), found: new Map(d.found.map(([id, b]) => [id, { ...NO_WORK(), ...b }])), foreign: Array.isArray(d.foreign) ? d.foreign : [],
          checked: d.checked && typeof d.checked === 'object' ? d.checked : {}, launched: Array.isArray(d.launched) ? d.launched : [],
          live: Array.isArray(d.live) ? d.live : [], locks: typeof d.locks === 'string' ? d.locks : null, shared: true };
      }
    } catch (_) { r = null; }
    shared = { checkedAt: now(), reading: r };
    return r;
  }
  function writeShared(r) {
    if (!shareFile) return;
    try {
      fs.mkdirSync(shareDir, { recursive: true });
      writeAtomic(shareFile, JSON.stringify({ format: SHARE_FORMAT, at: r.at, found: [...r.found], foreign: r.foreign, checked: r.checked,
        launched: r.launched, live: r.live, locks: r.locks }));
      shared = { checkedAt: now(), reading: r };
    } catch (e) { api.log(`left running: the shared reading could not be written: ${e.message}`); }
  }
  /* The newest reading at hand, this window's or the shared one, or null. */
  const latest = () => {
    const sh = readShared();
    return sh && (!last || sh.at > last.at) ? sh : last;
  };

  /* ── the ends told to the conversations ── */
  const ends = createEnds({ folder: () => (shareDir ? path.join(shareDir, 'detached-ends') : ''), now });
  const bgEnds = createEnds({ folder: () => (shareDir ? path.join(shareDir, 'background-ended') : ''), now });
  const bgSeenFile = shareDir ? path.join(shareDir, 'background-seen.json') : '';
  let bgSeenHere = null;
  /* When this window last looked at the sessions' states (observeSessions()). */
  let lookedHere = 0;
  const jobCache = new Map();
  /* The sessions each conversation stopped or removed itself, as the end of its rollout says (claude-left.js
     ownStopsIn()), read again only when the rollout has changed: rollout -> { size, mtimeMs, own }. */
  const ownCache = new Map();
  const ownOf = (thread) => {
    const file = rolloutOf(thread);
    let st = null;
    try { st = file ? fs.statSync(file) : null; } catch (_) { st = null; }
    if (!st) return new Set();
    const was = ownCache.get(file);
    if (was && was.size === st.size && was.mtimeMs === st.mtimeMs) return was.own;
    const own = claude.ownStopsIn(claude.tailLines(file));
    ownCache.set(file, { size: st.size, mtimeMs: st.mtimeMs, own });
    if (ownCache.size > ROLLOUTS_MAX) ownCache.delete(ownCache.keys().next().value);
    return own;
  };
  /* Whether the change `kind` of session `job` is of one conversation `thread` stopped or removed itself: any but a
     failure. */
  const ownStopped = (thread, job, kind) => OWN_KINDS.has(kind) && ownOf(thread).has(job);
  /* Reading `r` without the busy claude --bg sessions each conversation stopped or removed itself, as its rollout says:
     the record of such a session can say it is busy for a while after the CLI said it was stopped, and until then the
     conversation would have work running, as the host's pending list and the rows of the session list count it. */
  function dropOwn(r) {
    if (!r || !(r.found instanceof Map)) return;
    for (const [thread, b] of r.found) {
      if (!b || !Array.isArray(b.sessions) || !b.sessions.length) continue;
      const own = ownOf(thread);
      if (own.size) b.sessions = b.sessions.filter((s) => !own.has(s.job));
    }
  }

  /* The detached leaders found not to be their conversation's work, each logged once while a reading lists it. */
  const foreignLogged = new Set();
  const shown = (e) => `${e.thread || e.threadId}: \`${String(e.command || '').slice(0, 120)}\` (pid ${e.pid})`;
  /* The detached commands of the machine that reading `r` no longer lists: each written down for its conversation.
     The log says when one is first listed, first found not to be its conversation's, and whether its end was written
     down, so that an end never told can be traced to the step that dropped it. */
  function observe(r) {
    const live = new Map();
    for (const [id, b] of r.found) for (const e of b.detached) live.set(keyOf(id, e), { ...e, thread: id });
    const foreign = new Set();
    for (const e of r.foreign || []) {
      const k = keyOf(e.threadId, e);
      foreign.add(k);
      if (!foreignLogged.has(k)) { foreignLogged.add(k); api.log(`left running: ${shown(e)} is not its conversation's work: no command of it names the program`); }
    }
    for (const k of foreignLogged) if (!foreign.has(k)) foreignLogged.delete(k);
    for (const [k, e] of seen) {
      if (live.has(k)) continue;
      seen.delete(k);
      if (foreign.has(k) || !noticesOn()) {
        api.log(`left running: ${shown(e)} ended, not written down: ${foreign.has(k) ? 'it is not its conversation\'s work' : 'notices are off'}`);
        continue;
      }
      const wrote = ends.record(k, { thread: e.thread, pid: e.pid, start: e.start, startedAt: e.startedAt, command: e.command, endedAt: now() });
      api.log(`left running: ${shown(e)} ended, ${wrote ? 'written down to be told' : 'written down or told already'}`);
    }
    for (const [k, e] of live) if (!seen.has(k)) { seen.set(k, e); api.log(`left running: ${shown(e)} listed as a command it left running detached`); }
  }

  /* The changes of the `claude --bg` sessions the conversations launched since the states last seen, written down. The
     first look only notes the states; while notices are off nothing is written, so turning them on does not tell what
     happened meanwhile. */
  function observeSessions(r) {
    const jobsDir = path.join(claudeHome(), 'jobs');
    const ids = new Set(claude.jobIds(jobsDir));
    if (!ids.size) return;
    const was = bgSeenFile ? (() => { try { return JSON.parse(fs.readFileSync(bgSeenFile, 'utf8')); } catch (_) { return null; } })() : bgSeenHere;
    const before = was && was.jobs && typeof was.jobs === 'object' ? was.jobs : null;
    const lookedAt = was ? Number(was.lookedAt) || Number(was.at) || 0 : 0;
    /* When the sessions were last seen in the states `before` holds: the file's last look, or this window's own if
       later, since that look saw the same states or would have written new ones. */
    const since = Math.max(lookedAt, lookedHere);
    lookedHere = now();
    const live = new Set(r.live || []);
    const cur = {};
    const changes = [];
    for (const [thread, jobs] of r.launched || []) {
      for (const id of jobs) {
        if (!ids.has(id) || id in cur) continue;
        const e = claude.jobState(jobsDir, id, jobCache);
        if (!e) continue;
        const sig = claude.signature(e, live.has(id), now());
        cur[id] = sig || e.state;
        if (sig) changes.push({ thread, id, sig, e });
      }
    }
    if (before && noticesOn()) {
      for (const { thread, id, sig, e } of changes) {
        if (before[id] === sig) continue;
        const first = before[id] === undefined;
        const at = claude.changedAt(e, { first, since });
        if (first && at < since - claude.SEEN_SLACK_MS) continue;
        if (ownStopped(thread, id, sig.slice(0, sig.indexOf('@')))) continue;
        const key = `${thread}.${id}.${Buffer.from(sig).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(-24)}`;
        bgEnds.record(key, { thread, job: id, kind: sig.slice(0, sig.indexOf('@')), name: e.name, detail: e.detail, needs: e.needs, result: e.result,
          endedAt: e.endedAt, changedAt: at, goneAt: now() });
      }
    }
    const sorted = (o) => JSON.stringify(Object.keys(o).sort().reduce((x, k) => { x[k] = o[k]; return x; }, {}));
    const same = !!before && sorted(before) === sorted(cur);
    if (same && now() - lookedAt < LOOK_EVERY_MS) return;
    const next = { at: same ? Number(was.at) || now() : now(), lookedAt: now(), jobs: JSON.parse(sorted(cur)) };
    if (!bgSeenFile) { bgSeenHere = next; return; }
    try {
      fs.mkdirSync(shareDir, { recursive: true });
      writeAtomic(bgSeenFile, JSON.stringify(next));
    } catch (e) { api.log(`left running: the claude --bg states could not be written: ${e.message}`); }
  }

  /* What `r` found for each open conversation, and the ends it shows; a reading older than the last one taken in is
     not taken in, and the ends of one are looked for once. */
  function apply(r) {
    if (r.at < appliedAt) return;
    if (r !== appliedLast) {
      appliedAt = r.at;
      appliedLast = r;
      observe(r);
      try { observeSessions(r); } catch (e) { api.log(`left running: claude --bg sessions: ${e.message}`); }
    }
    for (const id of openIds()) take(id, r.found.get(id) || NO_WORK(), familyIn(r, id));
    for (const id of [...state.keys()]) if (!openIds().has(id)) state.delete(id);
    for (const id of openIds()) tellAll(id);
  }
  /* Reads /proc for every conversation on the machine, one reading at a time, and shares it. A reading under way began
     before the call, so a `fresh` caller, which needs the processes as they are now (one just stopped, a command that
     just ended), gets the next reading instead, started when that one ends and shared by every fresh caller
     meanwhile. */
  function readNow({ fresh = false } = {}) {
    if (reading && fresh) {
      if (!readingAgain) readingAgain = reading.then(() => { readingAgain = null; return disposed ? null : readNow(); });
      return readingAgain;
    }
    if (reading) return reading;
    const before = latest();
    const was = before && before.checked ? before.checked : {};
    reading = reader.read({ rollouts: rollouts(), checked: was, sessionsDir: path.join(claudeHome(), 'sessions'), jobsDir: path.join(claudeHome(), 'jobs'),
      lockDirs: lockDirs() }).then((r) => {
      reading = null;
      if (!r || disposed) return null;
      dropOwn(r);
      last = { ...r, at: now() };
      writeShared(last);
      apply(last);
      if (rowsKey(before) !== rowsKey(last) && typeof api.fireSessions === 'function') api.fireSessions({});
      return last;
    }, () => { reading = null; return null; });
    return reading;
  }
  /* What the session list's rows of the conversations not open here show of the work reading `r` found for them
     (rowFields), as one string to compare; no reading yet gives what a reading that found nothing gives. Work of a
     conversation the list has no row of, and other processes doing the same work of one it has, change nothing the
     list shows: a window then gives its rows again with no app-server (index.js quietRows). */
  const rowsKey = (r) => {
    if (!r) return '[]';
    const open = openIds();
    return JSON.stringify([...r.found].filter(([id]) => rowsShown.has(id) && !open.has(id)).map(([id, b]) => [id, rowFields(b)])
      .filter(([, f]) => f.hover).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)));
  };

  /* Notes what each open conversation has and what ended: from this window's reading younger than KEEP_MS, or the
     shared one younger than `shareMs`, else from /proc read now; `fresh` reads it now whatever there is. Resolves with
     whether /proc could be read. */
  function scan({ fresh = false, shareMs = SHARE_MS } = {}) {
    if (!can || disposed) return Promise.resolve(false);
    for (const id of [...children.keys()]) if (!openIds().has(id)) children.delete(id);
    if (!fresh) {
      if (last && now() - last.at < KEEP_MS) { apply(last); return Promise.resolve(true); }
      const sh = readShared();
      if (sh && now() - sh.at < shareMs) { apply(sh); return Promise.resolve(true); }
      if (last && now() - last.at < shareMs) { apply(last); return Promise.resolve(true); }
    }
    return readNow({ fresh }).then((r) => !!r);
  }

  /* Whether the timer may take a reading up to IDLE_SHARE_MS old: no window focused, the last reading read /proc, and
     no open conversation has done anything or written its rollout for QUIET_MS. */
  function idle() {
    if (typeof ctx.focused !== 'function') return false;
    let focused = true;
    try { focused = !!ctx.focused(); } catch (_) { focused = true; }
    if (focused || !latest()) return false;
    if (now() - activeAt < QUIET_MS) return false;
    for (const id of openIds()) {
      const c = convOf(id);
      if (c && (c.status === 'working' || c.turnRunning === true)) return false;
      const f = rolloutOf(id);
      if (!f) continue;
      try { if (now() - fs.statSync(f).mtimeMs < QUIET_MS) return false; } catch (_) { /* not written yet */ }
    }
    return true;
  }

  function take(id, found, family = NO_WORK()) {
    const s = stateOf(id);
    s.found = found;
    s.family = family;
    const key = workKey(found, family);
    /* The session list too, whose row's hover names them. */
    if (key !== s.key) { s.key = key; fire(id); if (typeof api.fireSessions === 'function') api.fireSessions({ sessionId: id }); }
  }

  /* Sends the ends written down for conversation `id` in one notice of each kind, once it is open here and idle, the
     ends are due (dueAt()) and BATCH_MS has passed since its last notice of that kind. The timer and its next turn's end
     try again. */
  const telling = new Set();
  async function tell(id, store, text) {
    const conv = convOf(id);
    const mark = `${id}:${store === ends ? 'd' : 'b'}`;
    if (disposed || !conv || typeof conv.sendNotice !== 'function' || telling.has(mark)) return;
    if ((conv.status !== 'idle' && conv.turnRunning !== false) || now() - store.sentAt(id) < BATCH_MS) return;
    const pending = store.waiting().get(id) || [];
    if (!pending.length || now() < dueAt(pending)) return;
    telling.add(mark);
    try {
      const c = store.claim(id);
      if (!c.ends.length) return;
      if (!noticesOn()) { c.done(); return; }
      /* The ends from before the conversation was opened here are dropped: a session's by the time of its change, the
         others by when they were written down. */
      const since = openedAt.get(conv) || 0;
      const opened = c.ends.filter((e) => (Number(e.changedAt) || Number(e.at) || 0) >= since);
      if (opened.length < c.ends.length) api.log(`left running: ${c.ends.length - opened.length} end(s) of ${id} not told: they came before it was opened here`);
      /* A session the conversation stopped or removed after its change was written down. */
      const fresh = store === bgEnds ? opened.filter((e) => !ownStopped(id, e.job, e.kind)) : opened;
      if (fresh.length < opened.length) api.log(`left running: ${opened.length - fresh.length} change(s) of the claude --bg sessions of ${id} not told: it stopped or removed them itself`);
      if (!fresh.length) { c.done(); return; }
      const list = fresh.slice().sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0) || (a.pid || 0) - (b.pid || 0));
      const done = await conv.sendNotice(text(list));
      if (done === null) c.back();
      else { c.done(); store.markSent(id); }
    } finally { telling.delete(mark); }
  }
  const tellAll = (id) => Promise.all([tell(id, ends, noticeText), tell(id, bgEnds, (l) => claude.noticeText(l, noticeHead()))]).catch((e) => api.log(`left running notice: ${e.message}`));

  /* One timer, while the engine runs where /proc can be read: a reading every LEFT_EVERY_MS, the shared one while it is
     young enough, and the ends it shows told. */
  function sync() {
    if (timer || disposed || !can) return;
    timer = startTimer(() => Promise.resolve().then(() => scan({ shareMs: idle() ? IDLE_SHARE_MS : SHARE_MS }))
      .then(() => Promise.all([...openIds()].map(tellAll))).catch((e) => api.log(`left running: ${(e && e.message) || e}`)), LEFT_EVERY_MS);
    if (timer && typeof timer.unref === 'function') timer.unref();
  }
  sync();

  const strip = (e) => ({ pid: e.pid, command: e.command, startedAt: e.startedAt, ...(e.threadId ? { threadId: e.threadId } : {}) });
  const listed = (id) => {
    const s = state.get(id);
    if (!s) return { detached: [], runs: [], codexExec: [], workers: [], sessions: [] };
    const both = (k) => s.found[k].concat(s.family[k]);
    return {
      detached: both('detached').map(strip), runs: [], codexExec: both('codexExec').map(strip),
      workers: both('workers').map((e) => ({ ...strip(e), name: e.name, sessionId: e.sessionId, state: e.state })),
      sessions: both('sessions').map((e) => ({ pid: e.pid, job: e.job, startedAt: e.startedAt, name: e.name, sessionId: e.sessionId, state: e.state,
        ...(e.threadId ? { threadId: e.threadId } : {}) })),
    };
  };
  /* The entry of conversation `id`'s reading that `e` ({ pid, job?, threadId? }) is: its own or its sub-agents'. */
  const entryOf = (id, e) => {
    const s = state.get(id);
    if (!s) return null;
    const pid = Number(e.pid);
    const kinds = e.job ? ['sessions'] : ['detached', 'codexExec', 'workers'];
    for (const k of kinds) {
      for (const x of s.found[k]) if (x.pid === pid && (!e.job || x.job === e.job)) return { ...x, threadId: id };
      for (const x of s.family[k]) if (x.pid === pid && (!e.job || x.job === e.job) && (!e.threadId || x.threadId === String(e.threadId).toLowerCase())) return x;
    }
    return null;
  };
  /* The kinds a conversation not open here has, from reading `r`. */
  const kindsOf = (b) => [
    ...(b.commands.length ? ['command'] : []), ...(b.detached.length ? ['detached'] : []), ...(b.codexExec.length ? ['codexExec'] : []),
    ...(b.workers.length ? ['claudeWorker'] : []), ...(b.sessions.length ? ['claudeBg'] : [])];
  /* What the row of a conversation not open here shows of `b`, what a reading found of its work: a hover line for each
     kind, and how many of each still run; {} for none. */
  const rowFields = (b) => {
    const kinds = b ? kindsOf(b) : [];
    if (!kinds.length) return {};
    return { hover: KINDS.filter((k) => kinds.includes(k)).map((k) => HOVER_WORDS[k]),
      leftRunning: { detached: b.detached.length, codexExec: b.codexExec.length, workers: b.workers.length, sessions: b.sessions.length, commands: b.commands.length } };
  };

  return {
    engine: {
      /* fn({ sessionId }) when what an open conversation has left running outside Codex changes; { dispose }. */
      onDidChangeLeftRunning(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
      /* Reads /proc again now, for every open conversation; false where it cannot be read. */
      scanLeftRunning: () => scan({ fresh: true }),
    },
    conversation(conv) {
      const id = String(conv.id).toLowerCase();
      openedAt.set(conv, now());
      conv.on((ev) => {
        activeAt = now();
        if (ev.type === 'subagent' && ev.childId) {
          if (!children.has(id)) children.set(id, new Map());
          const kids = children.get(id);
          if (ev.status === 'running') kids.set(String(ev.childId), String(ev.title || kids.get(String(ev.childId)) || ''));
          else if (ev.status) kids.delete(String(ev.childId));
        }
        if (ev.type === 'turnStart') stateOf(id).ran = false;
        else if (ev.type === 'toolCall' && ev.name === 'shell') stateOf(id).ran = true;
        else if (ev.type === 'turnEnd') {
          const s = stateOf(id);
          const ran = s.ran;
          s.ran = false;
          setImmediate(() => { (ran ? scan({ fresh: true }) : Promise.resolve()).then(() => tellAll(id)); });
        }
      });
      /* What an earlier reading found of it, and the ends written down for it (tell() drops those from before it was
         opened here). */
      setImmediate(() => {
        if (disposed) return;
        const r = latest();
        if (r) apply(r);
        tellAll(id);
      });
      return {
        /* Promise of { detached, runs, codexExec, workers, sessions }: the conversation's detached commands and
           `codex exec`s as [{ pid, command, startedAt }], its `claude -p` workers with { name, sessionId, state } and
           its busy `claude --bg` sessions as [{ pid, job, startedAt, name, sessionId, state }], read from /proc ([]
           where it cannot be), then its sub-agents' with their `threadId`; `runs` is always []. */
        async detached() { await scan(); return listed(id); },
        /* Stops `entry`, one of detached()'s entries ({ pid, startedAt, threadId? }, with `job` for a claude --bg
           session): Promise of { ok, signalled, killed, said }. */
        async stopDetached(entry) {
          const e = entry && typeof entry === 'object' ? entry : {};
          if (!can) return { ok: false, signalled: [], killed: [], said: 'This cannot be stopped from here.' };
          let r;
          if (e.job) {
            const x = entryOf(id, e);
            r = x ? await stopSession({ proc, pid: x.pid, start: x.start, job: x.job, ...(ctx.run ? { run: ctx.run } : {}) }) : { ok: false, said: NOT_OURS };
            r = { signalled: [], killed: [], ...r };
          } else {
            const x = entryOf(id, e);
            r = await stopProcess({ proc, pid: e.pid, threadId: x ? x.threadId : id, startedAt: Number(e.startedAt) || 0,
              protect: api.ownServers().map((o) => o.pid), ...(ctx.kill ? { kill: ctx.kill } : {}) });
          }
          await scan({ fresh: true });
          return r;
        },
      };
    },
    /* For subagents.js: whether a command conversation `id` started still runs outside Codex, as the last reading of
       the machine found it; a reading older than ROW_MS is renewed for the next ask. */
    leftRunningOf(id) {
      if (!can) return false;
      const r = latest();
      if ((!r || now() - r.at > (Number.isFinite(ctx.leftRowMs) ? ctx.leftRowMs : ROW_MS)) && !disposed) readNow();
      const b = r && r.found.get(String(id || '').toLowerCase());
      return !!(b && (b.detached.length || b.codexExec.length || b.workers.length || b.sessions.length));
    },
    /* For pending.js: the detached commands, `codex exec`s, workers and sessions of conversation `id`, as the last
       reading found them, so that the host keeps the conversation open to tell it when they end. */
    pending(id) {
      const l = listed(String(id).toLowerCase());
      return [...l.detached, ...l.codexExec, ...l.workers].map((e) => ({ kind: 'command', label: String(e.command || '').split('\n')[0].slice(0, 80) || 'a command' }))
        .concat(l.sessions.map((e) => ({ kind: 'command', label: `claude --bg session ${e.job}${e.name ? ` ${e.name}` : ''}`.slice(0, 80) })));
    },
    /* For elsewhere.js: the lock list of the newest reading younger than `maxMs` ({ at, text }, text null when Codex's
       lock folder held no lock file), or null. */
    lockList(maxMs = SHARE_MS) {
      const r = can ? latest() : null;
      return r && now() - r.at < maxMs && r.locks !== undefined ? { at: r.at, text: r.locks } : null;
    },
    /* For elsewhere.js: a reading no older than SHARE_MS, this window's or another's. */
    renewReading: () => scan(),
    /* The hover of a listed row: one line for each kind of thing its conversation left running; for one not open here,
       what the last reading found, and how many of each with `leftRunning`. `t` is Codex's thread, whose rollout the
       readings look into for the claude --bg sessions it launched. */
    sessionInfo(info, t) {
      const key = String((info && info.id) || '').toLowerCase();
      if (t && typeof t.path === 'string' && t.path && THREAD_ID.test(key)) {
        rows.set(key, { path: t.path, at: (Number(t.updatedAt) || 0) * 1000 });
        while (rows.size > 2 * ROLLOUTS_MAX) rows.delete(rows.keys().next().value);
      }
      if (key) {
        rowsShown.delete(key);
        rowsShown.set(key, true);
        while (rowsShown.size > SHOWN_MAX) rowsShown.delete(rowsShown.keys().next().value);
      }
      const conv = key ? convOf(key) : null;
      const lines = (kinds) => KINDS.filter((k) => kinds.includes(k)).map((k) => HOVER_WORDS[k]);
      if (!conv) {
        if (!can || !key) return {};
        const r = latest();
        if ((!r || now() - r.at > (Number.isFinite(ctx.leftRowMs) ? ctx.leftRowMs : ROW_MS)) && !disposed) readNow();
        return rowFields(r && r.found.get(key));
      }
      const kinds = [];
      if ((children.get(key) || new Map()).size) kinds.push('subagent');
      if ((typeof conv.backgroundWork === 'function' ? conv.backgroundWork() : []).length) kinds.push('command');
      const l = listed(key);
      if (l.detached.length) kinds.push('detached');
      if (l.codexExec.length) kinds.push('codexExec');
      if (l.workers.length) kinds.push('claudeWorker');
      if (l.sessions.length) kinds.push('claudeBg');
      return kinds.length ? { hover: lines(kinds) } : {};
    },
    /* Show Status: what this window's Codex conversations run and left running, the detached commands as the last
       reading found them (scanLeftRunning() reads again). */
    status() {
      const rows2 = [];
      const inTurn = [];
      const work = [];
      for (const c of api.open.values()) {
        for (const b of typeof c.turnCommands === 'function' ? c.turnCommands() : []) inTurn.push({ c, command: b.command, at: b.startedMs, pid: b.pid || 0 });
        for (const b of typeof c.backgroundWork === 'function' ? c.backgroundWork() : []) work.push({ c, command: b.command, at: b.startedMs, pid: b.pid || 0 });
      }
      const listOf = (l) => (l.length ? l.sort((a, b) => a.at - b.at)
        .map((w) => `${String(w.command || '').slice(0, 60)} (${w.pid ? `pid ${w.pid}, ` : ''}since ${timeOf(w.at)} UTC, in ${w.c.title || w.c.id})`).join('; ') : 'none');
      rows2.push(`Commands Codex runs in a turn now: ${listOf(inTurn)}`);
      rows2.push(`Commands Codex still runs after their turn: ${listOf(work)}`);
      if (!can) { rows2.push('Commands that left Codex: not looked for on this system (it has no /proc)'); return rows2; }
      const away = [];
      for (const [id, s] of state) {
        const c = convOf(id);
        for (const k of ['detached', 'codexExec', 'workers', 'sessions']) {
          for (const e of s.found[k].concat(s.family[k])) away.push({ c, id, e: { ...e, command: k === 'sessions' ? `claude --bg session ${e.job}` : e.command } });
        }
      }
      rows2.push(`Commands that left Codex: ${away.length ? away.sort((a, b) => a.e.startedAt - b.e.startedAt)
        .map((x) => `${x.e.command.slice(0, 60)} (pid ${x.e.pid}, since ${x.e.startedAt ? `${timeOf(x.e.startedAt)} UTC` : 'an unknown time'}, in ${(x.c && x.c.title) || x.id}${x.e.threadId ? `, by its sub-agent ${x.e.threadId}` : ''})`).join('; ') : 'none'}`);
      const r = latest();
      const open = openIds();
      const others = r ? [...r.found].filter(([id]) => !open.has(id)).flatMap(([id, b]) => b.detached.concat(b.codexExec, b.workers).map((e) => ({ id, e }))
        .concat(b.sessions.map((e) => ({ id, e: { ...e, command: `claude --bg session ${e.job}` } })))) : [];
      rows2.push(`Commands that left Codex in conversations not open here: ${!r ? 'not read yet'
        : `${others.length ? others.sort((a, b) => a.e.startedAt - b.e.startedAt).slice(0, 10).map((x) => `${x.e.command.slice(0, 60)} (pid ${x.e.pid}, in ${x.id})`).join('; ') : 'none'}`
          + ` (the reading this machine's windows share, of ${timeOf(r.at)} UTC)`}`);
      return rows2;
    },
    dispose() {
      disposed = true;
      reader.dispose();
      if (timer) stopTimer(timer);
      timer = null;
      listeners.clear();
      state.clear();
      children.clear();
    },
  };
}

module.exports = { create, createReader, scanThreads, scanThreadsPlain, commandProcesses, commandProcessesAway, HOVER_WORDS, KINDS, ownedProcess, stopProcess, stopSession, noticeText, isCodexExec, envValue,
  LEFT_EVERY_MS, SHARE_MS, IDLE_SHARE_MS, QUIET_MS, BATCH_MS, BATCH_QUIET_MS, BATCH_MAX_MS, KEEP_MS };
