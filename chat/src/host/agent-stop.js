// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Stops what the agent map (src/host/agent-map.js) lists with `stop` 'signal': a command that left OpenCode, an
 * `opencode run`, or a shell command OpenCode moved to the background. OpenCode's own stop does not reach
 * these, since session/cancel ends a turn and they outlive it. The entry's process and the processes under it get
 * SIGTERM, and any still there GRACE_MS later get SIGKILL.
 *
 * A process is signalled only while /proc shows it carrying this conversation's OPENCODE_SESSION_ID. OpenCode sets
 * that variable on each command its shell tool runs, and the commands' children inherit it, so a process of another
 * conversation, or of anything else, is never touched. The entry's own process must also still have the start time
 * the scan found, so a pid the system has since given to another process is left alone; a background command's
 * `startMs` is when OpenCode reported it, not when its process started, so its pid is checked only for the
 * conversation's id. The extension host, its parent and the processes in `protect` (the OpenCode process) are never
 * signalled. Linux only: other systems have no /proc to check any of this in. Only this user's processes are read, in
 * a child process with a time limit (src/proc-scan.js says why); when that reading does not finish in time nothing is
 * signalled, and `said` says so.
 *
 * stopSession() stops every process of a conversation at once, by the same variable, for its stopAllBackground() when
 * the conversation host's background conversations are stopped.
 */
const fs = require('fs');
const path = require('path');
const { statOf, bootTime } = require('./detached');
const { stopOf } = require('./agent-map');
const procScan = require('../../../src/proc-scan');

const GRACE_MS = 3000;
const POLL_MS = 100;
/* The scan and the check here compute a start time the same way; the slack only covers rounding. */
const START_SLACK_MS = 1000;
const MAX_TREE = 200;

/* Whether process `pid` carries `want` in its environment; `opts` is src/proc-scan.js readable()'s. */
function carries(proc, pid, want, opts = {}) {
  if (!procScan.readable(proc, pid, opts)) return false;
  try { return fs.readFileSync(path.join(proc, String(pid), 'environ'), 'utf8').split('\0').includes(want); } catch (_) { return false; }
}
const NOT_READ = 'Its processes could not be read in time, so nothing was stopped.';

/*
 * The processes that stopping `pid` signals: [{ pid, start }], `pid` first and then the processes under it that carry
 * the conversation's id, or [] when `pid` is not one of the conversation's processes now. `startMs` 0 skips the start
 * time check. `self` and `parent` are the extension host and its parent (this process's by default; the child process
 * of src/proc-scan.js that runs this as its job `ownedTree` is given them); `uid`, `ownerOf` and `skip` are
 * src/proc-scan.js readable()'s.
 */
function ownedTree({ pid, sessionId, startMs = 0, proc = '/proc', ticks = 100, protect = [], self = process.pid, parent = process.ppid, uid, ownerOf, skip } = {}) {
  const root = Math.floor(Number(pid));
  if (!sessionId || !(root > 1)) return [];
  const want = `OPENCODE_SESSION_ID=${sessionId}`;
  const may = { uid, ownerOf, skip };
  const guarded = new Set([self, parent, ...(Array.isArray(protect) ? protect : [])].map(Number).filter((p) => p > 0));
  const s = statOf(proc, String(root));
  if (!s || s.state === 'Z' || guarded.has(root) || !carries(proc, root, want, may)) return [];
  if (Number(startMs) > 0) {
    const boot = bootTime(proc);
    const at = boot ? Math.round((boot + s.start / ticks) * 1000) : 0;
    if (at && Math.abs(at - Number(startMs)) > START_SLACK_MS) return [];
  }
  let names = [];
  try { names = fs.readdirSync(proc).filter((n) => /^\d+$/.test(n)); } catch (_) { names = []; }
  const kids = new Map();
  for (const n of names) {
    const st = statOf(proc, n);
    if (!st || st.state === 'Z') continue;
    if (!kids.has(st.ppid)) kids.set(st.ppid, []);
    kids.get(st.ppid).push({ pid: Number(n), start: st.start });
  }
  const out = [{ pid: root, start: s.start }];
  const seen = new Set([root]);
  const queue = [root];
  while (queue.length && out.length < MAX_TREE) {
    for (const k of kids.get(queue.shift()) || []) {
      if (seen.has(k.pid) || guarded.has(k.pid)) continue;
      seen.add(k.pid);
      queue.push(k.pid);
      if (carries(proc, k.pid, want, may)) out.push(k);
    }
  }
  return out;
}

/*
 * Every process that carries conversation `sessionId`'s OPENCODE_SESSION_ID and is not a zombie, as [{ pid, start }]:
 * what stopSession() signals. None of `protect`, `self`, `parent` (as ownedTree()'s) or pid 1; `uid`, `ownerOf` and
 * `skip` as ownedTree()'s. The child process of src/proc-scan.js runs this as its job `sessionProcesses`.
 */
function sessionProcesses({ sessionId, proc = '/proc', protect = [], self = process.pid, parent = process.ppid, uid, ownerOf, skip } = {}) {
  const want = `OPENCODE_SESSION_ID=${sessionId}`;
  const guarded = new Set([self, parent, ...(Array.isArray(protect) ? protect : [])].map(Number).filter((p) => p > 0));
  let names = [];
  try { names = fs.readdirSync(proc).filter((n) => /^\d+$/.test(n)); } catch (_) { names = []; }
  const found = [];
  for (const n of names) {
    const pid = Number(n);
    if (pid <= 1 || guarded.has(pid)) continue;
    const st = statOf(proc, n);
    if (st && st.state !== 'Z' && carries(proc, pid, want, { uid, ownerOf, skip })) found.push({ pid, start: st.start });
  }
  return found;
}

/* Promise of what job `job` (ownedTree or sessionProcesses) gives for `args`, read in a child process by `runner`
   (src/proc-scan.js, this process's by default), with this process and its parent as `self` and `parent`; null when
   the reading did not finish in time or could not be made. */
async function away(job, args, runner) {
  const r = await (runner || procScan.runner()).run(job, { ...args, self: process.pid, parent: process.ppid });
  return r.ok && Array.isArray(r.value) ? r.value : null;
}

const NOT_OURS = 'It has already ended, or it is no longer a process of this conversation.';

/*
 * Stops `pid` and the processes under it that ownedTree() picks. Returns { ok, signalled, killed, said }; `said` is
 * a sentence for the user when nothing was stopped. `kill` and `wait` are process.kill and a timer, which the tests
 * replace, and `runner` src/proc-scan.js's runner that reads the processes.
 */
async function stopProcess(opts = {}) {
  const proc = opts.proc || '/proc';
  const kill = typeof opts.kill === 'function' ? opts.kill : (p, sig) => process.kill(p, sig);
  const wait = typeof opts.wait === 'function' ? opts.wait : (ms) => new Promise((r) => setTimeout(r, ms));
  const graceMs = Number.isFinite(opts.graceMs) ? Math.max(0, opts.graceMs) : GRACE_MS;
  const { pid, sessionId, startMs = 0, ticks = 100, protect = [] } = opts;
  const tree = await away('ownedTree', { pid, sessionId, startMs, proc, ticks, protect }, opts.runner);
  if (tree === null) return { ok: false, signalled: [], killed: [], said: NOT_READ };
  if (!tree.length) return { ok: false, signalled: [], killed: [], said: NOT_OURS };
  const there = (t) => { const s = statOf(proc, String(t.pid)); return !!s && s.state !== 'Z' && s.start === t.start; };
  const signalled = [];
  for (const t of tree) {
    try {
      kill(t.pid, 'SIGTERM');
      signalled.push(t.pid);
    } catch (e) {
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

/*
 * Stops every process that carries conversation `sessionId`'s OPENCODE_SESSION_ID: each command its shell tool runs,
 * one started in the background or moved there, one it detached, and what they started. Each gets SIGTERM, and any
 * still there `graceMs` later SIGKILL. The extension host, its parent and the processes in `protect` are never
 * signalled, nor is a process whose environment cannot be read. Returns { ok, signalled, killed, said }, with ok true
 * when nothing of the conversation was left to stop. Linux only, as ownedTree() is; elsewhere it stops nothing and
 * `said` says so. `kill`, `wait` and `runner` as stopProcess's.
 */
async function stopSession(opts = {}) {
  const proc = opts.proc || '/proc';
  const kill = typeof opts.kill === 'function' ? opts.kill : (p, sig) => process.kill(p, sig);
  const wait = typeof opts.wait === 'function' ? opts.wait : (ms) => new Promise((r) => setTimeout(r, ms));
  const graceMs = Number.isFinite(opts.graceMs) ? Math.max(0, opts.graceMs) : GRACE_MS;
  const sessionId = String(opts.sessionId || '');
  if (!sessionId) return { ok: false, signalled: [], killed: [], said: NOT_OURS };
  if (!opts.proc && process.platform !== 'linux') return { ok: false, signalled: [], killed: [], said: 'Its commands can be found only on Linux.' };
  const found = await away('sessionProcesses', { sessionId, proc, protect: Array.isArray(opts.protect) ? opts.protect : [] }, opts.runner);
  if (found === null) return { ok: false, signalled: [], killed: [], said: NOT_READ };
  const there = (t) => { const s = statOf(proc, String(t.pid)); return !!s && s.state !== 'Z' && s.start === t.start; };
  const signalled = [];
  for (const t of found) { try { kill(t.pid, 'SIGTERM'); signalled.push(t.pid); } catch (_) { /* it ended meanwhile */ } }
  for (let waited = 0; waited < graceMs && found.some(there); waited += POLL_MS) await wait(POLL_MS);
  const killed = [];
  for (const t of found) {
    if (!there(t)) continue;
    try { kill(t.pid, 'SIGKILL'); killed.push(t.pid); } catch (_) { /* it ended meanwhile */ }
  }
  return { ok: true, signalled, killed, said: '' };
}

/*
 * Stops `entry`, one of conversation `sessionId`'s agent map entries, the way its kind allows (agent-map.js stopOf),
 * with stopProcess()'s result. An entry that cannot be stopped from here is refused, whatever its `stop` says.
 */
function stopEntry(entry, { sessionId = '', signals = true, ...rest } = {}) {
  const e = entry && typeof entry === 'object' ? entry : {};
  if (stopOf(e.kind, e.pid, signals) !== 'signal') {
    const said = e.kind === 'subagent' ? 'OpenCode cannot stop one subagent on its own; stopping the turn stops its subagents.'
      : 'This cannot be stopped from here.';
    return Promise.resolve({ ok: false, signalled: [], killed: [], said });
  }
  return stopProcess({ ...rest, sessionId, pid: e.pid, startMs: e.kind === 'command' ? 0 : e.startMs });
}

module.exports = { stopEntry, stopProcess, stopSession, ownedTree, sessionProcesses, GRACE_MS };
