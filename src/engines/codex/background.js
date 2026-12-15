// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation open in this window started that has left Codex and still runs. Codex sets
 * CODEX_THREAD_ID to the thread's id in the environment of every command it runs; whatever such a command starts
 * inherits it, and /proc/<pid>/environ keeps the environment a process started with. So on Linux a process outside
 * every codex and claude process that carries an open conversation's id is that conversation's work. The kinds:
 *
 *   detached   a shell or `timeout` by argv[0] (`nohup … &` from a shell that has since exited, a script), or the
 *              leader of a session of its own (`setsid <program>`). Only the top of each tree is listed. A leader
 *              with a word after its program's name that starts with `__`, the form tools' helper modes take
 *              (`<tool> __otel-server`), is the tool's helper, not the conversation's work.
 *   codexExec  a `codex exec`.
 *
 * A command Codex itself still runs after its turn is a child of the app-server, and the conversation has it from
 * Codex (backgroundWork() in src/engines/codex/conversation.js), so it is not listed here. Codex does not say which
 * process runs such a command (thread/backgroundTerminals/list gives no osPid), so commandProcesses() finds the
 * processes under this window's app-servers that Codex started for a conversation, for the conversation to name each
 * command's process.
 *
 * /proc is read when a turn that ran a command ends, when the page asks (detached()), every RECHECK_MS while some
 * open conversation has detached work, and when the session list is read and the last reading is older than ROW_MS.
 * A reading covers every conversation on the machine, and the windows share it: each writes the one it made to
 * <storage folder>/left-running/<machine>/reading.json (machines that share a home folder share the storage folder,
 * and a pid means something only on its own machine), and a window that would read /proc takes that file instead while
 * it is younger than SHARE_MS, unless it needs the processes as they are now (a turn that ran a command ended, a
 * stop). One reading serves every open conversation for KEEP_MS, and each process's environment is read once while it
 * keeps its start time and name. A reading goes through every process on the machine, tens of milliseconds where
 * thousands run, so it runs in a worker thread (this file, started with WORKER_MARK), and in the extension host only
 * where no worker can start. A process whose environment cannot be read (another user's) is skipped. Other systems
 * have no such list.
 *
 * When a reading no longer finds a detached command that an earlier one listed, and notices are on
 * (ctx.codexSettings().detachedEndNotices, which the token mode decides), the conversation is told with a turn of its
 * own (sendNotice()) once it is idle, at most once every BATCH_MS; ends that come meanwhile wait for the next. This
 * extension did not start the process, so its exit code cannot be known.
 *
 * A conversation's sub-agents, at any depth (src/engines/codex/subagent-work.js kinOf), are its own as well: what a
 * reading finds of theirs is listed with its own, each with the sub-agent's `threadId`, and stopped as its own; the end
 * of one is no notice to this conversation, since the command was the sub-agent's.
 *
 * A listed row of a conversation open here gets `hover`, a line for each thing it left running: what it is
 * (HOVER_WORDS), then the command or the sub-agent's name: the commands Codex still runs after their turn, the
 * ones that left Codex, the `codex exec`s and the sub-agents still running, at most HOVER_MAX lines. A row of a
 * conversation not open here gets, from the last reading, the lines of what left Codex and its `codex exec`s, and
 * `leftRunning`, { detached, codexExec }, how many of each still run.
 *
 * stopDetached() signals one of them and the processes under it that carry the conversation's id: SIGTERM, and SIGKILL
 * to any still there GRACE_MS later. Its start time must still be the one the reading found, so a pid the system has
 * since given to another process is left alone, and this extension host and the app-servers are never signalled.
 */
const fs = require('fs');
const path = require('path');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { NOTICE_HEAD } = require('./conversation');

const WORKER_MARK = 'agent-tower-codex-left-running';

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
const RECHECK_MS = 12000;
/* How long another window's reading stands for this one's, and how old the reading the session list's rows take may
   be before /proc is read again for them. */
const SHARE_MS = 10000;
const ROW_MS = 60000;
const SHARE_DIR = 'left-running';
/* A reading's file is read again at most this often for the rows of one listing. */
const SHARED_READ_MS = 1000;
const BATCH_MS = 60000;
const GRACE_MS = 3000;
const POLL_MS = 100;
/* The reading and the check before a stop compute a start time the same way; the slack covers only rounding. */
const START_SLACK_MS = 1000;
const MAX_TREE = 200;
/* What a row's hover says of each thing its conversation left running, before its command or name. */
const HOVER_WORDS = Object.freeze({
  subagent: 'A sub-agent is still running',
  command: 'A background command is still running',
  detached: 'A command it detached is still running',
  codexExec: 'A codex exec it started is still running',
});
/* The protocol's limits for a row's hover (docs/protocol.md Session.hover). */
const HOVER_MAX = 6;
const HOVER_LINE_MAX = 200;

const readText = (file) => { try { return fs.readFileSync(file, 'latin1'); } catch (_) { return null; } };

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

/* { comm, state, ppid, sid, start } from /proc/<pid>/stat, `start` in clock ticks after boot, or null. */
function statOf(proc, pid) {
  const s = readStat(path.join(proc, String(pid), 'stat'));
  if (!s) return null;
  const open = s.indexOf('('), close = s.lastIndexOf(')');
  if (open < 0 || close < open) return null;
  const rest = s.slice(close + 2).split(' ');
  return { comm: s.slice(open + 1, close), state: rest[0] || '', ppid: Number(rest[1]) || 0, sid: Number(rest[3]) || 0, start: rest[19] || '' };
}

function bootMs(proc) {
  const m = /^btime (\d+)$/m.exec(readText(path.join(proc, 'stat')) || '');
  return m ? Number(m[1]) * 1000 : 0;
}

const startMsOf = (st, boot) => (boot && st && st.start ? Math.round(boot + (Number(st.start) / TICKS) * 1000) : 0);
const argvOf = (proc, pid) => (readText(path.join(proc, String(pid), 'cmdline')) || '').split('\0').filter((a, i, all) => a || i < all.length - 1);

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

/*
 * One reading of `proc` for the conversations whose ids (lower case) are in `want`, or for every conversation when
 * `want` is null: a Map from each id that has any
 * to { detached, codexExec }, each a list of { pid, start, startedAt, command }, oldest first, at most MAX_LISTED.
 * `environs` maps a pid to { start, comm, id } from earlier readings. Returns null when /proc cannot be read.
 */
function scanThreads({ proc = '/proc', want, environs = null }) {
  let names;
  try { names = fs.readdirSync(proc).filter((n) => /^\d+$/.test(n)); } catch (_) { return null; }
  const all = new Map();
  for (const n of names) { const st = statOf(proc, n); if (st) all.set(Number(n), st); }
  const comm = (pid) => (all.get(pid) || {}).comm;
  const memo = new Map();
  /* Whether a codex or claude process is among the ancestors of `pid`, not counting itself. */
  const under = (pid) => {
    const trail = [];
    let found = false;
    for (let p = (all.get(pid) || {}).ppid, hops = 0; p > 1 && hops < MAX_DEPTH; hops++) {
      if (memo.has(p)) { found = memo.get(p); break; }
      trail.push(p);
      if (AGENTS.has(comm(p))) { found = true; break; }
      const info = all.get(p);
      if (!info) break;
      p = info.ppid;
    }
    for (const p of trail) memo.set(p, found);
    return found;
  };
  const threadOf = (pid) => {
    const st = all.get(pid);
    const kept = environs && st ? environs.get(pid) : null;
    if (kept && kept.start === st.start && kept.comm === st.comm) return kept.id;
    const id = envValue(readText(path.join(proc, String(pid), 'environ')), THREAD_KEY).toLowerCase();
    if (environs && st) environs.set(pid, { start: st.start, comm: st.comm, id });
    return id;
  };
  const boot = bootMs(proc);
  const counted = new Map();
  const execs = [];
  for (const [pid, st] of all) {
    if (st.state === 'Z' || st.state === 'X' || comm(st.ppid) === 'codex' || under(pid)) continue;
    const agent = AGENTS.has(st.comm);
    if (agent && st.comm !== 'codex') continue;
    const id = threadOf(pid);
    if (!THREAD_ID.test(id) || (want && !want.has(id))) continue;
    const argv = argvOf(proc, pid);
    if (agent) { if (isCodexExec(argv)) execs.push([pid, id, argv]); continue; }
    if (!STARTERS.has(path.basename(argv[0] || ''))) {
      if (st.sid !== pid || argv.slice(1).some((a) => a.startsWith('__'))) continue;
    }
    counted.set(pid, { id, argv });
  }
  if (environs) for (const [pid, kept] of environs) { const st = all.get(pid); if (!st || st.start !== kept.start || st.comm !== kept.comm) environs.delete(pid); }
  const entry = (pid, argv) => ({ pid, start: all.get(pid).start, startedAt: startMsOf(all.get(pid), boot), command: argv.join(' ').slice(0, CMD_MAX) });
  const out = new Map();
  const bucket = (id) => { if (!out.has(id)) out.set(id, { detached: [], codexExec: [] }); return out.get(id); };
  for (const [pid, { id, argv }] of counted) {
    let top = true;
    for (let q = (all.get(pid) || {}).ppid, hops = 0; q > 1 && hops < MAX_DEPTH; hops++) {
      if (counted.has(q) && counted.get(q).id === id) { top = false; break; }
      const info = all.get(q);
      if (!info) break;
      q = info.ppid;
    }
    if (top) bucket(id).detached.push(entry(pid, argv));
  }
  for (const [pid, id, argv] of execs) bucket(id).codexExec.push(entry(pid, argv));
  const order = (a, b) => a.startedAt - b.startedAt || a.pid - b.pid;
  for (const b of out.values()) {
    b.detached = b.detached.sort(order).slice(0, MAX_LISTED);
    b.codexExec = b.codexExec.sort(order).slice(0, MAX_LISTED);
  }
  return out;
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

/* The notice for `ends`, [{ pid, startedAt, endedAt, command }]: what it is, then a line for each command. */
function noticeText(ends) {
  const one = ends.length === 1;
  const head = one
    ? `${NOTICE_HEAD} a command this conversation left running detached is no longer running. Its exit code cannot be known; look at its output if you need the result.`
    : `${NOTICE_HEAD} ${ends.length} commands this conversation left running detached are no longer running. Their exit codes cannot be known; look at their output if you need the results.`;
  const lines = ends.map((e) => `- ${String(e.command || '').slice(0, 300)} (pid ${e.pid}, started ${e.startedAt ? utc(e.startedAt) : 'at an unknown time'}`
    + `${e.startedAt && e.endedAt ? `, ran for about ${span(e.endedAt - e.startedAt)}` : ''})`);
  return [head, ...lines].join('\n');
}

/*
 * The processes stopping `pid` signals: [{ pid, start }], `pid` first, then the processes under it that carry
 * `threadId`; [] when `pid` is not that conversation's process now. `startedAt` 0 skips the start time check.
 */
function ownedTree({ proc = '/proc', pid, threadId, startedAt = 0, protect = [] }) {
  const root = Math.floor(Number(pid));
  const id = String(threadId || '').toLowerCase();
  if (!THREAD_ID.test(id) || !(root > 1)) return [];
  const carries = (p) => envValue(readText(path.join(proc, String(p), 'environ')), THREAD_KEY).toLowerCase() === id;
  const guarded = new Set([process.pid, process.ppid, ...protect].map(Number).filter((p) => p > 0));
  const st = statOf(proc, root);
  if (!st || st.state === 'Z' || guarded.has(root) || !carries(root)) return [];
  const at = startMsOf(st, bootMs(proc));
  if (Number(startedAt) > 0 && at && Math.abs(at - Number(startedAt)) > START_SLACK_MS) return [];
  let names = [];
  try { names = fs.readdirSync(proc).filter((n) => /^\d+$/.test(n)); } catch (_) { names = []; }
  const kids = new Map();
  for (const n of names) {
    const s = statOf(proc, n);
    if (!s || s.state === 'Z') continue;
    if (!kids.has(s.ppid)) kids.set(s.ppid, []);
    kids.get(s.ppid).push({ pid: Number(n), start: s.start });
  }
  const out = [{ pid: root, start: st.start }];
  const seen = new Set([root]);
  const queue = [root];
  while (queue.length && out.length < MAX_TREE) {
    for (const k of kids.get(queue.shift()) || []) {
      if (seen.has(k.pid) || guarded.has(k.pid)) continue;
      seen.add(k.pid);
      queue.push(k.pid);
      if (carries(k.pid)) out.push(k);
    }
  }
  return out;
}

/*
 * The processes Codex runs for thread `threadId` under the app-servers `roots` (their pids): each child of a codex
 * process of those trees that carries the thread's CODEX_THREAD_ID, as [{ pid, start, startedAt, argv }], oldest first.
 * The trees are walked through codex processes and what starts them (a launcher), not into the commands. [] where /proc
 * cannot be read.
 */
function commandProcesses({ proc = '/proc', roots = [], threadId }) {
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
        if (envValue(readText(path.join(proc, String(k), 'environ')), THREAD_KEY).toLowerCase() === id) {
          out.push({ pid: k, start: st.start, startedAt: startMsOf(st, boot), argv: argvOf(proc, k) });
        }
        continue;
      }
      queue.push(k);
    }
  }
  return out.sort((a, b) => a.startedAt - b.startedAt || a.pid - b.pid);
}

const NOT_OURS = 'It has already ended, or it is no longer a process of this conversation.';

/* Stops ownedTree()'s processes: { ok, signalled, killed, said }, `said` a sentence for the user when nothing was
   stopped. `kill(pid, signal)` and `wait(ms)` are process.kill and a timer, which the checks replace. */
async function stopProcess({ proc = '/proc', kill = (p, sig) => process.kill(p, sig), wait = (ms) => new Promise((r) => setTimeout(r, ms)), graceMs = GRACE_MS, ...rest }) {
  const tree = ownedTree({ proc, ...rest });
  if (!tree.length) return { ok: false, signalled: [], killed: [], said: NOT_OURS };
  const there = (t) => { const s = statOf(proc, t.pid); return !!s && s.state !== 'Z' && s.start === t.start; };
  const signalled = [];
  for (const t of tree) {
    try { kill(t.pid, 'SIGTERM'); signalled.push(t.pid); } catch (e) {
      if (t === tree[0] && !(e && e.code === 'ESRCH')) return { ok: false, signalled, killed: [], said: `Process ${t.pid} could not be stopped: ${(e && e.message) || e}` };
    }
  }
  for (let waited = 0; waited < graceMs && tree.some(there); waited += POLL_MS) await wait(POLL_MS);
  const killed = [];
  for (const t of tree) {
    if (!there(t)) continue;
    try { kill(t.pid, 'SIGKILL'); killed.push(t.pid); } catch (_) { /* it ended meanwhile */ }
  }
  return { ok: true, signalled, killed, said: '' };
}

function supported(proc) {
  try { return fs.statSync(path.join(proc, 'self')).isDirectory(); } catch (_) { return false; }
}

const timeOf = (ms) => new Date(ms).toISOString().slice(11, 19);

/* Readings of `proc` in a worker thread, or here where none can start: read(want) resolves with scanThreads()'s
   answer. */
function createReader(proc, log) {
  const environs = new Map();
  const waiting = new Map();
  let worker = null;
  let broken = false;
  let seq = 0;
  const here = (want) => scanThreads({ proc, want, environs });
  const start = () => {
    try {
      worker = new Worker(__filename, { workerData: { mark: WORKER_MARK } });
      worker.unref();
      worker.on('message', (m) => {
        const w = waiting.get(m && m.seq);
        if (w) { waiting.delete(m.seq); w(m.found ? new Map(m.found) : null); }
      });
      const fail = (e) => {
        if (e && e.message) log(`left running reader: ${e.message}`);
        worker = null;
        broken = true;
        for (const w of waiting.values()) w(undefined);
        waiting.clear();
      };
      worker.on('error', fail);
      worker.on('exit', () => fail(null));
    } catch (e) { log(`left running reader: ${e.message}`); worker = null; broken = true; }
  };
  return {
    read(want) {
      if (!worker && !broken) start();
      if (!worker) return Promise.resolve(here(want));
      return new Promise((resolve) => {
        const n = ++seq;
        waiting.set(n, (found) => resolve(found === undefined ? here(want) : found));
        worker.postMessage({ seq: n, proc, want: want ? [...want] : null });
      });
    },
    dispose() {
      broken = true;
      const w = worker;
      worker = null;
      waiting.clear();
      if (w) w.terminate().catch(() => {});
    },
  };
}

/*
 * ctx (src/engines/codex/index.js) may also give, for the checks: proc (the /proc folder), now(), timers
 * ({ setInterval, clearInterval }), kill(pid, signal) and wait(ms) for stopDetached(), leftRowMs (in place of
 * ROW_MS), and platform (in place of process.platform: without proc, /proc is read only on Linux).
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
  /* Per conversation id: { found: { detached, codexExec }, family (the same of its sub-agents, each entry with
     threadId), seen (key -> detached entry), ends (waiting for a notice), toldAt, key (of the last list told), ran (a
     command ran in its running turn) }. */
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

  const noticesOn = () => {
    try { return !!(typeof ctx.codexSettings === 'function' && (ctx.codexSettings() || {}).detachedEndNotices === true); } catch (_) { return false; }
  };
  const fire = (id) => { for (const fn of [...listeners]) { try { fn({ sessionId: id }); } catch (e) { api.log(`left running listener: ${e.message}`); } } };
  /* The key take() gives a reading that found nothing for a conversation, so that a first such reading is no change. */
  const NOTHING_FOUND = JSON.stringify([[], [], [], []]);
  const stateOf = (id) => {
    if (!state.has(id)) state.set(id, { found: { detached: [], codexExec: [] }, family: { detached: [], codexExec: [] }, seen: new Map(), ends: [], toldAt: 0, key: NOTHING_FOUND, ran: false });
    return state.get(id);
  };
  /* The sub-agents of open conversation `id`, in lower case (subagent-work.js). */
  const kinOf = (id) => {
    const f = (api.features || []).find((x) => x && typeof x.kinOf === 'function');
    try { return f ? f.kinOf(id).map((k) => String(k).toLowerCase()) : []; } catch (_) { return []; }
  };
  /* What reading `r` found of the sub-agents of conversation `id`, each entry with its sub-agent's threadId. */
  const familyIn = (r, id) => {
    const out = { detached: [], codexExec: [] };
    for (const k of kinOf(id)) {
      const b = r.found.get(k);
      if (!b) continue;
      for (const e of b.detached) out.detached.push({ ...e, threadId: k });
      for (const e of b.codexExec) out.codexExec.push({ ...e, threadId: k });
    }
    return out;
  };
  const openIds = () => new Set([...api.open.keys()].map((k) => String(k).toLowerCase()));
  const convOf = (id) => { for (const [k, c] of api.open) if (String(k).toLowerCase() === id) return c; return null; };

  /* ── the reading the windows of this machine share ── */
  const shareDir = ctx.storageDir ? require('./holders').recordFolder(path.join(ctx.storageDir, SHARE_DIR)) : '';
  const shareFile = shareDir ? path.join(shareDir, 'reading.json') : '';
  let shared = { checkedAt: 0, reading: null };
  /* The reading in the shared file, { at, found }, or null; the file is read at most every SHARED_READ_MS. */
  function readShared() {
    if (!shareFile) return null;
    if (now() - shared.checkedAt < SHARED_READ_MS) return shared.reading;
    let reading = null;
    try {
      const d = JSON.parse(fs.readFileSync(shareFile, 'utf8'));
      if (d && Number(d.at) > 0 && Array.isArray(d.found)) reading = { at: Number(d.at), found: new Map(d.found) };
    } catch (_) { reading = null; }
    shared = { checkedAt: now(), reading };
    return reading;
  }
  function writeShared(r) {
    if (!shareFile) return;
    try {
      fs.mkdirSync(shareDir, { recursive: true });
      const tmp = `${shareFile}.${process.pid}`;
      fs.writeFileSync(tmp, JSON.stringify({ at: r.at, found: [...r.found] }));
      fs.renameSync(tmp, shareFile);
      shared = { checkedAt: now(), reading: r };
    } catch (e) { api.log(`left running: the shared reading could not be written: ${e.message}`); }
  }
  /* The newest reading at hand, this window's or the shared one, or null. */
  const latest = () => {
    const sh = readShared();
    return sh && (!last || sh.at > last.at) ? sh : last;
  };
  /* What `r` found for each open conversation, and the timer for what still runs. */
  function apply(r) {
    const open = openIds();
    for (const id of open) take(id, r.found.get(id) || { detached: [], codexExec: [] }, familyIn(r, id));
    sync();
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
    reading = reader.read(null).then((found) => {
      reading = null;
      if (!found || disposed) return null;
      last = { at: now(), found };
      writeShared(last);
      apply(last);
      if (rowsKey(before) !== rowsKey(last) && typeof api.fireSessions === 'function') api.fireSessions({});
      return last;
    }, () => { reading = null; return null; });
    return reading;
  }
  /* The pids of the work a reading found for the conversations not open here, as one string to compare; no reading yet
     gives what a reading that found nothing gives. */
  const rowsKey = (r) => {
    if (!r) return '[]';
    const open = openIds();
    return JSON.stringify([...r.found].filter(([id]) => !open.has(id)).map(([id, b]) => [id, b.detached.map((e) => e.pid), b.codexExec.map((e) => e.pid)]));
  };

  /* Notes what each open conversation has and what ended: from this window's reading younger than KEEP_MS, or the
     shared one younger than SHARE_MS, else from /proc read now; `fresh` reads it now whatever there is. Resolves with
     whether /proc could be read. */
  function scan({ fresh = false } = {}) {
    if (!can || disposed) return Promise.resolve(false);
    const want = openIds();
    for (const id of [...state.keys()]) if (!want.has(id)) state.delete(id);
    for (const id of [...children.keys()]) if (!want.has(id)) children.delete(id);
    if (!want.size) { sync(); return Promise.resolve(false); }
    if (!fresh) {
      if (last && now() - last.at < KEEP_MS) { apply(last); return Promise.resolve(true); }
      const sh = readShared();
      if (sh && now() - sh.at < SHARE_MS) { apply(sh); return Promise.resolve(true); }
    }
    return readNow({ fresh }).then((r) => !!r);
  }

  function take(id, found, family = { detached: [], codexExec: [] }) {
    const s = stateOf(id);
    const live = new Map(found.detached.map((e) => [`${e.pid}:${e.start}`, e]));
    for (const [k, e] of s.seen) {
      if (live.has(k)) continue;
      s.seen.delete(k);
      if (noticesOn()) s.ends.push({ ...e, endedAt: now() });
    }
    for (const [k, e] of live) if (!s.seen.has(k)) s.seen.set(k, e);
    s.found = found;
    s.family = family;
    const key = JSON.stringify([found.detached, found.codexExec, family.detached, family.codexExec].map((l) => l.map((e) => `${e.pid}:${e.start}`)));
    /* The session list too, whose row's hover names them. */
    if (key !== s.key) { s.key = key; fire(id); if (typeof api.fireSessions === 'function') api.fireSessions({ sessionId: id }); }
    if (s.ends.length) setImmediate(() => tell(id));
  }

  /* Sends the ends waiting for conversation `id` in one notice, once it is idle and BATCH_MS has passed since its
     last one. Its next turn's end tries again. */
  async function tell(id) {
    const s = state.get(id);
    const conv = convOf(id);
    if (disposed || !s || !s.ends.length || !conv || typeof conv.sendNotice !== 'function') return;
    if (!noticesOn()) { s.ends = []; return; }
    if ((conv.status !== 'idle' && conv.turnRunning !== false) || now() - s.toldAt < BATCH_MS) return;
    const ends = s.ends.slice().sort((a, b) => a.startedAt - b.startedAt || a.pid - b.pid);
    s.toldAt = now();
    s.ends = [];
    const done = await conv.sendNotice(noticeText(ends));
    if (done === null) { s.ends = ends.concat(s.ends); s.toldAt = 0; }
  }

  /* One timer, while some open conversation or one of its sub-agents has detached work, to notice when it ends. */
  function sync() {
    const busy = [...state.values()].some((s) => s.seen.size || s.ends.length || s.family.detached.length);
    if (busy && !timer && !disposed) {
      timer = startTimer(() => { scan({ fresh: true }).then(() => { for (const id of state.keys()) tell(id); }); }, RECHECK_MS);
      if (timer && typeof timer.unref === 'function') timer.unref();
    } else if (!busy && timer) { stopTimer(timer); timer = null; }
  }

  const listed = (id) => {
    const s = state.get(id);
    const strip = (e) => ({ pid: e.pid, command: e.command, startedAt: e.startedAt, ...(e.threadId ? { threadId: e.threadId } : {}) });
    return s ? { detached: s.found.detached.concat(s.family.detached).map(strip), runs: [], codexExec: s.found.codexExec.concat(s.family.codexExec).map(strip) }
      : { detached: [], runs: [], codexExec: [] };
  };
  /* The thread whose process `e` is, { pid, startedAt?, threadId? } of conversation `id`'s detached(): the sub-agent's
     its reading found it under, else the conversation's own. */
  const ownerOf = (id, e) => {
    const s = state.get(id);
    const fam = s ? s.family.detached.concat(s.family.codexExec) : [];
    const hit = fam.find((x) => x.pid === Number(e.pid) && (!e.threadId || x.threadId === String(e.threadId).toLowerCase()));
    return hit ? hit.threadId : id;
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
      conv.on((ev) => {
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
          setImmediate(() => { (ran ? scan({ fresh: true }) : Promise.resolve()).then(() => tell(id)); });
        }
      });
      return {
        /* Promise of { detached, runs, codexExec }: the conversation's detached commands and `codex exec`s as
           [{ pid, command, startedAt }], read from /proc ([] where it cannot be), then its sub-agents' with their
           `threadId`; `runs` is always []. */
        async detached() { await scan(); return listed(id); },
        /* Stops `entry`, one of detached()'s detached commands or `codex exec`s: Promise of { ok, signalled,
           killed, said }. */
        async stopDetached(entry) {
          const e = entry && typeof entry === 'object' ? entry : {};
          if (!can) return { ok: false, signalled: [], killed: [], said: 'This cannot be stopped from here.' };
          const r = await stopProcess({ proc, pid: e.pid, threadId: ownerOf(id, e), startedAt: Number(e.startedAt) || 0,
            protect: api.ownServers().map((o) => o.pid), ...(ctx.kill ? { kill: ctx.kill } : {}), ...(ctx.wait ? { wait: ctx.wait } : {}) });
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
      return !!(b && (b.detached.length || b.codexExec.length));
    },
    /* For pending.js: the detached commands and `codex exec`s of conversation `id`, as the last reading found them, so
       that the host keeps the conversation open to tell it when they end. */
    pending(id) {
      const l = listed(String(id).toLowerCase());
      return [...l.detached, ...l.codexExec].map((e) => ({ kind: 'command', label: String(e.command || '').split('\n')[0].slice(0, 80) || 'a command' }));
    },
    /* The hover of a listed row: what its conversation left running, each as one line; for one not open here, what the
       last reading found, and how many of each with `leftRunning`. */
    sessionInfo(info) {
      const key = String((info && info.id) || '').toLowerCase();
      const conv = key ? convOf(key) : null;
      const line = (kind, what) => `${HOVER_WORDS[kind]}: ${String(what || '').split('\n')[0]}`.slice(0, HOVER_LINE_MAX);
      if (!conv) {
        if (!can || !key) return {};
        const r = latest();
        if ((!r || now() - r.at > (Number.isFinite(ctx.leftRowMs) ? ctx.leftRowMs : ROW_MS)) && !disposed) readNow();
        const b = r && r.found.get(key);
        if (!b || (!b.detached.length && !b.codexExec.length)) return {};
        const rows = [...b.detached.map((e) => line('detached', e.command)), ...b.codexExec.map((e) => line('codexExec', e.command))];
        return { hover: rows.slice(0, HOVER_MAX), leftRunning: { detached: b.detached.length, codexExec: b.codexExec.length } };
      }
      const lines = [];
      for (const title of (children.get(key) || new Map()).values()) lines.push(line('subagent', title || 'unnamed'));
      for (const b of typeof conv.backgroundWork === 'function' ? conv.backgroundWork() : []) lines.push(line('command', b.command));
      const l = listed(key);
      for (const e of l.detached) lines.push(line('detached', e.command));
      for (const e of l.codexExec) lines.push(line('codexExec', e.command));
      return lines.length ? { hover: lines.slice(0, HOVER_MAX) } : {};
    },
    /* Show Status: what this window's Codex conversations left running, the detached commands as the last reading
       found them (scanLeftRunning() reads again). */
    status() {
      const rows = [];
      const work = [];
      for (const c of api.open.values()) {
        for (const b of typeof c.backgroundWork === 'function' ? c.backgroundWork() : []) work.push({ c, command: b.command, at: b.startedMs, pid: b.pid || 0 });
      }
      rows.push(`Commands Codex still runs after their turn: ${work.length ? work.sort((a, b) => a.at - b.at)
        .map((w) => `${w.command.slice(0, 60)} (${w.pid ? `pid ${w.pid}, ` : ''}since ${timeOf(w.at)} UTC, in ${w.c.title || w.c.id})`).join('; ') : 'none'}`);
      if (!can) { rows.push('Commands that left Codex: not looked for on this system (it has no /proc)'); return rows; }
      const away = [];
      for (const [id, s] of state) {
        const c = convOf(id);
        for (const e of s.found.detached.concat(s.found.codexExec, s.family.detached, s.family.codexExec)) away.push({ c, id, e });
      }
      rows.push(`Commands that left Codex: ${away.length ? away.sort((a, b) => a.e.startedAt - b.e.startedAt)
        .map((x) => `${x.e.command.slice(0, 60)} (pid ${x.e.pid}, since ${x.e.startedAt ? `${timeOf(x.e.startedAt)} UTC` : 'an unknown time'}, in ${(x.c && x.c.title) || x.id}${x.e.threadId ? `, by its sub-agent ${x.e.threadId}` : ''})`).join('; ') : 'none'}`);
      const r = latest();
      const open = openIds();
      const others = r ? [...r.found].filter(([id]) => !open.has(id)).flatMap(([id, b]) => b.detached.concat(b.codexExec).map((e) => ({ id, e }))) : [];
      rows.push(`Commands that left Codex in conversations not open here: ${!r ? 'not read yet'
        : `${others.length ? others.sort((a, b) => a.e.startedAt - b.e.startedAt).slice(0, 10).map((x) => `${x.e.command.slice(0, 60)} (pid ${x.e.pid}, in ${x.id})`).join('; ') : 'none'}`
          + ` (the reading this machine's windows share, of ${timeOf(r.at)} UTC)`}`);
      return rows;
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

/* In the worker thread: each message { seq, proc, want } is answered with { seq, found }, found as scanThreads()'s Map
   in entries, or null. */
if (!isMainThread && workerData && workerData.mark === WORKER_MARK) {
  const environs = new Map();
  parentPort.on('message', (m) => {
    let found = null;
    try { found = scanThreads({ proc: m.proc, want: Array.isArray(m.want) ? new Set(m.want) : null, environs }); } catch (_) { found = null; }
    parentPort.postMessage({ seq: m.seq, found: found ? [...found] : null });
  });
}

module.exports = { create, scanThreads, commandProcesses, HOVER_WORDS, ownedTree, stopProcess, noticeText, isCodexExec, envValue, RECHECK_MS, BATCH_MS, KEEP_MS, GRACE_MS };
