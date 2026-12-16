// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Stopping a Claude Code process on Windows, for stop.js (a `claude -p` worker a conversation started) and
 * process-stop.js (another process that has a conversation open). Windows gives a pid to a later process once the one
 * that had it has ended, so a process counts as the one in question only by what a PowerShell run of its own, made just
 * before, says of its pid (winprocs.js scriptFor(): Win32_Process's command line and creation time, the time in whole
 * milliseconds since the epoch):
 *   - its creation time is no later than START_SLACK_MS after `startedAt`, the time the process's session record
 *     (sessions/<pid>.json) says it started, in milliseconds since the epoch. Claude Code writes that time once its
 *     process runs, so it is never before the process was created, while a later process given the pid is created
 *     after the one that wrote the record has ended. The slack is for the clock being set back meanwhile;
 *   - and, where one was read before (`seen`, as left-running.js namedSnapshot() lists a worker), its creation time is
 *     that one: the creation time of a process does not change, and each run reads it in the same way.
 * Without such an answer (PowerShell could not be started, failed, or did not answer within winprocs.js TIMEOUT_MS)
 * nothing is stopped, and the reason is said. A process that is the one is ended with the processes under it, as
 * Windows ends a process tree, with the taskkill of the system folder (taskkill /PID <pid> /T /F) right after the
 * check. It counts as stopped once its pid runs nothing, or a process created later, read again for up to
 * STOP_WAIT_MS. This extension's own process is never stopped.
 */
const path = require('path');
const childProcess = require('child_process');
const { scriptFor, parseAnswer, runPowerShell, windowsTable, TIMEOUT_MS } = require('./winprocs');

const START_SLACK_MS = 2000;
const STOP_WAIT_MS = 5000;
const POLL_MS = 100;
const KILL_MS = 15000;

const ENDED = 'It has already ended.';
const NOT_TOLD = 'Its process cannot be told from a later one with the same pid, so it is not stopped.';
const OWN = 'That is this extension\'s own process; it is not stopped.';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; } };
const firstLine = (s) => String(s || '').trim().split(/\r?\n/)[0].slice(0, 200);
const millis = (v) => (/^\d+$/.test(String(v === undefined || v === null ? '' : v).trim()) ? Number(v) : 0);

/* The taskkill of the system folder, not one found on PATH. */
function taskkillOf(env = process.env) {
  const root = env.SystemRoot || env.SYSTEMROOT || env.windir || 'C:\\Windows';
  return path.win32.join(root, 'System32', 'taskkill.exe');
}

/* Why a PowerShell run gave no answer, as the end of a sentence. */
function whyNot(e) {
  if (e && e.code === 'ENOENT') return 'could not be started';
  if (e && (e.killed || /did not answer/.test(String(e.message || '')))) return `did not answer within ${Math.round(TIMEOUT_MS / 1000)} s`;
  return 'failed';
}

/*
 * What has `pid` now, from a PowerShell run of its own rather than winprocs.js's table, whose answers are up to
 * FRESH_MS old: { info } with parseAnswer()'s { args, created } of the process, info null when the pid has none, or
 * { error } with the reason PowerShell gave no answer. `run` is winprocs.js runPowerShell (the checks give their own).
 */
async function readNow(pid, { run = runPowerShell } = {}) {
  let out;
  try { out = await run(scriptFor([pid])); } catch (e) { return { error: whyNot(e), detail: firstLine(e && e.message) }; }
  const answer = parseAnswer(out);
  if (!answer) return { error: 'gave an answer that could not be read', detail: firstLine(out) };
  return { info: answer.get(pid) || null };
}

/* Whether readNow()'s `info` is the process whose session record gives `startedAt` and whose creation time was read as
   `seen` before, where it was (see above): true, false when the pid has a process created later, or null when that
   cannot be told. */
function isThatProcess(info, { startedAt, seen = '' } = {}) {
  const created = millis(info && info.created), at = millis(startedAt), before = millis(seen);
  if (!created || !at) return null;
  if (created > at + START_SLACK_MS) return false;
  if (before && before !== created) return null;
  return true;
}

/* Ends `pid` with the processes under it: Promise of { code, text }, `code` taskkill's exit code, null when it could not
   be started or did not end within KILL_MS. */
function killTree(pid, { execFile = childProcess.execFile, env = process.env, timeoutMs = KILL_MS } = {}) {
  return new Promise((resolve) => {
    try {
      execFile(taskkillOf(env), ['/PID', String(pid), '/T', '/F'], { encoding: 'utf8', timeout: timeoutMs, windowsHide: true }, (err, stdout, stderr) => {
        const code = !err ? 0 : Number.isInteger(err.code) ? err.code : null;
        resolve({ code, text: firstLine(stderr) || firstLine(stdout) || firstLine(err && err.message) });
      });
    } catch (e) { resolve({ code: null, text: firstLine(e && e.message) }); }
  });
}

/*
 * Stops process `pid` on Windows once it is found to be the one (see above), `startedAt` and `seen` as isThatProcess()
 * takes them. `read`, `kill`, `alive`, `table` (winprocs.js windowsTable(), whose answer about the pid is dropped once it
 * is stopped) and the waits are for the checks. Promise of { ok, said }.
 */
async function stopOnWindows({ pid, startedAt, seen = '', self = process.pid, read = readNow, kill = killTree, alive = pidAlive, table = null,
  waitMs = STOP_WAIT_MS, pollMs = POLL_MS, wait = sleep, log = () => {} } = {}) {
  const n = Number(pid) || 0;
  if (!(n > 1)) return { ok: false, said: 'This is not a process that can be stopped.' };
  if (n === self) return { ok: false, said: OWN };
  if (!millis(startedAt)) return { ok: false, said: NOT_TOLD };
  const now = await read(n);
  if (now.error) {
    try { log(`PowerShell gave no answer about process ${n}: ${now.detail || now.error}`); } catch (_) { /* not logged */ }
    return { ok: false, said: `It is not stopped: PowerShell, which tells which process has its pid now, ${now.error}.` };
  }
  if (!now.info) return { ok: false, said: ENDED };
  const same = isThatProcess(now.info, { startedAt, seen });
  if (same === false) return { ok: false, said: ENDED };
  if (same !== true) return { ok: false, said: NOT_TOLD };
  try { log(`ending process ${n} and the processes under it: ${firstLine(now.info.args) || 'no command line'}`); } catch (_) { /* not logged */ }
  const k = await kill(n);
  try { (table || windowsTable()).forget(n); } catch (_) { /* nothing kept */ }
  for (let waited = 0; alive(n) && waited < waitMs; waited += pollMs) await wait(pollMs);
  if (!alive(n)) return { ok: true, said: '' };
  /* The pid runs a process again: the one asked about, or one created since. */
  const again = await read(n);
  if (!again.error && (!again.info || millis(again.info.created) !== millis(now.info.created))) return { ok: true, said: '' };
  if (k.code !== 0) return { ok: false, said: `taskkill could not end it: ${k.text || (k.code === null ? 'it did not answer' : `it exited with ${k.code}`)}` };
  return { ok: false, said: 'taskkill ended it, but it still runs.' };
}

module.exports = { stopOnWindows, readNow, isThatProcess, killTree, taskkillOf, START_SLACK_MS, STOP_WAIT_MS };
