// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The start times of this user's running opencode programs, for install() (index.js beside this file) to tell whether
 * all of them started after a given moment. openCodeStarts() resolves to those start times in milliseconds since the
 * epoch, [] when none runs, or null when the processes cannot be listed or an opencode process's start cannot be read.
 * It is src/engines/codex/codex-starts.js with OpenCode's program in place of Codex's: the program that loads the work
 * plan plugin is the one named opencode (opencode.exe on Windows); npm's launcher of that name runs as node and loads
 * no plugin.
 *
 *   Linux     /proc: each process of this user whose command name is opencode, its start from field 22 of its stat
 *             file and the boot time in /proc/stat
 *   macOS and the other systems with ps
 *             one `ps -A -o uid=,lstart=,comm=` in the C locale and UTC, filtered the same way
 *   Windows   one PowerShell query of Win32_Process listing each opencode.exe with its creation time; the processes of
 *             other users are counted too, which keeps the answer on the safe side
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const winprocs = require('../../../src/engines/claude/winprocs');

/* Clock ticks per second of /proc's start times. */
const TICKS = 100;
const PS_TIMEOUT_MS = 5000;
const NAME = 'opencode';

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
  "  $l = @(Get-CimInstance -ClassName Win32_Process -Filter \"Name='opencode.exe'\" | ForEach-Object { [string]$(if ($_.CreationDate) { $_.CreationDate.ToFileTimeUtc() } else { '' }) })",
  '  ConvertTo-Json -Compress -InputObject @{ ok = $true; list = $l }',
  '} catch {',
  '  ConvertTo-Json -Compress -InputObject @{ ok = $false }',
  '}',
].join('\n');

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

async function openCodeStarts({ platform = process.platform, proc = '/proc', uid = uidHere(), execFile = cp.execFile, powershell = winprocs.runPowerShell } = {}) {
  try {
    if (platform === 'linux') return linuxStarts(proc, uid);
    if (platform === 'win32') return windowsStarts(await powershell(WINDOWS_SCRIPT));
    return await posixStarts(uid, execFile);
  } catch (_) { return null; }
}

module.exports = { openCodeStarts, psStarts, windowsStarts, linuxStarts, WINDOWS_SCRIPT, NAME };
