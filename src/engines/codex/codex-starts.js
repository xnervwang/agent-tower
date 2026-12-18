// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When each codex program of this user that runs now started, for telling whether all of them started after a moment
 * (plugin-strays.js dropOldCaches): codexStarts() resolves to the starts in milliseconds since the epoch, [] when none
 * runs, or null when that cannot be told: a listing that fails, or a codex process whose start cannot be read.
 *
 *   Linux     /proc: each process of this user whose command name is codex, its start from field 22 of its stat file
 *             and the boot time in /proc/stat
 *   macOS and the other systems with ps
 *             one `ps -A -o uid=,lstart=,comm=` in the C locale and UTC, the processes of this user whose command is
 *             codex
 *   Windows   one PowerShell query of Win32_Process for codex.exe, its creation time; the processes of other users are
 *             counted too, which keeps the answer on the safe side
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const winprocs = require('../claude/winprocs');

/* Clock ticks per second of /proc's start times (background.js TICKS). */
const TICKS = 100;
const PS_TIMEOUT_MS = 5000;
const NAME = 'codex';

const uidHere = () => (typeof process.getuid === 'function' ? process.getuid() : -1);

function linuxStarts(proc, uid) {
  let boot = 0;
  try { const m = /^btime (\d+)$/m.exec(fs.readFileSync(path.join(proc, 'stat'), 'latin1')); boot = m ? Number(m[1]) * 1000 : 0; } catch (_) { return null; }
  if (!boot) return null;
  let pids;
  try { pids = fs.readdirSync(proc).filter((n) => /^\d+$/.test(n)); } catch (_) { return null; }
  const out = [];
  for (const pid of pids) {
    let s, st;
    try { st = fs.statSync(path.join(proc, pid)); s = fs.readFileSync(path.join(proc, pid, 'stat'), 'latin1'); } catch (_) { continue; }
    if (uid >= 0 && st.uid !== uid) continue;
    const open = s.indexOf('('), close = s.lastIndexOf(')');
    if (open < 0 || close < open || s.slice(open + 1, close) !== NAME) continue;
    const ticks = Number(s.slice(close + 2).split(' ')[19]);
    if (!Number.isFinite(ticks)) return null;
    out.push(Math.round(boot + (ticks / TICKS) * 1000));
  }
  return out;
}

/* The lines of `ps -A -o uid=,lstart=,comm=`: uid, five words of lstart, then the command, which may hold spaces. */
function psStarts(text, uid) {
  const out = [];
  for (const line of String(text).split('\n')) {
    const m = /^\s*(\d+)\s+(\S+\s+\S+\s+\d+\s+\d+:\d+:\d+\s+\d+)\s+(.+?)\s*$/.exec(line);
    if (!m) continue;
    if (uid >= 0 && Number(m[1]) !== uid) continue;
    if (path.posix.basename(m[3]) !== NAME) continue;
    const ms = Date.parse(`${m[2]} UTC`);
    if (!Number.isFinite(ms)) return null;
    out.push(ms);
  }
  return out;
}

function posixStarts(uid, execFile) {
  return new Promise((resolve) => {
    try {
      execFile('/bin/ps', ['-A', '-o', 'uid=,lstart=,comm='], { encoding: 'utf8', timeout: PS_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024, windowsHide: true,
        env: Object.assign({}, process.env, { LC_ALL: 'C', TZ: 'UTC' }) }, (err, out) => resolve(err ? null : psStarts(out, uid)));
    } catch (_) { resolve(null); }
  });
}

const WINDOWS_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  "$ProgressPreference = 'SilentlyContinue'",
  'try {',
  "  $l = @(Get-CimInstance -ClassName Win32_Process -Filter \"Name='codex.exe'\" | ForEach-Object { [string]$(if ($_.CreationDate) { $_.CreationDate.ToFileTimeUtc() } else { '' }) })",
  '  ConvertTo-Json -Compress -InputObject @{ ok = $true; list = $l }',
  '} catch {',
  '  ConvertTo-Json -Compress -InputObject @{ ok = $false }',
  '}',
].join('\n');

/* The answer of WINDOWS_SCRIPT: the starts, or null. */
function windowsStarts(text) {
  let d;
  try { d = JSON.parse(String(text).trim().split('\n').pop()); } catch (_) { return null; }
  if (!d || d.ok !== true) return null;
  const out = [];
  for (const ft of Array.isArray(d.list) ? d.list : d.list ? [d.list] : []) {
    const ms = Number(winprocs.fromFileTime(ft));
    if (!ms) return null;
    out.push(ms);
  }
  return out;
}

async function codexStarts({ platform = process.platform, proc = '/proc', uid = uidHere(), execFile = cp.execFile, powershell = winprocs.runPowerShell } = {}) {
  try {
    if (platform === 'linux') return linuxStarts(proc, uid);
    if (platform === 'win32') return windowsStarts(await powershell(WINDOWS_SCRIPT));
    return await posixStarts(uid, execFile);
  } catch (_) { return null; }
}

module.exports = { codexStarts, psStarts, windowsStarts, linuxStarts, WINDOWS_SCRIPT };
