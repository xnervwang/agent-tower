// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Python each machine found for a staged copy of the work plan plugin, kept beside its scripts in hooks/pythons/,
 * one file per machine. Several machines can share one home folder (a home on NFS), and with it the staged copy and
 * the copy Claude Code loads, while each has its own Python, or none. So the copy itself names no machine's Python:
 * the hooks start run-python.sh (in this folder), which reads the file of the machine it runs on, and the scripts read
 * the same file for the command they show the model (plan_common.py launcher()). A machine writes only its own file.
 *
 * A machine's file is named by machineName(): its pid domain (src/engines/claude/machine.js), the set of pids it sees,
 * so that a container sharing the home folder, whose pid namespace differs and whose Python can too, is a machine of
 * its own. The domain "linux:<machine id>:pid:[<inode>]" is named linux-<machine id>-<inode>, "linux-host:<host
 * name>:pid:[<inode>]" linux-host-<host name>-<inode>, and any other with each ':' made '-'; then every character but a
 * letter, a digit, '.', '_' and '-' is made '_'. run-python.sh and proc_alive.py machine_name() give the same name.
 * AGENT_WORK_PLAN_PID_DOMAIN, when set, is the domain: the checks play two machines on one with it.
 *
 * A file holds lines: the command a hook runs (python3, or the full path of another Python), then the words that start
 * Python in a command the model runs (row in launcher.json), one per line. An empty file says the machine has no
 * Python. A file no machine has rewritten in RECORD_TTL_MS is removed when another machine stages the copy. A machine
 * that finds its own file as it would write it marks it as rewritten only once it is MARK_EVERY_MS old: the windows
 * stage the copy every few minutes, and the copy, on a home folder other machines may share, is not written at each.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { pidDomain } = require('../../../src/engines/claude/machine');

const DIR = 'pythons';
const DOMAIN_ENV = 'AGENT_WORK_PLAN_PID_DOMAIN';
const RECORD_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/* How old a machine's own file, as it would write it, is before it is marked as rewritten: well within RECORD_TTL_MS. */
const MARK_EVERY_MS = 60 * 60 * 1000;
const LINUX = /^(linux|linux-host):(.*):pid:\[(\d+)\]$/;
/* A file of the folder that is a machine's, not a temporary one being written. */
const NAME = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

/** The file name of pid domain `domain`, as described above. */
function nameOf(domain) {
  const d = String(domain || '');
  const m = LINUX.exec(d);
  return (m ? `${m[1]}-${m[2]}-${m[3]}` : d).replace(/:/g, '-').replace(/[^A-Za-z0-9._-]/g, '_');
}

/** This machine's pid domain: AGENT_WORK_PLAN_PID_DOMAIN in `env` when it is set, else this process's. */
const ownDomain = (env = process.env) => (env && env[DOMAIN_ENV]) || pidDomain();

/** This machine's file name: the name of ownDomain(env). */
const machineName = (env = process.env) => nameOf(ownDomain(env));

/** What a machine's file holds for `python`, findPython's answer (null for none). */
function recordOf(python) {
  if (!python || !Array.isArray(python.launcher) || !python.launcher.length) return '';
  const shipped = python.launcher.length === 1 && python.launcher[0] === 'python3';
  const run = shipped ? 'python3' : String(python.executable || python.launcher[0]);
  return [run, ...python.launcher].map((w) => String(w).replace(/[\r\n]/g, '')).join('\n') + '\n';
}

/** The lines of the file `name` in `dir` (a hooks folder), or null when it is not there. */
function readRecord(dir, name) {
  try { return fs.readFileSync(path.join(dir, DIR, name), 'utf8').replace(/\r/g, '').split('\n').filter((l, i, all) => i < all.length - 1 || l); } catch (_) { return null; }
}

/** The names of the machines' files in hooks folder `dir`. */
function names(dir) {
  try { return fs.readdirSync(path.join(dir, DIR)).filter((n) => NAME.test(n)); } catch (_) { return []; }
}

/** Whether a machine other than `own` has a file in hooks folder `dir` that names a Python. */
function othersHavePython(dir, own) {
  return names(dir).some((n) => n !== own && (readRecord(dir, n) || [])[0]);
}

/**
 * Writes this machine's file `name` in hooks folder `dir` for `python`, when it differs, and marks it as rewritten
 * now when it does not and was last rewritten `markEvery` ago or more. Removes the files of other machines no machine
 * rewrote in `ttl`. Returns whether this machine's file changed. The file is written beside its place and renamed into
 * it, so a hook never reads half of one.
 */
function writeRecord(dir, name, python, { now = Date.now(), ttl = RECORD_TTL_MS, markEvery = MARK_EVERY_MS } = {}) {
  const folder = path.join(dir, DIR);
  const file = path.join(folder, name);
  const want = recordOf(python);
  fs.mkdirSync(folder, { recursive: true });
  let have = null;
  try { have = fs.readFileSync(file, 'utf8'); } catch (_) { have = null; }
  let changed = false;
  if (have !== want) {
    const tmp = path.join(folder, `.${name}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`);
    try {
      fs.writeFileSync(tmp, want);
      fs.renameSync(tmp, file);
    } finally {
      try { fs.unlinkSync(tmp); } catch (_) { /* renamed */ }
    }
    changed = true;
  } else {
    let at = -Infinity;
    try { at = fs.statSync(file).mtimeMs; } catch (_) { at = -Infinity; }
    if (!(now - at < markEvery)) {
      const t = new Date(now);
      try { fs.utimesSync(file, t, t); } catch (_) { /* marked next time */ }
    }
  }
  for (const n of names(dir)) {
    if (n === name) continue;
    try { if (now - fs.statSync(path.join(folder, n)).mtimeMs > ttl) fs.unlinkSync(path.join(folder, n)); } catch (_) { /* gone */ }
  }
  return changed;
}

/** Copies the machines' files of hooks folder `from` into hooks folder `to`, each where `to` has none. */
function carry(from, to) {
  for (const n of names(from)) {
    const src = path.join(from, DIR, n), dst = path.join(to, DIR, n);
    if (fs.existsSync(dst)) continue;
    try {
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst);
      const st = fs.statSync(src);
      fs.utimesSync(dst, st.atime, st.mtime);
    } catch (_) { /* that machine writes it again when it stages */ }
  }
}

module.exports = { DIR, DOMAIN_ENV, RECORD_TTL_MS, MARK_EVERY_MS, nameOf, ownDomain, machineName, recordOf, readRecord, names, othersHavePython, writeRecord, carry };
