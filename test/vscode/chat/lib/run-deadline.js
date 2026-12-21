// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The time limits of a run of test/vscode/chat/run.js, so that a window that does not close, or a step that does not
 * end, does not keep the run there for good: a window a modal dialog holds open leaves its request to close unanswered,
 * and the run would wait for it without end.
 *
 *   closeWithin(closing, ms)            whether `closing`, the window's closing as a promise, ended within `ms`
 *   runProcesses(root)                  the processes this run started, by their environment: each one whose
 *                                       environment has a value in the run's own temporary folder `root` (its home
 *                                       folder, the window's profile). That takes in the window's processes, Xvfb's,
 *                                       and those that left the window's process tree. Linux only, where /proc gives
 *                                       another process's environment; [] elsewhere.
 *   stopProcesses(pids, { wait })       ends them: SIGTERM, then SIGKILL for those still there after `wait` ms;
 *                                       resolves to { asked, killed, left }, each a list of pids
 *   processTree(pid)                    `pid` and every process under it, its children's children too, as `ps` lists
 *                                       them on Linux and macOS; [pid] alone elsewhere or when `ps` cannot be read
 *   stopTree(pid)                       ends `pid` and every process under it at once (SIGKILL; on Windows taskkill
 *                                       /T /F), for a window whose VS Code has no process group of its own (the core
 *                                       window test, test/vscode/run.js); resolves to the pids it ended
 *   stopRun({ window, root, wait })     ends the window's process group (window.kill()) and the processes of
 *                                       runProcesses(root); resolves to the pids stopped (asked, killed, left), those
 *                                       of the window too when its kill() resolves to the pids it ended (window)
 *   closeOrStop({ closing, window, root, ms, say, ended })
 *                                       waits `ms` for `closing`; when it has not ended, says so and stopRun()s,
 *                                       `ended` saying what of the window was ended (its process group by default).
 *                                       Resolves to whether the window closed by itself.
 *   timeLimitMs(value, steps, { base, step, named })
 *                                       the whole run's time limit in ms, from --time-limit or
 *                                       AGENT_TOWER_CHAT_UI_TIME_LIMIT (`value`, in minutes, 'off' for none: null), by
 *                                       default `base` (BASE_MIN) and `step` (STEP_MIN) minutes for each of the `steps`
 *                                       the run takes. Throws on a value that is neither, naming the option as `named`.
 *   armTimeLimit({ ms, onExpire })      a timer that does not keep the process alive and calls onExpire() once when
 *                                       `ms` have gone; { disarm() }
 *   timeIsUp({ ms, step, window, root, wait, say, keep, exit, named })
 *                                       the run's time limit `ms` (set by `named`) is over: says that `step` was under way, calls
 *                                       keep(step) (run.js counts it failed and writes the step times), stopRun()s, and
 *                                       exits with 1
 *   exitWithin({ ms, stop, say, exit }) once the run has ended: when its process is still there `ms` later, kept alive
 *                                       by what it started, says what keeps it, calls stop() and exits with the exit
 *                                       status it had
 *
 * CLOSE_MS bounds the closing of the window, and the wait for the process to end once the run is over. The default
 * time limit grows with the steps a run takes, so that it fits a run of a few steps as well as one of every step:
 * BASE_MIN is well over the time it takes to open the window and to run the longest step, cc-probe, and STEP_MIN many
 * times what a step takes in the middle, also on Windows, where steps take longer than on Linux.
 */
const fs = require('fs');
const path = require('path');

const CLOSE_MS = 60000;
const STOP_WAIT_MS = 10000;
const BASE_MIN = 90;
const STEP_MIN = 5;

function closeWithin(closing, ms) {
  let timer = null;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(false), ms); });
  return Promise.race([Promise.resolve(closing).then(() => true, () => true), late]).finally(() => clearTimeout(timer));
}

function runProcesses(root, { proc = '/proc', self = process.pid, platform = process.platform } = {}) {
  if (platform !== 'linux' || !root) return [];
  const inRoot = `=${path.resolve(root)}`;
  let names = [];
  try { names = fs.readdirSync(proc).filter((n) => /^\d+$/.test(n)); } catch (_) { return []; }
  const out = [];
  for (const n of names) {
    const pid = Number(n);
    if (pid === self) continue;
    let env = '';
    try { env = fs.readFileSync(path.join(proc, n, 'environ'), 'latin1'); } catch (_) { continue; }
    if (env.split('\0').some((kv) => kv.includes(inRoot) && (kv.endsWith(inRoot) || kv.includes(`${inRoot}${path.sep}`)))) out.push(pid);
  }
  return out;
}

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; } };
/* A process that has ended but is not collected yet (its parent is this process, or is stopped too) counts as gone. */
const zombie = (pid) => { try { const s = fs.readFileSync(`/proc/${pid}/stat`, 'latin1'); return s.slice(s.lastIndexOf(')') + 2, s.lastIndexOf(')') + 3) === 'Z'; } catch (_) { return false; } };
const there = (pid) => alive(pid) && !zombie(pid);
const send = (pid, sig) => { try { process.kill(pid, sig); } catch (_) { /* gone */ } };

async function stopProcesses(pids, { wait = STOP_WAIT_MS, every = 100 } = {}) {
  const asked = pids.filter(there);
  for (const pid of asked) send(pid, 'SIGTERM');
  for (const end = Date.now() + wait; Date.now() < end && asked.some(there);) await new Promise((r) => setTimeout(r, every));
  const killed = asked.filter(there);
  for (const pid of killed) send(pid, 'SIGKILL');
  for (const end = Date.now() + 2000; Date.now() < end && killed.some(there);) await new Promise((r) => setTimeout(r, every));
  return { asked, killed, left: killed.filter(there) };
}

function processTree(pid, { list = () => require('child_process').execFileSync('ps', ['-A', '-o', 'pid=', '-o', 'ppid='], { encoding: 'utf8', timeout: 10000 }),
  platform = process.platform } = {}) {
  if (!(pid > 0)) return [];
  if (platform === 'win32') return [pid];
  let text = '';
  try { text = list(); } catch (_) { return [pid]; }
  const under = new Map();
  for (const line of String(text).split('\n')) {
    const [p, parent] = line.trim().split(/\s+/).map(Number);
    if (!(p > 0) || !(parent >= 0)) continue;
    if (!under.has(parent)) under.set(parent, []);
    under.get(parent).push(p);
  }
  const out = [];
  for (const todo = [pid]; todo.length;) {
    const p = todo.shift();
    if (out.includes(p)) continue;
    out.push(p);
    todo.push(...(under.get(p) || []));
  }
  return out;
}

async function stopTree(pid, { wait = 2000, every = 100 } = {}) {
  if (!(pid > 0)) return [];
  if (process.platform === 'win32') {
    require('child_process').spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true, timeout: 30000 });
    return [pid];
  }
  /* All of them listed before any is ended: a child whose parent is gone is moved under another and is no longer found
     under `pid`. */
  const pids = processTree(pid).filter(there);
  for (const p of pids) send(p, 'SIGKILL');
  for (const end = Date.now() + wait; Date.now() < end && pids.some(there);) await new Promise((r) => setTimeout(r, every));
  return pids;
}

async function stopRun({ window, root, wait = STOP_WAIT_MS } = {}) {
  let ended = [];
  try { if (window && typeof window.kill === 'function') { const k = await window.kill(); if (Array.isArray(k)) ended = k; } } catch (_) { /* gone */ }
  const r = await stopProcesses(runProcesses(root), { wait });
  return { ...r, asked: [...new Set([...ended, ...r.asked])], window: ended };
}

async function closeOrStop({ closing, window, root, ms = CLOSE_MS, wait = STOP_WAIT_MS, say = () => {}, ended = 'its process group was ended' }) {
  /* A closing that failed throws its error here, as it did before it had a limit. */
  if (await closeWithin(closing, ms)) { await closing; return true; }
  const r = await stopRun({ window, root, wait });
  const more = r.asked.filter((p) => !r.window.includes(p));
  say(`  note  the window did not close within ${span(ms)} (a dialog in it may hold it open); ${ended}`
    + `${more.length ? `, and ${more.length} process${more.length === 1 ? '' : 'es'} this run started (${more.join(', ')})` : ''}`
    + `${r.left.length ? `; still there: ${r.left.join(', ')}` : ''}`);
  return false;
}

const LIMIT_NAMED = '--time-limit (or AGENT_TOWER_CHAT_UI_TIME_LIMIT)';
function timeLimitMs(value, steps, { base = BASE_MIN, step = STEP_MIN, named = LIMIT_NAMED } = {}) {
  const v = String(value == null ? '' : value).trim();
  if (/^(off|none|0)$/i.test(v)) return null;
  if (!v) return (base + step * Math.max(1, Number(steps) || 1)) * 60000;
  const min = Number(v);
  if (!(min > 0)) throw new Error(`${named} takes a number of minutes, or off, not ${JSON.stringify(v)}`);
  return min * 60000;
}

function armTimeLimit({ ms, onExpire }) {
  if (!(ms > 0)) return { disarm() {} };
  let done = false;
  const timer = setTimeout(() => { if (!done) { done = true; onExpire(); } }, ms);
  if (timer.unref) timer.unref();
  return { disarm() { done = true; clearTimeout(timer); } };
}

/* A length of time as a run's lines give it: minutes from one up, seconds below. */
const span = (ms) => (ms >= 60000 ? `${Math.round(ms / 60000)} min` : `${Math.round(ms / 1000)} s`);

async function timeIsUp({ ms, step, window, root, wait = STOP_WAIT_MS, say = () => {}, keep = () => {}, exit = (code) => process.exit(code),
  named = '--time-limit or AGENT_TOWER_CHAT_UI_TIME_LIMIT' }) {
  say(`\n  FAIL  the run did not end within its time limit of ${span(ms)} (${named}): `
    + `step ${step} was under way; its window and the processes this run started are ended`);
  try { keep(step); } catch (_) { /* what it keeps is lost */ }
  const r = await stopRun({ window, root, wait }).catch(() => ({ asked: [], left: [] }));
  say(`  note  ${r.asked.length} process${r.asked.length === 1 ? '' : 'es'} of this run ended${r.left.length ? `; still there: ${r.left.join(', ')}` : ''}`);
  exit(1);
}

function exitWithin({ ms = CLOSE_MS, stop = async () => {}, say = () => {}, exit = (code) => process.exit(code) } = {}) {
  const timer = setTimeout(async () => {
    const kept = {};
    for (const r of process.getActiveResourcesInfo ? process.getActiveResourcesInfo() : []) kept[r] = (kept[r] || 0) + 1;
    const list = Object.entries(kept).map(([r, n]) => (n > 1 ? `${r} x${n}` : r)).join(', ') || 'nothing it lists';
    say(`  note  ${span(ms)} after the run ended its process was still kept alive by ${list}; what it started is stopped and it exits`);
    try { await stop(); } catch (_) { /* exits anyway */ }
    exit(typeof process.exitCode === 'number' ? process.exitCode : 0);
  }, ms);
  if (timer.unref) timer.unref();
  return { disarm() { clearTimeout(timer); } };
}

module.exports = { closeWithin, runProcesses, stopProcesses, processTree, stopTree, stopRun, closeOrStop, timeLimitMs, armTimeLimit, timeIsUp, exitWithin, CLOSE_MS, STOP_WAIT_MS, BASE_MIN, STEP_MIN };
