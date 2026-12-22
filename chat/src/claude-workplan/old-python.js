// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Python files of the work plan plugin's staged copy for Claude Code (the marketplace folder, index.js marketDir()),
 * while Claude Code conversations that started with a copy whose hooks ran Python may still run them, and when they go.
 *
 * A copy this build stages registers every hook as Agent Tower's Node launcher with the script's .js (index.js
 * fitHooks()) and holds no Python file. Earlier builds registered each hook as Python with the script's .py: on Linux
 * and macOS through hooks/run-python.sh, which reads the machine's Python from hooks/pythons/<machine>, and on Windows
 * as python3 or as the Python found there, with hooks/launcher.json for the command the model was shown. Claude Code
 * reads a plugin's hooks once, as a conversation starts, and runs them from the marketplace folder, so a conversation
 * that started before a Node copy replaced such a copy goes on running <copy>/hooks/<script>.py until it ends. The new
 * copy therefore takes those files from the copy it replaces (carry()), and keeps them until no such conversation may
 * still run (settle()).
 *
 *   The files (isLeftover()): every .py, __pycache__ and .pyc under the plugin's hooks/ and vendor/, and hooks/
 *   run-python.sh, hooks/launcher.json and the machines' records in hooks/pythons/. None of them counts in the copy's
 *   digest (index.js digest()), so windows that see a copy with them and one without do not take turns replacing it.
 *
 *   SINCE_FILE beside the copy, { at }: when a copy that registers Node took the place of one that registers Python.
 *   A Claude Code conversation that started at `at` or later read the Node copy's hooks.
 *
 *   settle() runs at every staging, so at each pass of each window. While the copy still registers Python, or holds
 *   none of the files, there is nothing to wait for. Otherwise it reads Claude Code's record of each running
 *   conversation, <config>/sessions/<pid>.json ({ pid, startedAt, procStart, pidDomain }), in every Claude Code folder
 *   it is given; Claude Code deletes a conversation's record when it ends. A conversation of this machine (pidDomain
 *   this machine's, or none) that started before `at` and whose process still runs with the start it noted holds the
 *   files. Machines that share the home folder share the copy and Claude Code's folder, but each sees only its own
 *   processes: a record of another machine that started before `at` holds the files until that machine has written,
 *   for this `at`, that none of its own such conversations runs (CLEAR_PREFIX, each machine's window writes its own),
 *   or until nothing has written the record for RECORD_TTL_MS, as a machine that went away leaves it. With nothing
 *   holding them, the files and the notes go from the copy in place.
 *
 * A copy whose Python files are only the machines' records or launcher.json, with no .py left, has them removed: nothing
 * runs them. A window of an earlier build that is still open writes its machine's record into the copy in place again
 * at its next pass when the record is missing, and marks it as rewritten once it is an hour old (pythons.js), so such a
 * copy keeps the records something rewrote in the last RECORD_KEEP_MS: removing one would only have that window make
 * it again at every pass for as long as it stays open. It loses the rest at once, and a kept record once nothing has
 * rewritten it for RECORD_KEEP_MS. A copy that holds .py files with no SINCE_FILE, which only a failed write leaves, is
 * given one from now, so the conversations running then are waited for.
 */
const fs = require('fs');
const path = require('path');
const procStart = require('../../../src/supervisors/proc-start');
const pythons = require('./pythons');

const PLUGIN = 'agent-work-plan';
const SINCE_FILE = '.node-since.json';
const CLEAR_PREFIX = '.node-clear-';
const clearFile = (machine) => `${CLEAR_PREFIX}${machine}.json`;
const RUN_PYTHON = 'run-python.sh';
const LAUNCHER_JSON = 'launcher.json';
/* How long a record of another machine's conversation counts after it was last written: as long as a machine's Python
   record does (pythons.js). */
const RECORD_TTL_MS = pythons.RECORD_TTL_MS;
/* How long a machine's record with no .py beside it stays after it was last rewritten: twice the time after which a
   window of a build that writes it marks it as rewritten (pythons.js MARK_EVERY_MS). */
const RECORD_KEEP_MS = 2 * pythons.MARK_EVERY_MS;

const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; } };
const parts = (rel) => String(rel).split(/[\\/]+/).filter(Boolean);

/* Whether `rel`, a path relative to the marketplace folder, is one of the plugin's Python files (see above). */
function isLeftover(rel) {
  const p = parts(rel);
  if (p[0] !== PLUGIN || (p[1] !== 'hooks' && p[1] !== 'vendor') || p.length < 3) return false;
  const name = p[p.length - 1];
  if (p.includes('__pycache__') || name.endsWith('.py') || name.endsWith('.pyc')) return true;
  if (p[1] !== 'hooks') return false;
  return (p.length === 3 && (name === RUN_PYTHON || name === LAUNCHER_JSON)) || p[2] === pythons.DIR;
}

/* Whether `rel` is one of the notes above, which do not count in the copy's digest either. */
const isNote = (rel) => { const p = parts(rel); return p.length === 1 && (p[0] === SINCE_FILE || (p[0].startsWith(CLEAR_PREFIX) && p[0].endsWith('.json'))); };

/* The files under `dir` that `keep(rel)` keeps, as paths relative to it. */
function walk(dir, keep) {
  const out = [];
  const go = (rel) => {
    let list;
    try { list = fs.readdirSync(path.join(dir, rel), { withFileTypes: true }); } catch (_) { return; }
    for (const e of list) {
      const r = rel ? path.join(rel, e.name) : e.name;
      if (e.isDirectory()) go(r); else if (e.isFile() && keep(r)) out.push(r);
    }
  };
  go('');
  return out.sort();
}

/** The plugin's Python files in the marketplace folder `dir`. */
const leftovers = (dir) => walk(dir, isLeftover);

/* Whether text `s` names a .py file or run-python.sh. */
const namesPy = (s) => /\.py(?![A-Za-z0-9_])/.test(String(s || '')) || String(s || '').includes(RUN_PYTHON);

/** Whether the copy in marketplace folder `dir` registers a hook that runs Python: a hook command or argument that
    names a .py or run-python.sh. A copy whose hooks.json cannot be read counts as one that does. */
function registersPython(dir) {
  const hooks = readJson(path.join(dir, PLUGIN, 'hooks', 'hooks.json'));
  if (!hooks || typeof hooks !== 'object') return true;
  for (const groups of Object.values(hooks.hooks || {})) {
    for (const group of Array.isArray(groups) ? groups : []) {
      for (const h of group && Array.isArray(group.hooks) ? group.hooks : []) {
        if (h && (namesPy(h.command) || (Array.isArray(h.args) && h.args.some(namesPy)))) return true;
      }
    }
  }
  return false;
}

/* Copies `src` to `dst` with its modification time, the machines' records being removed by it (pythons.js). */
function copyKeeping(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  const st = fs.statSync(src);
  fs.utimesSync(dst, st.atime, st.mtime);
}

/** Copies the Python files and the notes of the copy in marketplace folder `from` into the copy being built in `to`,
    each where `to` has none. Returns how many Python files it copied. */
function carry(from, to) {
  let n = 0;
  for (const rel of walk(from, (r) => isLeftover(r) || isNote(r))) {
    const dst = path.join(to, rel);
    if (fs.existsSync(dst)) continue;
    try { copyKeeping(path.join(from, rel), dst); if (isLeftover(rel)) n++; } catch (_) { /* that file is not carried */ }
  }
  return n;
}

/* Writes `value` as JSON to `file` through a file beside it renamed into place. */
function writeNote(file, value) {
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, `${JSON.stringify(value)}\n`);
    fs.renameSync(tmp, file);
  } finally {
    try { fs.unlinkSync(tmp); } catch (_) { /* renamed */ }
  }
}

/** Notes in marketplace folder `dir` that a copy registering Node took the place of one registering Python at `at`. */
const noteSince = (dir, at) => writeNote(path.join(dir, SINCE_FILE), { at });

/* Whether `rel`, a path relative to the marketplace folder, is a machine's record (pythons.js). */
const isRecord = (rel) => { const p = parts(rel); return p.length === 4 && p[0] === PLUGIN && p[1] === 'hooks' && p[2] === pythons.DIR; };

/* Removes the Python files but those of `keep` (paths relative to `dir`) and the notes from marketplace folder `dir`,
   and the folders left empty. Returns how many Python files went. */
function drop(dir, keep = []) {
  const kept = new Set(keep);
  const files = [...leftovers(dir).filter((r) => !kept.has(r)), ...walk(dir, isNote)];
  for (const rel of files) { try { fs.unlinkSync(path.join(dir, rel)); } catch (_) { /* gone */ } }
  for (const sub of ['hooks', 'vendor']) {
    const base = path.join(dir, PLUGIN, sub);
    const empty = (d) => {
      let list;
      try { list = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
      for (const e of list) if (e.isDirectory()) empty(path.join(d, e.name));
      if (d !== base) { try { fs.rmdirSync(d); } catch (_) { /* not empty */ } }
    };
    empty(base);
  }
  return files.filter(isLeftover).length;
}

/*
 * The records of Claude Code conversations in the Claude Code folders `configs` that started before `at`, as
 * { mine, others }: `mine` those of this machine (pid domain `own`, or none noted) whose process still runs with the
 * start it noted, `others` a Map from each other machine's pid domain to the times its records were last written.
 */
function before(configs, at, own) {
  const mine = [];
  const others = new Map();
  for (const config of configs) {
    const dir = path.join(config, 'sessions');
    let list = [];
    try { list = fs.readdirSync(dir).filter((n) => /^\d+\.json$/.test(n)); } catch (_) { continue; }
    for (const name of list) {
      const file = path.join(dir, name);
      const rec = readJson(file);
      if (!rec || typeof rec !== 'object') continue;
      const started = Number(rec.startedAt);
      if (Number.isFinite(started) && started >= at) continue;
      const pid = Number(rec.pid) || Number(name.slice(0, -5));
      const domain = typeof rec.pidDomain === 'string' ? rec.pidDomain : '';
      if (!domain || domain === own) {
        if (procStart.alive(pid, typeof rec.procStart === 'string' ? rec.procStart : null)) mine.push(pid);
        continue;
      }
      let mtime = 0;
      try { mtime = fs.statSync(file).mtimeMs; } catch (_) { continue; }
      if (!others.has(domain)) others.set(domain, []);
      others.get(domain).push(mtime);
    }
  }
  return { mine, others };
}

/**
 * Settles the Python files of the copy in marketplace folder `dir` (see above), with Claude Code's folders `configs`
 * and this machine's pid domain `domain` (pythons.js ownDomain()). Returns { state, removed }: `state` 'python
 * registered', 'none', 'recorded', 'running' (a conversation of this machine holds them), 'other machines', 'rewritten'
 * (the only ones left are machines' records something rewrote in the last `keep`, which stay), or 'removed' (this call
 * removed them); `removed` how many Python files went.
 */
function settle(dir, { configs = [], domain = pythons.ownDomain(), now = Date.now(), ttl = RECORD_TTL_MS, keep = RECORD_KEEP_MS } = {}) {
  if (!fs.existsSync(path.join(dir, PLUGIN))) return { state: 'none', removed: 0 };
  if (registersPython(dir)) return { state: 'python registered', removed: 0 };
  const left = leftovers(dir);
  if (!left.length) {
    drop(dir);
    return { state: 'none', removed: 0 };
  }
  if (!left.some((r) => r.endsWith('.py'))) {
    const mtime = (r) => { try { return fs.statSync(path.join(dir, r)).mtimeMs; } catch (_) { return -Infinity; } };
    const fresh = left.filter((r) => isRecord(r) && now - mtime(r) < keep);
    const removed = drop(dir, fresh);
    return { state: fresh.length ? 'rewritten' : 'removed', removed };
  }
  const rec = readJson(path.join(dir, SINCE_FILE));
  const at = rec && Number(rec.at) > 0 ? Number(rec.at) : 0;
  if (!at) {
    try { noteSince(dir, now); } catch (_) { /* written at the next pass */ }
    return { state: 'recorded', removed: 0 };
  }
  const { mine, others } = before([...new Set(configs.filter(Boolean).map((c) => path.resolve(c)))], at, String(domain || ''));
  if (mine.length) return { state: 'running', removed: 0 };
  try { writeNote(path.join(dir, clearFile(pythons.nameOf(domain))), { at }); } catch (_) { /* written at the next pass */ }
  const cleared = (d) => { const c = readJson(path.join(dir, clearFile(pythons.nameOf(d)))); return !!c && Number(c.at) === at; };
  for (const [d, times] of others) if (times.some((t) => now - t < ttl) && !cleared(d)) return { state: 'other machines', removed: 0 };
  return { state: 'removed', removed: drop(dir) };
}

module.exports = { PLUGIN, SINCE_FILE, CLEAR_PREFIX, clearFile, RUN_PYTHON, LAUNCHER_JSON, RECORD_TTL_MS, RECORD_KEEP_MS, isLeftover, isNote, leftovers,
  registersPython, carry, noteSince, settle };
