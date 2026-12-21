// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The engine's stopProcess(sessionId, proc) (index.js), which the Supervisor panel's Stop the old process and the
 * supervisors' stop of an idle process whose window is gone use (src/supervisors/process-stop.js): stops one of the
 * processes that have conversation `sessionId` open, the one a session list row's `procs` entry `proc` names
 * (sessions.js processRow(): { pid, startedAt, kind, ... }), and no other, and says which background work stopped
 * with it.
 *
 * It is stopped only once found to be that process:
 *   - the program this engine runs the conversation in (conversation.js pid()), or the one a launcher it started runs:
 *     a child process the engine holds, whose pid names no other process while it runs. It is stopped as the
 *     conversation stops its program (conversation.js stop(): its input closes, and it is killed if it has not exited a
 *     few seconds later), so that the conversation knows it ended; a message sent to it later starts the program again.
 *     A process this engine runs for another conversation is not stopped.
 *   - another process: a session record (sessions/<pid>.json) of a Claude Code folder the channels use must still give
 *     the conversation's id, a pid domain that is this machine's (machine.js), the row's startedAt when the row has
 *     one, and a procStart that is the start time the process with that pid has now (left-running.js startsMatch()),
 *     which tells it from a later process given the same pid. One whose start cannot be compared (no procStart) is not
 *     stopped, nor a `claude --bg` session or a daemon's process, which Claude Code's daemon starts again, nor this
 *     process or one of its ancestors. On Windows, where no procStart is read, a PowerShell run made just before tells
 *     it from a later process by the record's startedAt (win-stop.js).
 *
 * The background work in it, `work` ([{ id, type, description, command }], at most MAX_WORK), is found in
 * the running tasks the process's last Stop hook recorded beside the conversation's plan (<id>.tasks in
 * a work plan plugin's data folder, record-background.py), while that file names this process, or one under it, and
 * this machine; else, on Linux, the Bash tool shells under the process, by the command each runs. The transcript gives
 * a task's command and the task of a shell's command, and a task it reports finished is left out.
 *
 * The process is then sent SIGTERM, and SIGKILL when it is still there GRACE_MS later; once it is gone, the Bash tool
 * shells it had that still run with the start time they had are stopped, each with its process group when it leads
 * one, else with the processes under it. The shells go after the process, not before: work that ends wakes an idle
 * conversation, so stopping them first would start a turn in the program about to be stopped. The process counts as
 * stopped once it is gone, read again for up to STOP_WAIT_MS after the SIGKILL. On Windows it is ended at once with the
 * processes under it, its shells among them (win-stop.js stopOnWindows()).
 *
 * Promise of { stopped: true, work, inbox? }, or { stopped: false, reason, work: [] } with `reason` a sentence for the log,
 * as src/supervisors/process-stop.js stop() takes it. `inbox` is the inbox socket of another process that still has the
 * conversation open, one this engine does not run (inboxOf()), where the conversation is told of the stop when this
 * engine cannot deliver to it.
 */
const fs = require('fs');
const path = require('path');
const { startOf, parentOf, descendsFrom } = require('./processes');
const { statNow, startsMatch } = require('./left-running');
const { isLocal, claudeRecordElsewhere } = require('./machine');
const { stopOnWindows } = require('./win-stop');
const procScan = require('../../proc-scan');

const GRACE_MS = 3000;
const STOP_WAIT_MS = 5000;
const POLL_MS = 100;
const MAX_WORK = 20;
const MAX_TEXT = 200;
const TAIL_BYTES = 8 * 1024 * 1024;
const MAX_TREE = 2000;
const MAX_DEPTH = 64;
const SESSION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TASK_ID = /^[A-Za-z0-9_-]{1,64}$/;
/* The data folders of the work plan plugin's copies (Agent Tower's and Claude Code Plus's), under <config>/plugins/data. */
const PLAN_DATA = /^agent-work-plan/;
const TASKS_SUFFIX = '.tasks';
const FINISHED = new Set(['completed', 'failed', 'killed']);
/* Session record kinds whose process Claude Code's daemon starts again when it is killed. */
const DAEMON_KINDS = new Set(['bg', 'daemon', 'daemon-worker']);
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh']);
/* A Bash tool shell's script: the snapshot of the user's shell it sources, then the command in single quotes for eval,
   each quote inside written as '\'' or as '"'"'; or the command after the snapshot's `&&`. */
const EVAL = /shell-snapshots[\\/][\s\S]*?\beval '((?:'\\''|'"'"'|[^'])*)'/;
const AFTER = /shell-snapshots[\\/]\S+(?:\s+2>\/dev\/null\s+\|\|\s+true)?\s+&&\s+([\s\S]+)$/;
const unquote = (s) => s.split(`'\\''`).join("'").split(`'"'"'`).join("'");

const ENDED = 'It has already ended.';
const NOT_TOLD = 'Its process cannot be told from a later one with the same pid, so it is not stopped.';

const str = (v) => (typeof v === 'string' ? v : '');
const clip = (s, n = MAX_TEXT) => { const t = str(s).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 3)}...` : t; };
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; } };
const sameId = (a, b) => str(a).toLowerCase() === str(b).toLowerCase();

/* The last `bytes` of `file` from its first whole line, or ''. */
function tail(file, bytes = TAIL_BYTES) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size, from = Math.max(0, size - bytes);
    const buf = Buffer.alloc(size - from);
    const got = fs.readSync(fd, buf, 0, buf.length, from);
    const text = buf.toString('utf8', 0, got);
    return from > 0 ? text.slice(text.indexOf('\n') + 1) : text;
  } catch (_) { return ''; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch (_) { /* closed */ } }
}

/* What transcript `file` says of the conversation's background tasks: `started`, task id -> { command, description } of
   the tool call that started it, and `ended`, the ids a task notification reports finished. */
function fromTranscript(file) {
  const uses = new Map(), started = new Map(), ended = new Set();
  for (const line of file ? tail(file).split('\n') : []) {
    const hasTask = line.includes('backgroundTaskId'), hasEnd = line.includes('<task-id>'), hasUse = line.includes('"tool_use"');
    if (!hasTask && !hasEnd && !hasUse) continue;
    let r;
    try { r = JSON.parse(line); } catch (_) { continue; }
    const content = r && r.message && Array.isArray(r.message.content) ? r.message.content : [];
    for (const b of content) if (b && b.type === 'tool_use' && b.input && typeof b.input.command === 'string') uses.set(b.id, b.input);
    const tr = r && r.toolUseResult;
    if (tr && typeof tr.backgroundTaskId === 'string') {
      const res = content.find((b) => b && b.type === 'tool_result');
      const input = res ? uses.get(res.tool_use_id) : null;
      started.set(tr.backgroundTaskId, { command: input ? str(input.command) : '', description: input ? str(input.description) : '' });
    }
    if (hasEnd) {
      for (const m of line.matchAll(/<task-id>([A-Za-z0-9_-]+)<\/task-id>[\s\S]{0,400}?<status>([a-z_]+)<\/status>/g)) if (FINISHED.has(m[2])) ended.add(m[1]);
    }
  }
  return { started, ended };
}

/* Every process of `proc` by pid, as left-running.js statNow() reads it ({ ppid, pgrp, state, start, ... }). */
function processTable(proc) {
  const out = new Map();
  let names = [];
  try { names = fs.readdirSync(proc).filter((n) => /^\d+$/.test(n)); } catch (_) { return out; }
  for (const n of names) { const st = statNow(n, proc); if (st) out.set(Number(n), st); }
  return out;
}
/* Whether process `pid` is under `top` in `table`. */
function isUnder(table, pid, top) {
  for (let p = (table.get(pid) || {}).ppid, i = 0; p > 1 && i < MAX_DEPTH; i++, p = (table.get(p) || {}).ppid) if (p === top) return true;
  return false;
}
/* The pids under `pid` in `table`, at most MAX_TREE of them. */
function below(table, pid) {
  const kids = new Map();
  for (const [q, st] of table) { if (!kids.has(st.ppid)) kids.set(st.ppid, []); kids.get(st.ppid).push(q); }
  const out = [], stack = [pid];
  while (stack.length && out.length < MAX_TREE) for (const k of kids.get(stack.pop()) || []) { out.push(k); stack.push(k); }
  return out;
}

/* The command a Bash tool shell runs, from its arguments after the shell's name, or null. */
function shellCommand(args) {
  const m = EVAL.exec(args);
  if (m) return unquote(m[1]);
  const a = AFTER.exec(args);
  return a ? a[1] : null;
}
/* The Bash tool shells under process `pid`, none under another of them: [{ pid, start, command }], oldest pid first.
   Read here at once: what the child process of src/proc-scan.js runs (its job `shells`). `opts` is its readable()'s:
   whose command lines are read, and which are left out. */
function shellsUnder(pid, table, proc, opts = {}) {
  const found = [];
  for (const [q, st] of table) {
    if (q === pid || st.state === 'Z' || !isUnder(table, q, pid) || !procScan.readable(proc, q, opts)) continue;
    let a = [];
    try { a = fs.readFileSync(path.join(proc, String(q), 'cmdline'), 'utf8').split('\0').filter(Boolean); } catch (_) { continue; }
    if (a.length < 2 || !SHELLS.has(path.basename(a[0]))) continue;
    const command = shellCommand(a.slice(1).join(' '));
    if (command !== null) found.push({ pid: q, start: st.start, command });
  }
  const pids = new Set(found.map((s) => s.pid));
  const nested = (s) => { for (let p = table.get(s.pid).ppid, i = 0; p > 1 && p !== pid && i < MAX_DEPTH; i++, p = (table.get(p) || {}).ppid) if (pids.has(p)) return true; return false; };
  return found.filter((s) => !nested(s)).sort((x, y) => x.pid - y.pid);
}
/* Promise of shellsUnder() for process `pid` of `proc`, read in a child process by `runner` (src/proc-scan.js, this
   process's by default); null when the reading did not finish in time or could not be made. */
async function shellsAway(pid, { proc = '/proc', runner = procScan.runner() } = {}) {
  const r = await runner.run('shells', { pid: Number(pid), proc });
  return r.ok && Array.isArray(r.value) ? r.value : null;
}

const typeOf = (type) => { const t = str(type); return /bash|shell/i.test(t) ? 'command' : /agent/i.test(t) ? 'subagent' : /monitor/i.test(t) ? 'monitor' : clip(t, 40); };
/* The running tasks a Stop hook of a process `within(pid)` accepts last recorded for conversation `sessionId` in Claude
   Code folder `home`: [{ id, type, description }], or null when no record names such a process of this machine. */
function recordedTasks(home, sessionId, within) {
  const data = path.join(str(home), 'plugins', 'data');
  let names = [];
  try { names = fs.readdirSync(data).filter((n) => PLAN_DATA.test(n)).sort(); } catch (_) { return null; }
  for (const n of names) {
    const d = readJson(path.join(data, n, `${sessionId}${TASKS_SUFFIX}`));
    if (!d || !Array.isArray(d.tasks) || !Number.isInteger(d.pid) || !isLocal(d.domain) || !within(d.pid)) continue;
    return d.tasks.filter((t) => t && TASK_ID.test(str(t.id)) && (!t.status || t.status === 'running'))
      .map((t) => ({ id: t.id, type: typeOf(t.type), description: clip(t.description || t.name) }));
  }
  return null;
}

/* The background work in process `pid` of conversation `sessionId` (see above), `shells` being the Bash tool shells under
   it. */
function workOf({ sessionId, pid, homes, transcript, table, shells, platform, proc }) {
  let file = '';
  try { file = typeof transcript === 'function' ? str(transcript(sessionId)) : ''; } catch (_) { file = ''; }
  const t = fromTranscript(file);
  const within = (p) => p === pid || (table ? isUnder(table, p, pid) : descendsFrom(p, [pid], { parent: (x) => parentOf(x, { platform, proc }) }));
  for (const h of homes) {
    const tasks = recordedTasks(h.dir, sessionId, within);
    if (!tasks) continue;
    return tasks.filter((k) => !t.ended.has(k.id)).slice(0, MAX_WORK).map((k) => {
      const s = t.started.get(k.id);
      return { id: k.id, type: k.type, description: k.description || clip(s && s.description), command: s ? clip(s.command) : '' };
    });
  }
  const byCommand = new Map();
  for (const [id, s] of t.started) if (s.command && !t.ended.has(id)) byCommand.set(s.command, { id, ...s });
  return shells.slice(0, MAX_WORK).map((s) => {
    const k = byCommand.get(s.command);
    return { id: k ? k.id : '', type: 'command', description: k ? clip(k.description) : '', command: clip(s.command) };
  });
}

/* Which process `p` is: { own: conversation, pid } for this engine's program of the conversation, { pid, start } for
   another process whose session record still names it with its start, on Windows { pid, startedAt, windows: true } for
   one whose record still names it (its start is read as it is stopped), or { reason }. */
function identify(sessionId, p, { homes, conversations, self, proc, platform, start, alive }) {
  const pid = Number(p && p.pid);
  if (!SESSION.test(sessionId)) return { reason: 'This is not a Claude Code conversation.' };
  if (!Number.isInteger(pid) || pid <= 1) return { reason: 'This is not a process that can be stopped.' };
  const parent = (x) => parentOf(x, { platform, proc });
  for (const c of conversations) {
    let own = 0;
    try { own = c && typeof c.running === 'function' && c.running() ? Number(c.pid()) || 0 : 0; } catch (_) { own = 0; }
    if (!own || !(own === pid || descendsFrom(pid, [own], { parent }))) continue;
    if (!sameId(c.id, sessionId)) return { reason: 'That process runs another conversation here; it is not stopped.' };
    return { own: c, pid: own };
  }
  const mine = new Set([self]);
  for (let q = parent(self), i = 0; q > 1 && i < MAX_DEPTH && !mine.has(q); i++) { mine.add(q); q = parent(q); }
  if (mine.has(pid)) return { reason: 'That is this extension\'s own process; it is not stopped.' };
  for (const h of homes) {
    const rec = readJson(path.join(str(h.dir), 'sessions', `${pid}.json`));
    if (!rec || !sameId(rec.sessionId, sessionId)) continue;
    if (claudeRecordElsewhere(rec.pidDomain, { platform })) return { reason: 'It runs on another machine that shares this home folder, so it is not stopped from here.' };
    if (DAEMON_KINDS.has(str(rec.kind))) return { reason: 'It is a claude --bg session or a daemon\'s process, which Claude Code\'s daemon starts again; it is not stopped from here.' };
    const at = Number(p.startedAt) || 0;
    if (at > 0 && Number(rec.startedAt) !== at) return { reason: ENDED };
    if (!alive(pid)) return { reason: ENDED };
    if (platform === 'win32') return { pid, startedAt: Number(rec.startedAt) || 0, windows: true };
    if (!rec.procStart) return { reason: NOT_TOLD };
    const now = start(pid);
    const same = startsMatch(now, rec.procStart, platform);
    if (same === false) return { reason: ENDED };
    if (same !== true) return { reason: NOT_TOLD };
    return { pid, start: String(now) };
  }
  return { reason: ENDED };
}

/*
 * The inbox socket of a process that still has conversation `sessionId` open once process `gone` has stopped, so that
 * what the conversation is to hear of the stop reaches it where this engine's own program does not run it (Claude Code
 * documents the socket for scripts posting into a session; its session record names it as messagingSocketPath): of the
 * session records of the Claude Code folders `homes` that name the conversation and a process of this machine that
 * runs, the one started last, leaving out `gone` and this engine's own programs (`own` and the processes under them).
 * '' when there is none.
 */
const MAX_ADDRESS = 1024;
function inboxOf(sessionId, gone, { homes = [], own = [], platform = process.platform, proc = '/proc', alive = isAlive } = {}) {
  const parent = (x) => parentOf(x, { platform, proc });
  const mine = own.filter((x) => Number.isInteger(x) && x > 1);
  let best = null;
  for (const h of homes) {
    const dir = path.join(str(h && h.dir), 'sessions');
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => /^\d+\.json$/.test(n)); } catch (_) { names = []; }
    for (const n of names) {
      const rec = readJson(path.join(dir, n));
      const pid = Number((rec && rec.pid) || n.slice(0, -5));
      const at = str(rec && rec.messagingSocketPath);
      if (!rec || !sameId(rec.sessionId, sessionId) || !at || at.length > MAX_ADDRESS || !Number.isInteger(pid) || pid <= 1 || pid === gone) continue;
      if (claudeRecordElsewhere(rec.pidDomain, { platform }) || !alive(pid)) continue;
      if (mine.includes(pid) || (mine.length && descendsFrom(pid, mine, { parent }))) continue;
      const started = Number(rec.startedAt) || 0;
      if (!best || started > best.started) best = { at, started };
    }
  }
  return best ? best.at : '';
}

/* Waits while `cond()` holds, for at most `ms`. */
async function waitWhile(cond, ms, { pollMs, wait }) {
  for (let waited = 0; cond() && waited < ms; waited += pollMs) await wait(pollMs);
}

/*
 * Stops process `p` of conversation `sessionId` (see above). deps: homes ([{ dir }], the Claude Code folders the channels
 * use), conversations (the conversations open here), transcript(sessionId) (its transcript file, or ''), log; `proc`,
 * `platform`, `self`, `kill`, `alive`, `start`, the waits and `win` (win-stop.js stopOnWindows()'s readings and
 * taskkill) are for the checks.
 */
async function stopOne(sessionId, p, deps = {}) {
  const { homes = [], conversations = [], transcript, log = () => {}, proc = '/proc', platform = process.platform, self = process.pid,
    kill = (pid, sig) => process.kill(pid, sig), alive = isAlive, start = (pid) => startOf(pid, { platform, proc }),
    graceMs = GRACE_MS, waitMs = STOP_WAIT_MS, pollMs = POLL_MS, wait = sleep, win = {} } = deps;
  const id = str(sessionId);
  const no = (reason) => { try { log(`not stopping process ${p && p.pid} of ${id}: ${reason}`); } catch (_) { /* not logged */ } return { stopped: false, reason, work: [] }; };
  const t = identify(id, p, { homes, conversations: [...conversations], self, proc, platform, start, alive });
  if (t.reason) return no(t.reason);
  const table = platform === 'linux' ? processTable(proc) : null;
  let shells = [];
  if (table) {
    shells = await shellsAway(t.pid, { proc, runner: deps.runner || procScan.runner() });
    if (!shells) { try { log(`the shells under process ${t.pid} of ${id} could not be read in time: it is stopped without them`); } catch (_) { /* not logged */ } shells = []; }
  }
  const work = workOf({ sessionId: id, pid: t.pid, homes, transcript, table, shells, platform, proc });
  const pause = { pollMs, wait };
  if (t.own) {
    let exited = false;
    try {
      t.own.stopped().then(() => { exited = true; }, () => { exited = true; });
      t.own.stop('another process also runs this conversation, and the supervisors stop this one');
    } catch (e) { return no(`the conversation could not stop its program: ${(e && e.message) || e}`); }
    const runs = () => { try { return !exited && t.own.running() && Number(t.own.pid()) === t.pid; } catch (_) { return false; } };
    await waitWhile(runs, graceMs + waitMs, pause);
    if (runs()) return no('Its program was asked to stop and still runs.');
  } else if (t.windows) {
    const r = await stopOnWindows({ pid: t.pid, startedAt: t.startedAt, self, alive, waitMs, pollMs, wait, log, ...win });
    if (!r.ok) return no(r.said);
  } else {
    const same = () => {
      if (platform === 'linux') { const st = statNow(t.pid, proc); return !!st && st.state !== 'Z' && String(st.start) === t.start; }
      return alive(t.pid) && startsMatch(start(t.pid), t.start, platform) === true;
    };
    try { kill(t.pid, 'SIGTERM'); } catch (e) {
      if (same()) return no(e && e.code === 'EPERM' ? 'It runs as another user, so it cannot be sent a signal from here.' : 'It could not be sent a signal.');
    }
    await waitWhile(same, graceMs, pause);
    if (same()) { try { kill(t.pid, 'SIGKILL'); } catch (_) { /* gone meanwhile, or refused */ } }
    await waitWhile(same, waitMs, pause);
    if (same()) return no('It was sent SIGTERM and SIGKILL and still runs.');
  }
  if (table) {
    const ownGroup = (statNow(self, proc) || {}).pgrp;
    for (const s of shells) {
      const st = statNow(s.pid, proc);
      if (!st || st.state === 'Z' || String(st.start) !== String(s.start)) continue;
      const leads = st.pgrp === s.pid && ownGroup !== s.pid;
      for (const x of leads ? [-s.pid] : [s.pid, ...below(processTable(proc), s.pid)]) { try { kill(x, 'SIGTERM'); } catch (_) { /* gone, or not ours */ } }
    }
  }
  try { log(`stopped process ${t.pid} of ${id}${work.length ? `, with ${work.length} piece(s) of background work` : ''}`); } catch (_) { /* not logged */ }
  const own = [...conversations].map((c) => { try { return c && typeof c.running === 'function' && c.running() ? Number(c.pid()) || 0 : 0; } catch (_) { return 0; } });
  const inbox = inboxOf(id, t.pid, { homes, own, platform, proc, alive });
  return inbox ? { stopped: true, work, inbox } : { stopped: true, work };
}

/* stopOne(), which never rejects: an error it did not expect is a process not stopped. */
async function stopProcess(sessionId, p, deps = {}) {
  try { return await stopOne(sessionId, p, deps); } catch (e) {
    const reason = `It could not be stopped: ${String((e && e.message) || e).split('\n')[0].slice(0, 200)}`;
    try { if (typeof deps.log === 'function') deps.log(`not stopping process ${p && p.pid} of ${sessionId}: ${reason}`); } catch (_) { /* not logged */ }
    return { stopped: false, reason, work: [] };
  }
}

module.exports = { stopProcess, identify, inboxOf, workOf, shellsUnder, shellsAway, processTable, shellCommand, fromTranscript, GRACE_MS, STOP_WAIT_MS, MAX_WORK };
