// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The processes a run of test/check.js starts, stopped however the run ends. Linux only, from /proc.
 *
 * Some of what the parts start is made to outlive the process that started it: the conversation host and its runners
 * (src/agent-host/runner.js) start detached, each program a runner holds leads a process group and session of its own,
 * and a runner ignores SIGHUP and goes on when its host ends. A part stops them itself; a run that is killed, as when
 * the terminal it runs in closes or its process gets SIGKILL, would leave them running under init, and its scratch
 * folder with them.
 *
 * watch(scratch) starts a watcher for the run whose scratch folder is `scratch`: a Node process of this file, detached
 * (a session of its own, which the end of the run's process group or terminal does not reach), whose standard input is
 * a pipe from the run. The run's processes are this user's processes whose working folder is in `scratch`, or whose
 * command line or environment names `scratch` or a path in it: a process a part starts with the run's environment
 * does, as HOME and the shared folder are in it (test/check.js harness()). A process that shows none of these is not
 * taken for one of the run's. Other watchers are left alone: a run that a part starts has one of its own.
 *
 * Once that pipe closes, as it does however the run's process ends, the watcher stops each of the run's processes
 * (stop(): SIGTERM to it and, when it leads one, to its process group; SIGKILL to what still runs TERM_MS later), looks
 * again until it finds none or SWEEP_MS is up, removes `scratch` and exits. A run started by another, as a shard by the
 * run that splits the suite, gives watch() `parentFd`, a descriptor of a pipe from that run: once that closes too, the
 * watcher ends the run's process, its thread blocked or not, and then stops the rest.
 *
 * While the run goes on, it asks the watcher before each part to note the processes there are (mark()), and after it
 * for the run's processes that came since (left(graceMs)): those still running `graceMs` later are stopped, and come
 * back as { procs: [{ pid, command }], stuck } with any still running after SIGKILL. sweep() does the same for every
 * process of the run. Neither takes the run's own children in its session, which it still holds for the parts after
 * (esbuild's service process); those are stopped once the run's process has gone. Each resolves to null when the
 * watcher does not answer in time; elsewhere than on Linux watch() gives a watcher that answers nothing.
 *
 * Reading another process's command line or environment can sleep in the kernel for as long as that process's memory
 * map is held (src/proc-scan.js says when). The watcher reads them on its own thread; the run only waits for its
 * answers, each with a time limit.
 */
const cp = require('child_process');
const fs = require('fs');
const net = require('net');
const path = require('path');

/* How long a process sent SIGTERM has before it is sent SIGKILL, and how long it has after that. A runner sent SIGTERM
   stops its programs, which it sends SIGKILL 5 s after SIGTERM (runner.js stop()); ended before that, it could leave a
   program that shows nothing of the run running. */
const TERM_MS = 7000;
const KILL_MS = 5000;
/* How long the watcher goes on stopping the run's processes: one that is stopped may start another as it goes. */
const SWEEP_MS = 60000;
const POLL_MS = 50;
/* How long the run waits for the watcher to start, and for each answer past the time the watcher may take. */
const START_MS = 10000;
const ANSWER_MS = 30000;
const FLAG = '--watch';
/* The start of the name of a scratch folder of test/check.js: the watcher removes no other folder. */
const PREFIX = 'agent-work-plan-check-';

/* ── The watcher ── */

/* State, parent, process group, session and start time of process `pid` from /proc/<pid>/stat; null when it is not
   there. */
function stat(pid) {
  try {
    const s = fs.readFileSync(`/proc/${pid}/stat`, 'latin1');
    const f = s.slice(s.lastIndexOf(')') + 2).split(' ');
    return { state: f[0], ppid: Number(f[1]), pgrp: Number(f[2]), session: Number(f[3]), start: f[19] };
  } catch (_) { return null; }
}

const read = (file) => { try { return fs.readFileSync(file, 'latin1'); } catch (_) { return ''; } };
/* Whether `p` ({ pid, start }) still runs: the same process, not yet a zombie. */
const running = (p) => { const s = stat(p.pid); return !!s && s.start === p.start && s.state !== 'Z' && s.state !== 'X'; };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const pidsNow = () => { try { return fs.readdirSync('/proc').filter((n) => /^\d+$/.test(n)).map(Number); } catch (_) { return []; } };

/* The processes among `pids`, other than those in `skip` and those `held(stat)` is true for, that are the run's of
   `scratch`, as [{ pid, start, pgrp, command }]. */
function runProcesses(scratch, pids, skip, held = () => false) {
  const uid = process.getuid();
  const named = new RegExp(`${scratch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w.-])`);
  const inside = (dir) => dir === scratch || dir.startsWith(`${scratch}/`);
  const out = [];
  for (const pid of pids) {
    if (skip.has(pid)) continue;
    try { if (fs.statSync(`/proc/${pid}`).uid !== uid) continue; } catch (_) { continue; }
    const s = stat(pid);
    if (!s || s.state === 'Z' || s.state === 'X' || held(s)) continue;
    let cwd = '';
    try { cwd = fs.readlinkSync(`/proc/${pid}/cwd`).replace(/ \(deleted\)$/, ''); } catch (_) { /* gone, or not readable */ }
    const cmdline = read(`/proc/${pid}/cmdline`);
    const args = cmdline.split('\0').filter((a) => a !== '');
    if (args.includes(FLAG) && args.some((a) => path.basename(a) === 'reaper.js')) continue;
    if (inside(cwd) || named.test(cmdline) || named.test(read(`/proc/${pid}/environ`))) {
      out.push({ pid, start: s.start, pgrp: s.pgrp, command: args.join(' ').slice(0, 300) });
    }
  }
  return out;
}

/* Waits up to `ms` for each of `procs` to end; resolves to those still running. */
async function settle(procs, ms) {
  const end = Date.now() + ms;
  while (procs.some(running) && Date.now() < end) await pause(POLL_MS);
  return procs.filter(running);
}

function signal(procs, sig) {
  for (const p of procs) {
    if (!running(p)) continue;
    if (p.pgrp === p.pid) { try { process.kill(-p.pid, sig); } catch (_) { /* gone */ } }
    try { process.kill(p.pid, sig); } catch (_) { /* gone */ }
  }
}

/* Stops `procs`; resolves to those still running after SIGKILL. */
async function stop(procs) {
  signal(procs, 'SIGTERM');
  let left = await settle(procs, TERM_MS);
  if (left.length) { signal(left, 'SIGKILL'); left = await settle(left, KILL_MS); }
  return left;
}

function watcher(argv) {
  const scratch = argv[argv.indexOf(FLAG) + 1];
  const first = stat(process.ppid) || {};
  const run = { pid: process.ppid, start: first.start, session: first.session };
  /* While the run goes on, its own children in its session are left to it: it still holds them, as the service
     process esbuild keeps for the parts after the one that started it, and they end with it. A program made to
     outlive the run starts a session of its own, or its parent ends and leaves it to init. */
  const held = (s) => s.ppid === run.pid && s.session === run.session && running(run);
  const find = (pids) => runProcesses(scratch, pids, new Set([process.pid, run.pid]), held);
  let marked = new Set();
  const newPids = () => pidsNow().filter((p) => !marked.has(p));
  process.stdout.on('error', () => { /* the run is gone */ });
  const say = (msg) => { try { process.stdout.write(`${JSON.stringify(msg)}\n`); } catch (_) { /* the run is gone */ } };
  const shown = (procs) => procs.map(({ pid, command }) => ({ pid, command }));

  /* Stops the run's processes among those pids() gives until it finds none or `ms` is up: { stopped, stuck }. */
  async function clear(pids, ms) {
    const end = Date.now() + ms;
    const stopped = new Map();
    let stuck = [];
    for (;;) {
      const found = find(pids());
      if (!found.length) { stuck = []; break; }
      for (const p of found) if (!stopped.has(`${p.pid}:${p.start}`)) stopped.set(`${p.pid}:${p.start}`, p);
      stuck = await stop(found);
      if (Date.now() >= end) break;
    }
    return { stopped: [...stopped.values()], stuck };
  }

  async function handle(msg) {
    if (msg.t === 'mark') { marked = new Set(pidsNow()); say({ t: 'marked', id: msg.id }); return; }
    if (msg.t === 'left') {
      await settle(find(newPids()), Math.max(0, Number(msg.graceMs) || 0));
      const { stopped, stuck } = await clear(newPids, SWEEP_MS);
      say({ t: 'left', id: msg.id, procs: shown(stopped), stuck: shown(stuck) });
      return;
    }
    if (msg.t === 'sweep') {
      const { stopped, stuck } = await clear(pidsNow, SWEEP_MS);
      say({ t: 'swept', id: msg.id, procs: shown(stopped), stuck: shown(stuck) });
    }
  }

  let chain = Promise.resolve();
  const queue = (job) => { chain = chain.then(job, job); };
  let ending = false;
  const end = (why) => {
    if (ending) return;
    ending = true;
    queue(async () => {
      if (why === 'parent' && running(run)) {
        try { process.kill(run.pid, 'SIGKILL'); } catch (_) { /* gone */ }
        await settle([run], KILL_MS);
      }
      await clear(pidsNow, SWEEP_MS);
      if (path.isAbsolute(scratch) && path.basename(scratch).startsWith(PREFIX)) {
        try { fs.rmSync(scratch, { recursive: true, force: true }); } catch (_) { /* left for the OS */ }
      }
      process.exit(0);
    });
  };
  let rest = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    rest += chunk;
    for (let nl = rest.indexOf('\n'); nl >= 0; nl = rest.indexOf('\n')) {
      const line = rest.slice(0, nl);
      rest = rest.slice(nl + 1);
      let msg = null;
      try { msg = JSON.parse(line); } catch (_) { continue; }
      queue(() => handle(msg));
    }
  });
  for (const e of ['end', 'close', 'error']) process.stdin.on(e, () => end('run'));
  if (argv.includes('--parent-fd')) {
    /* A descriptor that is no pipe (a terminal, as when a shard is started by hand) cannot be read so: the run is then
       watched as one started by no other. */
    let parent = null;
    try { parent = new net.Socket({ fd: 3, readable: true, writable: false }); } catch (_) { /* not a pipe */ }
    if (parent) {
      parent.on('data', () => {});
      for (const e of ['end', 'close', 'error']) parent.on(e, () => end('parent'));
    }
  }
  say({ t: 'ready' });
}

/* ── The run's side ── */

function answersNothing(why) {
  const none = async () => null;
  return { pid: 0, why, mark: none, left: none, sweep: none };
}

/* Starts the watcher of the run whose scratch folder is `scratch`; resolves once it runs, to { pid, why, mark(),
   left(graceMs), sweep() }, `why` saying why there is none when it could not start ('' elsewhere than on Linux). */
async function watch(scratch, { parentFd = null, platform = process.platform } = {}) {
  if (platform !== 'linux') return answersNothing('');
  let child;
  /* With no environment and the root folder for its own, the watcher shows nothing of the run that a part reading the
     machine's processes for those of its home or folder could take for one of them. */
  try {
    child = cp.spawn(process.execPath, [__filename, FLAG, scratch, ...(parentFd !== null ? ['--parent-fd'] : [])],
      { detached: true, env: {}, cwd: '/', stdio: ['pipe', 'pipe', 'ignore', ...(parentFd !== null ? [parentFd] : [])] });
  } catch (e) { return answersNothing((e && e.message) || String(e)); }
  const waiting = new Map();
  let started = null;
  let gone = '';
  let rest = '';
  const over = (why) => {
    if (!gone) gone = why;
    if (started) started(false);
    for (const answer of waiting.values()) answer(null);
    waiting.clear();
  };
  child.on('error', (e) => over((e && e.message) || String(e)));
  child.on('exit', (code, sig) => over(`it exited with ${sig || `code ${code}`}`));
  child.stdin.on('error', () => {});
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    rest += chunk;
    for (let nl = rest.indexOf('\n'); nl >= 0; nl = rest.indexOf('\n')) {
      let msg = null;
      try { msg = JSON.parse(rest.slice(0, nl)); } catch (_) { /* not an answer */ }
      rest = rest.slice(nl + 1);
      if (!msg) continue;
      if (msg.t === 'ready') { if (started) started(true); } else if (waiting.has(msg.id)) { const answer = waiting.get(msg.id); waiting.delete(msg.id); answer(msg); }
    }
  });
  /* The run does not wait for the watcher to exit, nor keep its pipes open to the end: its own timers keep it going
     while it waits for an answer. */
  child.unref();
  child.stdin.unref();
  child.stdout.unref();
  let timer = null;
  const up = await new Promise((resolve) => { started = resolve; timer = setTimeout(() => resolve(false), START_MS); });
  clearTimeout(timer);
  started = null;
  if (!up) {
    try { child.kill('SIGKILL'); } catch (_) { /* gone */ }
    return answersNothing(gone || `it did not start within ${START_MS / 1000} s`);
  }
  let n = 0;
  const ask = (msg, ms) => new Promise((resolve) => {
    if (gone) { resolve(null); return; }
    const id = ++n;
    const t = setTimeout(() => { waiting.delete(id); resolve(null); }, ms);
    waiting.set(id, (answer) => { clearTimeout(t); resolve(answer); });
    try { child.stdin.write(`${JSON.stringify({ ...msg, id })}\n`); } catch (_) { waiting.delete(id); clearTimeout(t); resolve(null); }
  });
  const result = (m) => (m ? { procs: m.procs || [], stuck: m.stuck || [] } : null);
  return {
    pid: child.pid,
    why: '',
    mark: () => ask({ t: 'mark' }, ANSWER_MS).then((m) => !!m),
    left: (graceMs) => ask({ t: 'left', graceMs }, graceMs + SWEEP_MS + ANSWER_MS).then(result),
    sweep: () => ask({ t: 'sweep' }, SWEEP_MS + ANSWER_MS).then(result),
  };
}

if (require.main === module) watcher(process.argv.slice(2));

module.exports = { watch, runProcesses };
