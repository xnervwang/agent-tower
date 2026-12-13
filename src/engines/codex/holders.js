// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether another process has a Codex conversation open. Whichever Codex process loads it (an editor's app-server,
 * the terminal interface, `codex exec`) holds an exclusive lock on CODEX_HOME/thread-writer-locks/<thread id>.lock
 * until it lets the conversation go.
 *
 * Linux lists every held lock in /proc/locks by device and inode, so the engine can name the holder before it tries to
 * open the conversation. On other systems the only sign is the app-server's refusal.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const LOCK_DIR = 'thread-writer-locks';
/* Set in the environment of each app-server this engine starts, to the pid of the extension host that started it, so
   that another window can tell its holder is Agent Plus rather than Codex's own panel. */
const HOST_ENV = 'AGENT_PLUS_CODEX_HOST';
const HELD = /already has an active writer|failed to acquire thread writer lock/i;

const codexHomeOf = (codexHome) => codexHome || process.env.CODEX_HOME || path.join(os.homedir(), '.codex');

/* `<major>:<minor>:<inode>` -> pids, for each held write lock. A line for a process waiting on a lock has `->` after
   its number and is passed over; the device numbers are hex. */
function heldLocks(text) {
  const out = new Map();
  for (const line of String(text || '').split('\n')) {
    const f = line.trim().split(/\s+/);
    if (f.length < 6 || f[1] === '->' || f[3] !== 'WRITE') continue;
    const pid = Number(f[4]);
    const m = /^([0-9a-f]+):([0-9a-f]+):(\d+)$/i.exec(f[5]);
    if (!m || !Number.isInteger(pid) || pid <= 0) continue;
    const key = `${parseInt(m[1], 16)}:${parseInt(m[2], 16)}:${m[3]}`;
    if (!out.has(key)) out.set(key, []);
    if (!out.get(key).includes(pid)) out.get(key).push(pid);
  }
  return out;
}

/* The heldLocks key for a stat result, with its device number split into major and minor as Linux encodes it. */
function keyOf(st) {
  const d = BigInt(st.dev);
  const major = ((d >> 8n) & 0xfffn) | ((d >> 32n) & ~0xfffn);
  const minor = (d & 0xffn) | ((d >> 12n) & ~0xffn);
  return `${major}:${minor}:${st.ino}`;
}

function parentOf(pid, { proc = '/proc', readFile = fs.readFileSync } = {}) {
  try {
    const st = String(readFile(path.join(proc, String(pid), 'stat'), 'utf8'));
    return Number(st.slice(st.lastIndexOf(')') + 2).split(' ')[1]) || 0;
  } catch (_) { return 0; }
}

/*
 * The pids holding the writer lock of `threadId` now, leaving out `exclude` (this window's own app-server) and every
 * process under it: the program started may be a launcher whose child is the Codex process that takes the lock. null
 * when this system has no lock list to read, [] when no other process holds it.
 */
function lockHolders(threadId, { codexHome = '', proc = '/proc', exclude = [], stat = (f) => fs.statSync(f, { bigint: true }), readFile = fs.readFileSync } = {}) {
  let text;
  try { text = readFile(path.join(proc, 'locks'), 'utf8'); } catch (_) { return null; }
  let st;
  try { st = stat(path.join(codexHomeOf(codexHome), LOCK_DIR, `${String(threadId).toLowerCase()}.lock`)); } catch (_) { return []; }
  const skip = new Set(exclude.map(Number).filter((pid) => pid > 1));
  const ours = (pid) => {
    for (let p = pid, n = 0; p > 1 && n < 64; p = parentOf(p, { proc, readFile }), n++) if (skip.has(p)) return true;
    return false;
  };
  return (heldLocks(text).get(keyOf(st)) || []).filter((pid) => !ours(pid));
}

/* Whether `pid` is `ancestor` or runs under it. */
function isUnder(pid, ancestor, { proc = '/proc', readFile = fs.readFileSync } = {}) {
  for (let p = Number(pid), n = 0; p > 1 && n < 64; p = parentOf(p, { proc, readFile }), n++) if (p === Number(ancestor)) return true;
  return false;
}

/*
 * What a holder is, read from /proc/<pid>/cmdline, /proc/<pid>/environ and /proc/<pid>/stat up the parent chain:
 *   'exec'        `codex exec`
 *   'agentPlus'   an app-server this engine started in another window: HOST_ENV in its environment names another
 *                 extension host; 'agentPlusHere' when it names `hostPid`, this window's
 *   'panel'       any other process under an editor's extension host, as Codex's own extension runs its app-server;
 *                 'panelHere' when that extension host is `hostPid`
 *   ''            anything else, such as Codex's terminal interface
 */
function holderKind(pid, { proc = '/proc', readFile = fs.readFileSync, hostPid = 0 } = {}) {
  const argvOf = (p) => { try { return String(readFile(path.join(proc, String(p), 'cmdline'), 'utf8')).split('\0').filter(Boolean); } catch (_) { return []; } };
  const own = argvOf(pid);
  if (own.includes('exec')) return 'exec';
  let env = [];
  try { env = String(readFile(path.join(proc, String(pid), 'environ'), 'utf8')).split('\0'); } catch (_) { env = []; }
  const mark = env.find((e) => e.startsWith(`${HOST_ENV}=`));
  if (mark) return Number(mark.slice(HOST_ENV.length + 1)) === Number(hostPid) ? 'agentPlusHere' : 'agentPlus';
  for (let p = parentOf(pid, { proc, readFile }), n = 0; p > 1 && n < 64; p = parentOf(p, { proc, readFile }), n++) {
    if (argvOf(p).some((a) => a === '--type=extensionHost' || a.includes('extensionHost'))) return p === Number(hostPid) ? 'panelHere' : 'panel';
  }
  return '';
}

const isHeldError = (e) => HELD.test(String((e && e.message) || e || ''));

module.exports = { lockHolders, holderKind, isUnder, isHeldError, heldLocks, keyOf, LOCK_DIR, HOST_ENV };
