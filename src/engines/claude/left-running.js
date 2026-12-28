// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code conversation started that runs outside Claude Code's own processes, on Linux: the commands it left
 * detached, and the `claude -p` workers it started. Both are found in /proc; other systems have no such list.
 *
 * The Bash tool puts the conversation's id in CLAUDE_CODE_SESSION_ID and its claude process in CLAUDE_PID, and a
 * process keeps the environment it started with in /proc/<pid>/environ. A command started with `setsid`, or with
 * `nohup … &` from a shell that has since exited, is under no claude process any more but still carries both. Outside
 * every claude process, these count as the conversation's detached commands:
 *
 *   shell    a shell or `timeout`, by argv[0] rather than the name in stat (`setsid nohup bash -c '…'`, a script)
 *   leader   any other program that leads a session of its own, which is what `setsid` makes of a command
 *
 * Only the top of each tree is listed: what a detached script starts is the script's. A claude process is one named
 * claude or one with a session record (~/.claude/sessions/<pid>.json); a process whose environment names another Claude
 * Code folder (CLAUDE_CONFIG_DIR, else $HOME/.claude) is another home's and is skipped.
 *
 * A leader is the conversation's only when one of its Bash commands from the half hour before the leader started names
 * the program (namedBy), and never when one of the program's arguments starts with `__`, the form a tool's own helper
 * mode takes (`<tool> __otel-server`): tools and hooks start such servers on the way, and they carry whichever
 * conversation's id started them. A shell or `timeout` is always the conversation's; whether its program was named
 * decides only whether its end is worth a notice (`ran`).
 *
 * A command names a program when the program's name appears anywhere in it, since work is often started through a
 * script or a build that names it some other way. The text of a document the command writes with a here-document
 * (notes, a report) does not count: a conversation can write about a program it never ran, such as an uploader of usage
 * data that a tool it runs starts with setsid as it exits, which carries the conversation's id too. A Bash tool shell
 * left outside its claude process runs one of the conversation's commands and counts as named. A process whose command
 * line reads as empty has started to exit and is not counted.
 *
 * A `claude -p` worker is a live process with a session record whose entrypoint starts with `sdk-` and whose kind is
 * not 'bg'. Its launcher is, in this order: the conversation of the detached command whose tree holds it (the shell a
 * launch like `( setsid nohup claude -p … & )` leaves is the worker's wrapper, and is left out of the detached list); the
 * claude process its CLAUDE_PID names, which must have started before it; or the CLAUDE_CODE_SESSION_ID it was started
 * with. So a worker whose session id was never printed is found all the same. A command a worker left detached carries
 * the worker's id, and is listed for the worker's launcher with `byWorker`.
 *
 * A scan reads every process's stat, the environment of each of this user's, and the session records, in a child
 * process with a time limit (src/proc-scan.js says why; a scan that does not finish in time gives the last one of the
 * same Claude Code folder), which reads each environment afresh; scan() shares one
 * reading of a Claude Code folder among its callers for KEEP_MS, but a scan a tracker was asked for (after a Bash call)
 * takes only a reading begun since. createTracker() is one conversation's side of it: it turns the scans into `background`
 * events (kind 'detached' and 'worker'), PendingItems, and what stopping one stops (stop.js stopProcess).
 *
 * Other systems have no /proc, so there only workers are found, and only those whose session ids the conversation's
 * Bash commands gave (background.js workerIdsIn(), passed to the tracker's named()): namedSnapshot() reads their
 * session records and lists a worker while its process runs with the record's start time. On macOS the start comes
 * from ps (processes.js startOf); on Windows a PowerShell run gives the process's creation time and command line
 * (winprocs.js), and a process created after the record was written is a later one with the same pid.
 */
const fs = require('fs');
const path = require('path');
const { claudeRecordElsewhere } = require('./machine');
const { startOf, sameStart, argsOf } = require('./processes');
const { windowsTable } = require('./winprocs');
const procScan = require('../../proc-scan');

const SESSION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SESSION_KEY = Buffer.from('CLAUDE_CODE_SESSION_ID=', 'latin1');
const CONFIG_KEY = Buffer.from('CLAUDE_CONFIG_DIR=', 'latin1');
const HOME_KEY = Buffer.from('HOME=', 'latin1');
const PID_KEY = Buffer.from('CLAUDE_PID=', 'latin1');
const STARTERS = new Set(['bash', 'sh', 'dash', 'zsh', 'ksh', 'timeout']);
/* In the command of a Bash tool shell: the snapshot of the user's shell that Claude Code has it run first. */
const SNAPSHOT = /shell-snapshots/i;
const MAX_DEPTH = 64;
const MAX_TREE = 2000;
/* How many /proc files are read at once. */
const BATCH = 128;
/* /proc's clock ticks per second (USER_HZ), the unit of a stat file's start time. */
const TICKS = 100;
/* How long one scan serves every caller. */
const KEEP_MS = 2000;
const MAX_COMMAND = 1000;
const TITLE_PART = 60;
/* How many of each kind one conversation lists. */
const MAX_LISTED = 20;

/* ---------- reading /proc ---------- */

const read = (file, enc) => fs.promises.readFile(file, enc).catch(() => null);
async function inBatches(items, fn) {
  for (let i = 0; i < items.length; i += BATCH) await Promise.all(items.slice(i, i + BATCH).map((x, j) => fn(x, j)));
}
/* A stat line is read into one of BATCH small buffers: /proc reports a size of 0, and readFile would read each in 64 KB
   chunks. The buffers belong to one reading of /proc (`buffers`): two readings at once, as two conversations' trackers
   make them, would otherwise read into the same buffer while the other's read is under way. */
const STAT_BYTES = 1024;
async function readStat(file, buffers, slot) {
  const buf = buffers[slot] || (buffers[slot] = Buffer.alloc(STAT_BYTES));
  let fh;
  try {
    fh = await fs.promises.open(file, 'r');
    const { bytesRead } = await fh.read(buf, 0, STAT_BYTES, 0);
    return buf.toString('latin1', 0, bytesRead);
  } catch (_) { return null; } finally { if (fh) await fh.close().catch(() => {}); }
}

/* { comm, state, ppid, pgrp, session, start } from a stat line, `start` in clock ticks after boot, or null. */
function parseStat(s) {
  if (!s) return null;
  const open = s.indexOf('('), close = s.lastIndexOf(')');
  if (open < 0 || close < open) return null;
  const f = s.slice(close + 2).split(' ');
  if (f.length < 20) return null;
  return { comm: s.slice(open + 1, close), state: f[0], ppid: Number(f[1]) || 0, pgrp: Number(f[2]) || 0, session: Number(f[3]) || 0, start: f[19] || '' };
}

/* pid -> parseStat() for every process of `proc`. */
async function processes(proc) {
  const out = new Map();
  let names;
  try { names = (await fs.promises.readdir(proc)).filter((n) => /^\d+$/.test(n)); } catch (_) { return out; }
  const buffers = [];
  await inBatches(names, async (n, slot) => {
    const st = parseStat(await readStat(path.join(proc, n, 'stat'), buffers, slot));
    if (st) out.set(Number(n), st);
  });
  return out;
}

/* The stat of one process, read at once, or null. */
function statNow(pid, proc = '/proc') {
  try { return parseStat(fs.readFileSync(path.join(proc, String(pid), 'stat'), 'latin1')); } catch (_) { return null; }
}

async function bootMs(proc) {
  const m = /^btime (\d+)$/m.exec((await read(path.join(proc, 'stat'), 'latin1')) || '');
  return m ? Number(m[1]) * 1000 : 0;
}
const startMsOf = (boot, start) => (boot && /^\d+$/.test(String(start)) ? boot + Math.round((Number(start) * 1000) / TICKS) : 0);

/* The value of `key` in an environment block, or ''. */
function envValue(env, key) {
  if (!env) return '';
  for (let at = env.indexOf(key); at !== -1; at = env.indexOf(key, at + 1)) {
    if (at > 0 && env[at - 1] !== 0) continue;
    const end = env.indexOf(0, at);
    return env.toString('latin1', at + key.length, end === -1 ? env.length : end);
  }
  return '';
}

/* A folder with its symbolic links resolved; one that does not exist yet through its parent. */
const canonical = new Map();
function canon(p) {
  if (!canonical.has(p)) {
    let c;
    try { c = fs.realpathSync.native(p); } catch (_) {
      try { c = path.join(fs.realpathSync.native(path.dirname(p)), path.basename(p)); } catch (_e) { c = path.resolve(p); }
    }
    if (canonical.size > 64) canonical.clear();
    canonical.set(p, c);
  }
  return canonical.get(p);
}
/* Whether a process's environment names Claude Code folder `home`; one that names none counts as the same. */
function sameHome(env, home) {
  if (!home) return true;
  const config = envValue(env, CONFIG_KEY), own = envValue(env, HOME_KEY);
  const dir = config || (own ? path.join(own, '.claude') : '');
  return !dir || canon(dir) === canon(home);
}

/* ---------- command lines ---------- */

/* A program started through the dynamic loader by hand is shown without the loader and its options. */
const LOADER = /^ld(-linux)?[\w.-]*\.so(\.\d+)*$/;
const LOADER_OPTIONS = new Set(['--library-path', '--argv0', '--preload', '--audit', '--glibc-hwcaps-prepend', '--glibc-hwcaps-mask']);
function argvOf(args) {
  let a = String(args || '').split('\0').filter(Boolean);
  if (a.length > 1 && LOADER.test(path.basename(a[0]))) {
    let i = 1;
    while (i < a.length && a[i].startsWith('--')) i += LOADER_OPTIONS.has(a[i]) ? 2 : 1;
    if (i < a.length) a = a.slice(i);
  }
  return a;
}
const commandOf = (args) => argvOf(args).join(' ').replace(/\s+/g, ' ').trim().slice(0, MAX_COMMAND);

/*
 * The title of a command's card: the program and the one argument that tells what it runs, the whole command line being
 * the card's hover text. A Bash tool shell's title is the command it was given (inside `eval '…'`); another shell's -c
 * string follows the shell's name; with perl -e, python -c or node -e the last argument after the program text that is
 * not an option is named instead; `timeout` is followed by the command it limits; otherwise the first argument that is
 * not an option. A path shows its last part, and each part is cut to TITLE_PART characters.
 */
const INLINE = new Set(['-e', '-E', '-c', '--eval']);
const cutTo = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}\u2026` : s);
const firstLine = (s) => cutTo(String(s).split('\n').map((l) => l.trim()).filter(Boolean)[0] || '', TITLE_PART);
const argPart = (s) => cutTo(/[\\/]/.test(s) && !/\s/.test(s) ? path.basename(s.replace(/[\\/]+$/, '')) || s : s, TITLE_PART);
function evaled(c) {
  if (!SNAPSHOT.test(c)) return null;
  const e = /\beval '((?:[^']|'\\'')*)'/.exec(c);
  if (e) return e[1].replace(/'\\''/g, "'");
  const after = /shell-snapshots[\\/]\S+(?:\s+2>\/dev\/null\s+\|\|\s+true)?\s+&&\s+([\s\S]+)$/.exec(c);
  return after ? after[1] : null;
}
function titleOfArgv(a) {
  if (!a.length) return '';
  const prog = path.basename(a[0]), rest = a.slice(1);
  if (prog === 'timeout') {
    const at = rest.findIndex((x) => !x.startsWith('-'));
    return at >= 0 && at + 1 < rest.length ? titleOfArgv(rest.slice(at + 1)) : prog;
  }
  if (STARTERS.has(prog)) {
    const c = rest.findIndex((x) => /^-[a-z]*c$/.test(x));
    if (c >= 0 && typeof rest[c + 1] === 'string') {
      const ran = evaled(rest[c + 1]);
      return ran !== null ? firstLine(ran) : `${prog} -c ${firstLine(rest[c + 1])}`;
    }
  }
  if (rest.length >= 2 && INLINE.has(rest[0])) {
    const named = rest.slice(2).filter((x) => !x.startsWith('-')).pop();
    return named ? `${prog} ${rest[0]} \u2026 ${argPart(named)}` : `${prog} ${rest[0]} ${firstLine(rest[1])}`;
  }
  const first = rest.find((x) => !x.startsWith('-'));
  return first ? `${prog} ${argPart(first)}` : prog;
}
const titleOf = (args) => titleOfArgv(argvOf(args));

/* ---------- whose work a leader is ---------- */

/* Launchers and interpreters: the program they run is the word after them. */
const LAUNCHERS = new Set(['bash', 'sh', 'dash', 'zsh', 'ksh', 'timeout', 'nohup', 'setsid', 'env', 'nice', 'stdbuf',
  'python', 'python3', 'node', 'perl', 'ruby']);
/* The command that detaches a job runs at most this long before the job starts. */
const RAN_BEFORE_MS = 30 * 60000;
const RAN_SLACK_MS = 5000;
/* How much of a transcript's end is read when the job's start time is not known, and at most. */
const RAN_BYTES = 2 * 1024 * 1024;
const CHUNK_BYTES = 1024 * 1024;
const MAX_BYTES = 128 * 1024 * 1024;
const TIME = /"timestamp":"([^"]+)"/;

/* The names of the program a command runs, without the launchers in front of it; empty when it names only launchers. */
function programNames(command) {
  const words = String(command).split(/\s+/).filter((w) => w && !w.startsWith('-') && !/^\d+[smhd]?$/.test(w));
  const names = [];
  for (const w of words.slice(0, 4)) {
    const base = path.basename(w);
    if (base.length > 1) names.push(base);
    if (!LAUNCHERS.has(base)) break;
  }
  return names.filter((n) => !LAUNCHERS.has(n));
}

/*
 * A line that starts a here-document `cat` or `tee` writes to a document file: notes, a report, data. A script it writes
 * keeps its text, since the conversation may run it next, and so does one the line pipes into another program, which
 * may be a shell that runs it. `<<<` is a here-string, which has no body to leave out.
 */
const HEREDOC = /(?<!<)<<(?!<)-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1/;
const WRITER = /^[\s({]*(?:\S*\/)?(?:cat|tee)\b/;
const DOCUMENT = /(?:>>?\s*|\btee\s+(?:-a\s+)?)(['"]?)[^\s'"|;&<>]+\.(?:md|markdown|txt|rst|adoc|json|jsonl|ya?ml|toml|csv|tsv|html?|xml|log)\1(?=[\s;|&)<>]|$)/i;
const PIPE = /(?:^|[^|])\|(?!\|)/;

/* Command text `command` without the bodies of the here-documents it writes to document files. */
function withoutDocuments(command) {
  const s = String(command);
  if (s.indexOf('<<') === -1) return s;
  const lines = s.split('\n'), kept = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    kept.push(line);
    const h = HEREDOC.exec(line);
    if (!h || !WRITER.test(line) || !DOCUMENT.test(line) || PIPE.test(line)) continue;
    const tabs = /<<-/.test(h[0]);
    let j = i + 1;
    while (j < lines.length && (tabs ? lines[j].replace(/^\t+/, '') : lines[j]) !== h[2]) j++;
    i = j;
  }
  return kept.join('\n');
}

function lineNames(line, names) {
  if (line.indexOf('"tool_use"') === -1) return false;
  let r;
  try { r = JSON.parse(line); } catch (_) { return false; }
  const content = r && r.message && Array.isArray(r.message.content) ? r.message.content : [];
  for (const b of content) {
    const c = b && b.type === 'tool_use' && b.input && typeof b.input.command === 'string' ? b.input.command : '';
    if (!c || !names.some((n) => c.includes(n))) continue;
    const text = withoutDocuments(c);
    if (names.some((n) => text.includes(n))) return true;
  }
  return false;
}

/*
 * Whether one of the Bash commands in transcript `file` from RAN_BEFORE_MS before `startedAt` to RAN_SLACK_MS after it
 * names the program `command` runs, read back from the end until a line older than that, or MAX_BYTES. Without a start
 * time, any command in the last RAN_BYTES counts. True for a command that names only launchers and where it cannot be
 * told (a transcript that cannot be read, MAX_BYTES read without an answer); false without a transcript. False for an
 * empty command line, which names no program, and true for a Bash tool shell, which runs one of the conversation's
 * commands itself.
 */
function namedBy(file, command, startedAt = 0, { maxBytes = MAX_BYTES, chunkBytes = CHUNK_BYTES } = {}) {
  if (!String(command || '').trim()) return false;
  if (SNAPSHOT.test(command)) return true;
  const names = programNames(command);
  if (!names.length) return true;
  if (!file) return false;
  const from = startedAt > 0 ? startedAt - RAN_BEFORE_MS : 0, to = startedAt > 0 ? startedAt + RAN_SLACK_MS : Infinity;
  const limit = startedAt > 0 ? maxBytes : RAN_BYTES;
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    let pos = fs.fstatSync(fd).size, done = 0, carry = Buffer.alloc(0);
    while (pos > 0) {
      if (done >= limit) return startedAt > 0;
      const n = Math.min(chunkBytes, pos, limit - done);
      const buf = Buffer.alloc(n);
      const got = fs.readSync(fd, buf, 0, n, pos - n);
      pos -= n; done += n;
      const all = Buffer.concat([buf.subarray(0, got), carry]);
      let cut = 0;
      if (pos > 0) {
        /* The first line may have begun in the chunk before: it is kept for the next read. */
        cut = all.indexOf(10) + 1;
        if (cut === 0) { carry = all; continue; }
        carry = all.subarray(0, cut);
      }
      const lines = all.subarray(cut).toString('utf8').split('\n');
      let older = false;
      for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i];
        if (!line) continue;
        const t = TIME.exec(line), at = t ? Date.parse(t[1]) : NaN;
        if (Number.isFinite(at) && at < from) { older = true; continue; }
        if (Number.isFinite(at) && at > to) continue;
        if (lineNames(line, names)) return true;
      }
      if (older) return false;
    }
    return false;
  } catch (e) { return !(e && e.code === 'ENOENT'); } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch (_) { /* closed */ } }
}

/* Whether a program's arguments include one of the `__` subcommands tools keep for themselves. */
const internal = (command) => String(command).split(/\s+/).slice(1).some((w) => /^__[A-Za-z0-9]/.test(w));

/* ---------- how a worker ended ---------- */

/* How much of the end of a worker's transcript is read for its last record. */
const END_BYTES = 512 * 1024;

/*
 * Whether the worker whose transcript is `file` finished its turn before it ended:
 * its last message, of the user or of Claude and not a subagent's, is a reply with no
 * tool call. null when the transcript has no such record or cannot be read.
 */
function workerFinished(file, { bytes = END_BYTES } = {}) {
  if (!file) return null;
  let text = '', fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size, from = Math.max(0, size - bytes);
    const buf = Buffer.alloc(size - from);
    const got = fs.readSync(fd, buf, 0, buf.length, from);
    text = buf.toString('utf8', 0, got);
    if (from > 0) text = text.slice(text.indexOf('\n') + 1);
  } catch (_) { return null; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch (_) { /* closed */ } }
  const lines = text.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (!line || (line.indexOf('"assistant"') === -1 && line.indexOf('"user"') === -1)) continue;
    let r;
    try { r = JSON.parse(line); } catch (_) { continue; }
    if (!r || r.isSidechain || (r.type !== 'assistant' && r.type !== 'user')) continue;
    const blocks = r.message && Array.isArray(r.message.content) ? r.message.content : [];
    return r.type === 'assistant' && !blocks.some((b) => b && b.type === 'tool_use');
  }
  return null;
}

/* ---------- the session records ---------- */

const isWorkerRecord = (r) => !!r && /^sdk-/.test(r.entrypoint || '') && r.kind !== 'bg' && SESSION.test(r.sessionId || '');

/* The session records of Claude Code folder `home` whose process runs now with the record's start time, by pid. A
   record another machine sharing the home folder wrote names a pid of that machine, and is not one of them. */
function liveRecords(home, procs) {
  const out = new Map();
  let names = [];
  try { names = fs.readdirSync(path.join(home, 'sessions')).filter((n) => /^\d+\.json$/.test(n)); } catch (_) { return out; }
  for (const n of names) {
    let d;
    try { d = JSON.parse(fs.readFileSync(path.join(home, 'sessions', n), 'utf8')); } catch (_) { continue; }
    if (!d || !Number.isInteger(d.pid) || d.pid <= 1 || claudeRecordElsewhere(d.pidDomain)) continue;
    const p = procs.get(d.pid);
    if (!p || p.state === 'Z' || p.state === 'X') continue;
    if (d.procStart !== undefined && d.procStart !== null && d.procStart !== '' && String(d.procStart) !== String(p.start)) continue;
    out.set(d.pid, d);
  }
  return out;
}

/* ---------- one scan ---------- */

/* Each process's verdict, keyed by pid, start time, name, session and whether it is under a claude process. */
const NONE = Object.freeze({ id: '' });
const verdicts = new Map();

/*
 * One reading of `proc` for Claude Code folder `home`: { at, jobs, workers }.
 *   jobs     { session, pid, start, startedAt, kind: 'shell' | 'leader', command, title, workers? }, the top of each tree
 *            of detached commands, `workers` the session ids of the workers its tree holds
 *   workers  { id, pid, start, startedAt, launcher, name, status, procStart }, every live worker; `launcher` '' when
 *            none is known
 * Made here: what the child process of src/proc-scan.js runs (its job `claudeLeftRunning`). `uid`, `ownerOf` and `skip`
 * are its readable()'s, which decide whose environments and command lines are read.
 */
async function snapshot({ proc = '/proc', home = '', now = Date.now, uid, ownerOf, skip } = {}) {
  const may = (pid) => procScan.readable(proc, pid, { uid, ownerOf, skip });
  const procs = await processes(proc);
  const out = { at: now(), jobs: [], workers: [] };
  if (!procs.size) return out;
  const records = liveRecords(home, procs);
  const isClaude = (pid) => records.has(pid) || (procs.get(pid) || {}).comm === 'claude';
  const memo = new Map();
  const under = (pid) => {
    const trail = [];
    let found = false;
    for (let p = pid, hops = 0; p > 1 && hops < MAX_DEPTH; hops++) {
      if (memo.has(p)) { found = memo.get(p); break; }
      trail.push(p);
      if (isClaude(p)) { found = true; break; }
      const info = procs.get(p);
      if (!info) break;
      p = info.ppid;
    }
    for (const p of trail) memo.set(p, found);
    return found;
  };
  const outside = new Map();
  const keep = new Map();
  const candidates = [...procs].filter(([pid, p]) => p.state !== 'Z' && p.state !== 'X' && !isClaude(pid) && !under(p.ppid) && may(pid));
  await inBatches(candidates, async ([pid, p]) => {
    const key = `${proc}\0${pid}:${p.start}:${p.comm}:${p.session}`;
    let found = verdicts.get(key);
    if (found === undefined) {
      found = NONE;
      const env = await read(path.join(proc, String(pid), 'environ'));
      const sid = envValue(env, SESSION_KEY);
      if (SESSION.test(sid) && sameHome(env, home)) {
        const args = (await read(path.join(proc, String(pid), 'cmdline'), 'latin1')) || '';
        /* Empty once the process has started to exit, as a short-lived one can be between the two reads: it is not
           counted, and is read again on the next scan if it is still there. */
        if (!args.replace(/\0/g, '')) return;
        const shell = STARTERS.has(path.basename(args.split('\0')[0]));
        const kind = shell ? 'shell' : p.session === pid ? 'leader' : '';
        if (kind) found = { id: sid.toLowerCase(), kind, command: commandOf(args), title: titleOf(args) };
      }
    }
    keep.set(key, found);
    if (found.id) outside.set(pid, found);
  });
  verdicts.clear();
  for (const [k, v] of keep) verdicts.set(k, v);
  const boot = await bootMs(proc);
  for (const [pid, f] of outside) {
    let top = pid;
    for (let q = procs.get(pid).ppid, hops = 0; q > 1 && hops < MAX_DEPTH; hops++) {
      const o = outside.get(q);
      if (o && o.id === f.id) top = q;
      const info = procs.get(q);
      if (!info) break;
      q = info.ppid;
    }
    if (top !== pid) continue;
    const start = procs.get(pid).start;
    out.jobs.push({ session: f.id, pid, start: String(start), startedAt: startMsOf(boot, start), kind: f.kind, command: f.command, title: f.title });
  }
  const workerRecords = [...records.values()].filter(isWorkerRecord);
  const inJob = new Map();
  if (out.jobs.length && workerRecords.length) {
    const kids = new Map();
    for (const [pid, p] of procs) { if (!kids.has(p.ppid)) kids.set(p.ppid, []); kids.get(p.ppid).push(pid); }
    for (const j of out.jobs) {
      const found = [], stack = [j.pid];
      for (let seen = 0; stack.length && seen < MAX_TREE; seen++) {
        const pid = stack.pop();
        for (const k of kids.get(pid) || []) {
          const r = records.get(k);
          if (r) { if (isWorkerRecord(r)) found.push(r.sessionId.toLowerCase()); continue; }
          stack.push(k);
        }
      }
      if (!found.length) continue;
      j.workers = found;
      for (const w of found) if (!inJob.has(w)) inJob.set(w, j.session);
    }
  }
  await inBatches(workerRecords, async (r) => {
    const id = r.sessionId.toLowerCase();
    let launcher = inJob.get(id) || '';
    const mine = may(r.pid);
    const env = launcher || !mine ? null : await read(path.join(proc, String(r.pid), 'environ'));
    if (!launcher) {
      const l = records.get(Number(envValue(env, PID_KEY)));
      const a = l && procs.get(l.pid), b = procs.get(r.pid);
      if (l && l !== r && SESSION.test(l.sessionId || '') && a && b && Number(a.start) <= Number(b.start)) launcher = l.sessionId.toLowerCase();
    }
    if (!launcher) {
      const sid = envValue(env, SESSION_KEY).toLowerCase();
      if (SESSION.test(sid) && sid !== id) launcher = sid;
    }
    const p = procs.get(r.pid);
    const args = (mine && (await read(path.join(proc, String(r.pid), 'cmdline'), 'latin1'))) || '';
    out.workers.push({ id, pid: r.pid, start: String(p ? p.start : ''), startedAt: Number(r.startedAt) > 0 ? Number(r.startedAt) : startMsOf(boot, p && p.start),
      launcher, name: typeof r.name === 'string' ? r.name : '', status: typeof r.status === 'string' ? r.status : '', procStart: String(r.procStart || ''),
      command: commandOf(args) });
  });
  out.jobs.sort((a, b) => a.startedAt - b.startedAt || a.pid - b.pid);
  out.workers.sort((a, b) => a.startedAt - b.startedAt || a.pid - b.pid);
  return out;
}

/* Promise of snapshot()'s answer for `proc` and `home`, made in a child process by `runner` (src/proc-scan.js, this
   process's by default), with `at` the time it was asked for; null when it did not finish in time or could not be made. */
async function snapshotAway({ proc = '/proc', home = '', now = Date.now, runner = procScan.runner() } = {}) {
  const at = now();
  const r = await runner.run('claudeLeftRunning', { proc, home });
  return r.ok && r.value && Array.isArray(r.value.jobs) ? { ...r.value, at } : null;
}

/*
 * A reading of Claude Code folder `home`, shared: a reading made less than KEEP_MS ago, or the one in progress, serves
 * every caller that does not ask for one begun at `since` or later. Resolves to snapshot()'s answer, made in a child
 * process (snapshotAway(), by `runner`) unless `take` gives another way; one that does not finish in time gives the last
 * one of that home, or an empty one. On a system other than Linux, or without a home, an empty one.
 */
function createScanner({ proc = '/proc', platform = process.platform, keepMs = KEEP_MS, now = Date.now, take = null, runner = null } = {}) {
  const made = take || ((o) => snapshotAway({ ...o, runner: runner || procScan.runner() }).then((r) => {
    if (!r) throw new Error('the reading did not finish');
    return r;
  }));
  const last = new Map();
  const good = new Map();
  return {
    scan(home, since = 0) {
      if (platform !== 'linux' || !home) return Promise.resolve({ at: now(), jobs: [], workers: [] });
      const was = last.get(home);
      if (was && was.began >= since && (was.running || now() - was.at < keepMs)) return was.promise;
      const e = { at: now(), began: now(), running: true, promise: null };
      e.promise = Promise.resolve().then(() => made({ proc, home, now })).then((r) => { good.set(home, r); return r; },
        () => good.get(home) || { at: now(), jobs: [], workers: [] })
        .then((r) => { e.running = false; e.at = now(); return r; });
      last.set(home, e);
      return e.promise;
    },
  };
}

let shared = null;
/* The one scanner of this process. */
const scanner = () => shared || (shared = createScanner());

/* ---------- workers by their session ids, off Linux ---------- */

/* ps -o lstart in the C locale and UTC, the form Claude Code keeps a start time in on macOS, whatever TZ is set to:
   "Sun Dec 13 21:25:44 2026". */
const LSTART = /^\s*[A-Za-z]{3}\s+([A-Za-z]{3})\s+(\d{1,2})\s+(\d{1,2}):(\d{2}):(\d{2})\s+(\d{4})\s*$/;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const START_SLACK_S = 2;
/* A Windows process created this long after its session record says the session started is a later process. */
const CREATED_AFTER_MS = 60000;

/*
 * Whether `now`, a start time processes.js startOf() read, and `kept`, a session record's procStart, are those of the
 * same process: processes.js sameStart(), which also reads a `kept` in ps's lstart form on macOS. true, false, or null
 * when it cannot be told.
 */
function startsMatch(now, kept, platform = process.platform) {
  const same = sameStart(now, kept, platform);
  if (same !== null || platform !== 'darwin') return same;
  const m = LSTART.exec(String(kept || ''));
  const month = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
  const a = Number(now);
  if (month < 0 || !Number.isFinite(a) || !String(now).trim()) return null;
  return Math.abs(a - Date.UTC(Number(m[6]), month, Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5])) / 1000) <= START_SLACK_S;
}

const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; } };
/* Command lines read with ps, by pid and start: a worker's does not change. */
const commands = new Map();

/*
 * The live workers among the session records of Claude Code folder `home` whose session ids are `ids`, as snapshot()
 * gives workers, with `launcher` the conversation that named them; `jobs` is empty. `alive`, `start`, `table` and
 * `args` are for the checks.
 */
async function namedSnapshot({ home = '', ids = [], launcher = '', platform = process.platform, alive = pidAlive, start = startOf,
  table = platform === 'win32' ? windowsTable() : null, args = (pid) => argsOf(pid, { platform }), now = Date.now } = {}) {
  const out = { at: now(), jobs: [], workers: [] };
  const want = new Set((ids || []).map((x) => String(x).toLowerCase()).filter((x) => SESSION.test(x)));
  if (!home || !want.size) return out;
  let names = [];
  try { names = fs.readdirSync(path.join(home, 'sessions')).filter((n) => /^\d+\.json$/.test(n)); } catch (_) { return out; }
  const found = [];
  for (const n of names) {
    let d;
    try { d = JSON.parse(fs.readFileSync(path.join(home, 'sessions', n), 'utf8')); } catch (_) { continue; }
    if (!isWorkerRecord(d) || !want.has(d.sessionId.toLowerCase()) || !Number.isInteger(d.pid) || d.pid <= 1) continue;
    if (claudeRecordElsewhere(d.pidDomain, { platform }) || !alive(d.pid)) continue;
    found.push(d);
  }
  if (table && found.length) { try { await table.fetch(found.map((d) => d.pid)); } catch (_) { /* told by peek() */ } }
  for (const d of found) {
    let st = '', command = '';
    if (platform === 'win32') {
      const info = table ? table.peek(d.pid) : undefined;
      if (info === null) continue;
      if (info) {
        if (Number(info.created) > 0 && Number(d.startedAt) > 0 && Number(info.created) > Number(d.startedAt) + CREATED_AFTER_MS) continue;
        st = String(info.created || '');
        command = String(info.args || '').replace(/\s+/g, ' ').trim().slice(0, MAX_COMMAND);
      }
    } else {
      st = String(start(d.pid, { platform }) || '');
      if (startsMatch(st, d.procStart, platform) === false) continue;
      const key = `${d.pid}:${st}`;
      if (!commands.has(key)) {
        if (commands.size > 64) commands.clear();
        commands.set(key, String(args(d.pid) || '').replace(/\s+/g, ' ').trim().slice(0, MAX_COMMAND));
      }
      command = commands.get(key);
    }
    out.workers.push({ id: d.sessionId.toLowerCase(), pid: d.pid, start: st, startedAt: Number(d.startedAt) > 0 ? Number(d.startedAt) : 0, launcher: String(launcher || '').toLowerCase(),
      name: typeof d.name === 'string' ? d.name : '', status: typeof d.status === 'string' ? d.status : '', procStart: String(d.procStart || ''), command });
  }
  out.workers.sort((a, b) => a.startedAt - b.startedAt || a.pid - b.pid);
  return out;
}

/* ---------- one conversation's side ---------- */

/* How soon after a Bash call a scan is due, and how often one is made while anything is listed. */
const SOON_MS = 1500;
const RECHECK_MS = 12000;
/* Off Linux, how long after a worker's session id was named its record is looked for while none is listed. */
const NAMED_WAIT_MS = 60000;
const MAX_NAMED = 50;

/*
 * The detached commands and workers of conversation `sessionId` (its folder `cwd`, Claude Code folder `home()`).
 * `transcript()` gives its transcript, by which a leader is judged. kick(ms) asks for a scan within `ms`; check() starts
 * one when it is due and returns the `background` events of what the last one changed:
 *
 *   { type: 'background', id: 'detached:<pid>:<start>', kind: 'detached', title, command, pid, startedAt, status,
 *     byWorker? (the session id of the worker of this conversation that left it), ran (whether a Bash command of the
 *     conversation named its program) }
 *   { type: 'background', id: 'worker:<session id>', kind: 'worker', title, command, sessionId, pid, startedAt, state
 *     (its record's status: busy, idle, shell), status }
 *
 * `status` is 'running' and then 'done', with `outcome` 'ended' (its exit code cannot be known) or 'stopped' when
 * stopped() said this extension stopped it. A worker's 'done' has `finished`, whether its transcript ends on a reply
 * with no tool call (workerFinished()), when its transcript has a message to tell by.
 *
 * Off Linux only workers are listed, those whose session ids named(ids) was given (`needsNames` is true there), read by
 * `scanNamed(home, ids, launcher)` (namedSnapshot()) soon after each new id and every RECHECK_MS while one is listed or
 * NAMED_WAIT_MS after the last new id.
 */
function createTracker({ sessionId, home, transcript = () => '', now = Date.now, scan = (h, since) => scanner().scan(h, since), judge = namedBy, platform = process.platform, proc = '/proc',
  scanNamed = (h, ids, launcher) => namedSnapshot({ home: h, ids, launcher, platform, now }) } = {}) {
  const own = String(sessionId || '').toLowerCase();
  const homeOf = typeof home === 'function' ? home : () => home;
  const listed = new Map();
  const judged = new Map();
  const stoppedHere = new Set();
  /* The conversation's workers seen so far: a command one left detached stays the conversation's after it ends. */
  const workersSeen = new Set();
  let dueAt = 0, lastAt = 0, inFlight = null, fresh = null;
  /* When the latest scan was asked for (kick()): the reading that answers it must have begun then or later, so that it
     sees what a Bash call just started rather than a reading of before it that another conversation's scan shares. */
  let askedAt = 0;
  const linux = platform === 'linux';
  /* Off Linux: the session ids of the workers the conversation's Bash commands started, and until when one is looked for. */
  const names = new Set();
  let namedUntil = 0;
  const on = () => SESSION.test(own) && (linux || names.size > 0);

  const eventOf = (e, status) => {
    const ev = { type: 'background', id: e.id, kind: e.kind, title: e.title, status, at: now(), pid: e.pid, startedAt: e.startedAt, command: e.command };
    if (e.kind === 'detached') { ev.ran = e.ran; if (e.byWorker) ev.byWorker = e.byWorker; }
    else { ev.sessionId = e.sessionId; ev.state = e.state; }
    if (status === 'done') ev.outcome = stoppedHere.has(e.id) ? 'stopped' : 'ended';
    if (status === 'done' && e.kind === 'worker') { const f = workerFinished(transcript(e.sessionId)); if (f !== null) ev.finished = f; }
    return ev;
  };

  /* The items of a scan that are this conversation's. */
  const mine = (snap) => {
    const out = new Map();
    const workers = snap.workers.filter((w) => w.launcher === own && w.id !== own);
    for (const w of workers) { workersSeen.add(w.id); if (workersSeen.size > 200) workersSeen.delete(workersSeen.values().next().value); }
    const mineWorkers = new Set([...workersSeen, ...workers.map((w) => w.id)]);
    for (const w of workers.slice(0, MAX_LISTED)) {
      out.set(`worker:${w.id}`, { id: `worker:${w.id}`, kind: 'worker', title: w.name || w.id.slice(0, 8), command: w.command, sessionId: w.id, pid: w.pid,
        start: w.start, startedAt: w.startedAt, state: w.status, procStart: w.procStart });
    }
    let n = 0;
    for (const j of snap.jobs) {
      const byWorker = mineWorkers.has(j.session) ? j.session : '';
      if (j.session !== own && !byWorker) continue;
      /* The shell a worker's launch leaves is the worker's wrapper. */
      if (Array.isArray(j.workers) && j.workers.some((w) => mineWorkers.has(w))) continue;
      const key = `${j.session}:${j.pid}:${j.start}`;
      let v = judged.get(key);
      if (!v) {
        const file = transcript(byWorker || own);
        const ran = judge(file, j.command, j.startedAt);
        v = { own: j.kind !== 'leader' || (ran && !internal(j.command)), ran };
        if (file || j.kind !== 'leader') judged.set(key, v);
      }
      if (!v.own) continue;
      if (++n > MAX_LISTED) break;
      const id = `detached:${j.pid}:${j.start}`;
      out.set(id, { id, kind: 'detached', title: j.title || j.command, command: j.command, pid: j.pid, start: j.start, startedAt: j.startedAt, ran: v.ran,
        ...(byWorker ? { byWorker } : {}), group: statNow(j.pid, proc) ? statNow(j.pid, proc).pgrp === j.pid : false, session: j.session });
    }
    return out;
  };

  /* The events of what changed between the items listed and those of `snap`. */
  const apply = (snap) => {
    const evs = [];
    const next = mine(snap);
    for (const [id, e] of listed) {
      if (next.has(id)) continue;
      /* A process the scan missed but that still runs with its start time has not ended. */
      const st = linux ? statNow(e.pid, proc) : null;
      if (st && String(st.start) === String(e.start)) { next.set(id, e); continue; }
      evs.push(eventOf(e, 'done'));
      stoppedHere.delete(id);
    }
    for (const [id, e] of next) {
      const was = listed.get(id);
      if (!was || (e.kind === 'worker' && (was.state !== e.state || was.title !== e.title))) evs.push(eventOf(e, 'running'));
    }
    listed.clear();
    for (const [id, e] of next) listed.set(id, e);
    for (const k of [...judged.keys()]) if (![...snap.jobs].some((j) => `${j.session}:${j.pid}:${j.start}` === k)) judged.delete(k);
    return evs;
  };

  const start = () => {
    if (inFlight || !on()) return;
    lastAt = now();
    dueAt = 0;
    const since = askedAt;
    askedAt = 0;
    inFlight = Promise.resolve().then(() => (linux ? scan(homeOf(), since) : scanNamed(homeOf(), [...names], own))).then((snap) => { fresh = snap; }, () => {})
      .then(() => { inFlight = null; });
  };
  const looking = () => !linux && now() < namedUntil;

  return {
    /* Asks for a scan within `ms`. */
    kick(ms = SOON_MS) { if (!on()) return; const at = now() + ms; if (!dueAt || at < dueAt) dueAt = at; askedAt = now(); },
    /* Whether the workers are found by their session ids (named()): everywhere but Linux. */
    needsNames: !linux,
    /* The session ids of workers a Bash command of the conversation started; off Linux their records are looked for. */
    named(ids) {
      if (linux) return;
      let added = false;
      for (const x of Array.isArray(ids) ? ids : []) {
        const id = String(x || '').toLowerCase();
        if (!SESSION.test(id) || id === own || names.has(id)) continue;
        names.add(id);
        added = true;
        if (names.size > MAX_NAMED) names.delete(names.values().next().value);
      }
      if (!added) return;
      namedUntil = now() + NAMED_WAIT_MS;
      this.kick();
    },
    /* The events of the last scan, and a new scan when one is due. */
    check() {
      const evs = fresh ? apply(fresh) : [];
      fresh = null;
      if (on() && !inFlight && ((dueAt && now() >= dueAt) || ((listed.size || looking()) && now() - lastAt >= RECHECK_MS))) start();
      return evs;
    },
    /* Whether check() can still learn something. */
    watching: () => on() && (!!inFlight || !!fresh || !!dueAt || listed.size > 0 || looking()),
    /* Waits for the scan in progress, for the checks. */
    settled: () => inFlight || Promise.resolve(),
    /* The PendingItems of what is listed: a detached command is a command, a worker a subagent. */
    pending: () => [...listed.values()].sort((a, b) => a.startedAt - b.startedAt).map((e) => ({ kind: e.kind === 'worker' ? 'subagent' : 'command', label: e.title })),
    /* What stopping item `id` stops (stop.js stopProcess), or null. */
    stoppable(id) {
      const e = listed.get(String(id || ''));
      if (!e) return null;
      if (e.kind === 'worker') return { kind: 'worker', pid: e.pid, start: e.start, sessionId: e.sessionId, procStart: e.procStart, home: homeOf() };
      return { kind: 'detached', pid: e.pid, start: e.start, session: e.session, group: e.group };
    },
    /* Item `id` was stopped from here: its end says so. */
    stopped(id) { if (listed.has(String(id || ''))) stoppedHere.add(String(id)); this.kick(300); },
    /* The items listed now, for the checks. */
    listed: () => [...listed.values()],
  };
}

module.exports = {
  snapshot, snapshotAway, createScanner, scanner, createTracker, processes, parseStat, statNow, liveRecords, envValue, sameHome, titleOf, commandOf, argvOf,
  namedBy, programNames, withoutDocuments, internal, isWorkerRecord, KEEP_MS, RECHECK_MS, SOON_MS, RAN_BEFORE_MS, RAN_SLACK_MS, MAX_LISTED,
  namedSnapshot, startsMatch, NAMED_WAIT_MS, workerFinished,
};
