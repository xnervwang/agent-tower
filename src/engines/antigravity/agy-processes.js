// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agy processes running on this machine, which the work plan plugin's copy records when it moves from Python to
 * Node (plugin.js): a conversation agy started before then may still run the plugin's Python, and runs in one of them.
 *
 *   list()            [{ pid, start }] of every process named agy, or null when they cannot be listed here
 *   running(list)     whether any process of `list` (as list() gave it) still runs: the same pid with the same start
 *
 * On Linux each one's command name and start come from /proc/<pid>/stat, which takes no lock of the process, unlike its
 * command line (src/proc-scan.js says why that matters); on macOS from one run of ps; on Windows from tasklist, which
 * gives no start, so there a process counts as the same while a process named agy.exe has its pid.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const procStart = require('../../supervisors/proc-start');

const TIMEOUT_MS = 5000;
/* The states of a process that has ended and is not collected yet. */
const GONE = new Set(['Z', 'X']);

/* The command name, the state and the start of process `pid` from its stat line, or null. */
function statOf(proc, pid) {
  try {
    const s = fs.readFileSync(path.join(proc, String(pid), 'stat'), 'latin1');
    const open = s.indexOf('(');
    const close = s.lastIndexOf(')');
    if (open < 0 || close < open) return null;
    const f = s.slice(close + 2).split(' ');
    return { name: s.slice(open + 1, close), state: f[0] || '', start: f[19] || '' };
  } catch (_) { return null; }
}

function linuxList(proc) {
  let names;
  try { names = fs.readdirSync(proc); } catch (_) { return null; }
  const out = [];
  for (const n of names) {
    if (!/^\d+$/.test(n)) continue;
    const st = statOf(proc, n);
    if (st && st.name === 'agy' && !GONE.has(st.state)) out.push({ pid: Number(n), start: st.start });
  }
  return out;
}

function macList(run) {
  let text;
  try { text = String(run('/bin/ps', ['-axo', 'pid=,comm='])); } catch (_) { return null; }
  const out = [];
  for (const line of text.split('\n')) {
    const m = /^\s*(\d+)\s+(.*\S)\s*$/.exec(line);
    if (m && path.posix.basename(m[2]) === 'agy') out.push({ pid: Number(m[1]), start: procStart.startOf(Number(m[1])) || '' });
  }
  return out;
}

function windowsList(run) {
  let text;
  try { text = String(run('tasklist', ['/FI', 'IMAGENAME eq agy.exe', '/FO', 'CSV', '/NH'])); } catch (_) { return null; }
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^"([^"]*)","(\d+)"/.exec(line.trim());
    if (m && m[1].toLowerCase() === 'agy.exe') out.push({ pid: Number(m[2]), start: '' });
  }
  return out;
}

const execRun = (file, args) => cp.execFileSync(file, args, { encoding: 'utf8', timeout: TIMEOUT_MS, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
  env: { ...process.env, LC_ALL: 'C' } });

function list({ platform = process.platform, proc = '/proc', run = execRun } = {}) {
  if (platform === 'linux') return linuxList(proc);
  if (platform === 'win32') return windowsList(run);
  return macList(run);
}

function running(recorded, { platform = process.platform, proc = '/proc', run = execRun, alive = procStart.alive } = {}) {
  const was = (Array.isArray(recorded) ? recorded : []).filter((p) => p && Number.isInteger(p.pid) && p.pid > 0);
  if (!was.length) return false;
  if (platform === 'win32') {
    const now = windowsList(run);
    if (now === null) return true;
    return was.some((p) => now.some((q) => q.pid === p.pid));
  }
  if (platform === 'linux') {
    return was.some((p) => { const st = statOf(proc, p.pid); return !!st && st.name === 'agy' && !GONE.has(st.state) && (!p.start || st.start === p.start); });
  }
  return was.some((p) => alive(p.pid, p.start || null));
}

module.exports = { list, running, statOf };
