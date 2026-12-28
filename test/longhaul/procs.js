// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The process figures of the long run (test/longhaul/run.js), read from /proc on Linux: for a process, its resident
 * memory (VmRSS of /proc/<pid>/status), its CPU time (utime and stime of /proc/<pid>/stat, as the chat window test's
 * lib/idle-cpu.js reads it), its open file handles (the entries of /proc/<pid>/fd) and its threads (Threads of status);
 * for a group of processes, the same summed; and for a process, its descendants, with how many of them are zombies and
 * the programs they run, to find agent programs and runners that were never reaped.
 *
 * table() reads every process once ({ pid, ppid, state, cpuMs, rssKb, threads, args }), so that one sample sees one
 * moment; the parsers take the files' text, so that the unit test (procs.test.js) gives them made-up text.
 */
const fs = require('fs');
const path = require('path');
const { fromStat } = require('../vscode/chat/lib/idle-cpu');

/* The fields of a /proc/<pid>/stat line this needs: the state letter, the parent's pid, the start time in ticks and the
   CPU time in milliseconds. The process name, in parentheses, may hold spaces and parentheses itself. */
function parseStat(text, tick = 100) {
  const s = String(text || '');
  const end = s.lastIndexOf(')');
  if (end < 0) return null;
  const f = s.slice(end + 2).trim().split(/\s+/);
  const ppid = Number(f[1]);
  const start = Number(f[19]);
  if (!f[0] || !Number.isFinite(ppid)) return null;
  return { state: f[0], ppid, startTicks: Number.isFinite(start) ? start : null, cpuMs: fromStat(s, tick) };
}

/* The fields of /proc/<pid>/status this needs: VmRSS in kB (null for a kernel thread or a zombie, which have none) and
   Threads. */
function parseStatus(text) {
  const s = String(text || '');
  const kb = /^VmRSS:\s+(\d+)\s+kB$/m.exec(s);
  const th = /^Threads:\s+(\d+)$/m.exec(s);
  return { rssKb: kb ? Number(kb[1]) : null, threads: th ? Number(th[1]) : null };
}

/* A process's command line from /proc/<pid>/cmdline: the NUL-separated words joined with spaces. */
const parseCmdline = (text) => String(text || '').split('\0').filter(Boolean).join(' ');

const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return null; } };

/* Every process now: a Map of pid to { pid, ppid, state, cpuMs, rssKb, threads, args }. `proc` is the folder to read
   (a test can give another). */
function table({ proc = '/proc', tick = 100 } = {}) {
  const out = new Map();
  let names = [];
  try { names = fs.readdirSync(proc).filter((n) => /^\d+$/.test(n)); } catch (_) { return out; }
  for (const n of names) {
    const st = parseStat(read(path.join(proc, n, 'stat')), tick);
    if (!st) continue;
    const status = parseStatus(read(path.join(proc, n, 'status')));
    out.set(Number(n), { pid: Number(n), ...st, ...status, args: parseCmdline(read(path.join(proc, n, 'cmdline'))) });
  }
  return out;
}

/* How many file handles process `pid` holds open now, or null when it cannot be read. */
function fdCount(pid, proc = '/proc') {
  try { return fs.readdirSync(path.join(proc, String(pid), 'fd')).length; } catch (_) { return null; }
}

/* The descendants of `pid` in `procs` (table()), nearest first. */
function descendants(procs, pid) {
  const kids = new Map();
  for (const p of procs.values()) { if (!kids.has(p.ppid)) kids.set(p.ppid, []); kids.get(p.ppid).push(p); }
  const out = [];
  const queue = [...(kids.get(Number(pid)) || [])];
  while (queue.length) {
    const p = queue.shift();
    out.push(p);
    queue.push(...(kids.get(p.pid) || []));
  }
  return out;
}

/* The program a command line runs, for counting: the script's base name for a Node or Python one, else the program's. */
function programOf(args) {
  const words = String(args || '').split(' ').filter(Boolean);
  if (!words.length) return '';
  const base = (w) => w.split(/[\\/]/).pop();
  const interp = /^(node|nodejs|python\d*(\.\d+)?|electron|code)$/i.test(base(words[0]));
  const script = interp ? words.slice(1).find((w) => !w.startsWith('-') && /\.(c|m)?js$|\.py$/.test(w)) : '';
  return script ? `${base(words[0])} ${base(script)}` : base(words[0]);
}

/*
 * The figures of process `pid` in `procs`: { pid, rssKb, cpuMs, fds, threads, children, zombies, programs }, where
 * `children` counts its descendants, `zombies` those of them in state Z, and `programs` counts them by programOf(); null
 * when the process is not there. `fds` reads /proc now (fdOf, for a test).
 */
function figuresOf(procs, pid, { fdOf = fdCount } = {}) {
  const p = procs.get(Number(pid));
  if (!p) return null;
  const desc = descendants(procs, pid);
  const programs = {};
  for (const d of desc) { const k = programOf(d.args) || `(${d.state})`; programs[k] = (programs[k] || 0) + 1; }
  return { pid: p.pid, rssKb: p.rssKb, cpuMs: p.cpuMs, fds: fdOf(p.pid), threads: p.threads, children: desc.length,
    zombies: desc.filter((d) => d.state === 'Z').length, programs };
}

/* The figures of several processes added up: { count, rssKb, cpuMs, fds, threads, list }, `list` each one's own
   { pid, rssKb, cpuMs, fds, threads, kind } with `kind` from kindOf(args, pid). */
function groupOf(procs, pids, { fdOf = fdCount, kindOf = () => '' } = {}) {
  const list = [];
  for (const pid of pids) {
    const p = procs.get(Number(pid));
    if (!p) continue;
    list.push({ pid: p.pid, rssKb: p.rssKb, cpuMs: p.cpuMs, fds: fdOf(p.pid), threads: p.threads, kind: kindOf(p.args, p.pid) });
  }
  const sum = (k) => list.reduce((a, x) => a + (Number.isFinite(x[k]) ? x[k] : 0), 0);
  return { count: list.length, rssKb: sum('rssKb'), cpuMs: sum('cpuMs'), fds: sum('fds'), threads: sum('threads'), list };
}

/* The share of one core, in percent, that a process took between two reads `a` and `b` ({ cpuMs } of the same pid, at
   `atA` and `atB` in ms); null when either is missing, the pids differ or no time passed. */
function cpuShare(a, b, atA, atB) {
  if (!a || !b || a.pid !== b.pid || !Number.isFinite(a.cpuMs) || !Number.isFinite(b.cpuMs) || !(atB > atA)) return null;
  return Math.round((Math.max(0, b.cpuMs - a.cpuMs) * 10000) / (atB - atA)) / 100;
}

module.exports = { parseStat, parseStatus, parseCmdline, table, fdCount, descendants, programOf, figuresOf, groupOf, cpuShare };
