// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The command lines of processes on Windows, where no file gives them. One PowerShell run asks Win32_Process
 * (Get-CimInstance) about the pids in question and prints, for each that runs, its command line and creation time;
 * starting PowerShell takes a good part of a second, so it is run without waiting on it (child_process.execFile), only
 * for the pids asked about, and its answer is kept for a while. A run that fails or does not answer in time gives
 * nothing, and no new run starts for a while after it, so that a machine whose PowerShell does not work is not asked
 * again on every call.
 */
const path = require('path');
const childProcess = require('child_process');

/* How long an answer about a pid is used. */
const FRESH_MS = 15000;
/* How long a run may take before it counts as failed, and how long no run starts after a failed one. */
const TIMEOUT_MS = 10000;
const RETRY_MS = 60000;
/* Pids asked about in one run. */
const MAX_PIDS = 64;
/* 100-nanosecond intervals from 1601-01-01 (a Windows file time) to 1970-01-01. */
const EPOCH_FT = 116444736000000000n;

/* The PowerShell script that reports `pids`: one JSON line, { ok, list: [{ p, c, s }] } or { ok: false, error }. */
function scriptFor(pids) {
  const filter = pids.map((p) => `ProcessId=${p}`).join(' OR ');
  return [
    "$ErrorActionPreference = 'Stop'",
    "$ProgressPreference = 'SilentlyContinue'",
    '[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false',
    'try {',
    `  $l = @(Get-CimInstance -ClassName Win32_Process -Filter '${filter}' | ForEach-Object { [pscustomobject]@{ p = [int]$_.ProcessId; c = [string]$_.CommandLine; s = [string]$(if ($_.CreationDate) { $_.CreationDate.ToFileTimeUtc() }) } })`,
    '  ConvertTo-Json -Compress -Depth 4 -InputObject @{ ok = $true; list = $l }',
    '} catch {',
    '  ConvertTo-Json -Compress -InputObject @{ ok = $false; error = [string]$_ }',
    '}',
  ].join('\n');
}

/* A Windows file time as milliseconds since the epoch, as a string, or ''. */
function fromFileTime(ft) {
  if (!/^\d{1,20}$/.test(String(ft || ''))) return '';
  const n = BigInt(ft);
  return n > EPOCH_FT ? String((n - EPOCH_FT) / 10000n) : '';
}

/* The answer of scriptFor()'s run: a Map of pid to { args, created }, or null when the run did not answer. */
function parseAnswer(stdout) {
  const lines = String(stdout || '').replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('{'));
  let d;
  try { d = JSON.parse(lines[lines.length - 1]); } catch (_) { return null; }
  if (!d || d.ok !== true) return null;
  const list = Array.isArray(d.list) ? d.list : d.list && typeof d.list === 'object' ? [d.list] : [];
  const out = new Map();
  for (const e of list) {
    if (!e || !Number.isInteger(e.p) || e.p <= 0) continue;
    out.set(e.p, { args: typeof e.c === 'string' ? e.c : '', created: fromFileTime(e.s) });
  }
  return out;
}

/* The PowerShell of the system folder, not one found on PATH. */
function powershellOf(env = process.env) {
  const root = env.SystemRoot || env.SYSTEMROOT || env.windir || 'C:\\Windows';
  return path.win32.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}

/* Runs `script` in PowerShell, resolving to its output, or rejecting when it fails or takes longer than `timeoutMs`.
   `execFile` is child_process's (the checks give their own). */
function runPowerShell(script, { timeoutMs = TIMEOUT_MS, env = process.env, execFile = childProcess.execFile } = {}) {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (err, out) => { if (done) return; done = true; clearTimeout(timer); if (err) reject(err); else resolve(out); };
    const timer = setTimeout(() => {
      try { child.kill(); } catch (_) { /* gone */ }
      finish(new Error(`PowerShell did not answer within ${timeoutMs} ms`));
    }, timeoutMs + 500);
    const args = ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')];
    let child = null;
    try {
      child = execFile(powershellOf(env), args, { encoding: 'utf8', timeout: timeoutMs, windowsHide: true, maxBuffer: 4 << 20 },
        (err, stdout) => finish(err, stdout));
    } catch (e) { finish(e); }
  });
}

/*
 * The table of processes the engine asks about. run(script, { timeoutMs }) runs a script (runPowerShell; the checks
 * give their own), now() the clock.
 *   peek(pid)     sync: { args, created } of a pid that ran when last asked, null for one that did not, undefined when
 *                 no answer about it is fresh
 *   fetch(pids)   asks about the pids with no fresh answer, at most MAX_PIDS of them, and resolves to true when every
 *                 pid has a fresh answer then, false otherwise; one run at a time, and none within RETRY_MS of a failed
 *                 one
 *   forget(pid)   drops the answer about a pid
 */
function createWindowsTable({ run = runPowerShell, now = Date.now, freshMs = FRESH_MS, timeoutMs = TIMEOUT_MS, retryMs = RETRY_MS, log = () => {} } = {}) {
  const known = new Map();
  let failedAt = -Infinity;
  let running = null;
  const fresh = (pid) => { const k = known.get(pid); return !!k && now() - k.at < freshMs; };
  const peek = (pid) => (fresh(pid) ? known.get(pid).info : undefined);
  const ask = async (pids) => {
    let answer = null;
    try { answer = parseAnswer(await run(scriptFor(pids), { timeoutMs })); } catch (e) { log(`the processes could not be listed: ${e && e.message}`); answer = null; }
    if (!answer) { failedAt = now(); return; }
    const at = now();
    for (const p of pids) known.set(p, { at, info: answer.get(p) || null });
    if (known.size > 4 * MAX_PIDS) for (const [p, k] of known) if (at - k.at >= freshMs) known.delete(p);
  };
  async function fetch(pids) {
    const want = [...new Set((pids || []).filter((p) => Number.isInteger(p) && p > 0))];
    for (let round = 0; round < 2; round++) {
      const missing = want.filter((p) => !fresh(p)).slice(0, MAX_PIDS);
      if (!missing.length) return true;
      if (running) { await running; continue; }
      if (now() - failedAt < retryMs) return false;
      running = ask(missing).finally(() => { running = null; });
      await running;
    }
    return want.every(fresh);
  }
  /* Drops what is known about `pid`: a process just started with it is not the one last asked about. */
  const forget = (pid) => { known.delete(pid); };
  return { peek, fetch, forget };
}

let shared = null;
/* The one table of this extension host. */
const windowsTable = () => shared || (shared = createWindowsTable());

module.exports = { createWindowsTable, windowsTable, scriptFor, parseAnswer, fromFileTime, powershellOf, runPowerShell, FRESH_MS, TIMEOUT_MS, RETRY_MS, MAX_PIDS };
