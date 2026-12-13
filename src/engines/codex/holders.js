// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether another process has a Codex conversation open. A Codex process that loads a conversation (an editor's
 * app-server, the terminal interface, `codex exec`) holds an exclusive lock on
 * CODEX_HOME/thread-writer-locks/<thread id>.lock while the conversation stays loaded, and a second process cannot load
 * it: its app-server answers that the thread "already has an active writer". Opening such a conversation here would only
 * fail, so the engine checks first.
 *
 * Linux lists every held lock in /proc/locks by device and inode, which gives the holder's pid before trying. Elsewhere
 * there is no such list, and the app-server's refusal is the only sign.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const LOCK_DIR = 'thread-writer-locks';
const HELD = /already has an active writer|failed to acquire thread writer lock/i;

const codexHomeOf = (codexHome) => codexHome || process.env.CODEX_HOME || path.join(os.homedir(), '.codex');

/* `<major>:<minor>:<inode>` -> pids, for each write lock held in a /proc/locks text. A line for a process waiting on a
   lock has `->` after its number and is passed over; the device numbers are hex. */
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

/* A process's parent pid from /proc/<pid>/stat, 0 when it cannot be read. */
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

/*
 * Where a holder runs, for a phrase such as "open in Codex's panel in VS Code": 'panel' for a process under an editor's
 * extension host (an app-server of Codex's own extension), 'exec' for `codex exec`, else ''. Reads /proc/<pid>/cmdline
 * and /proc/<pid>/stat up the parent chain.
 */
function holderKind(pid, { proc = '/proc', readFile = fs.readFileSync } = {}) {
  const argvOf = (p) => { try { return String(readFile(path.join(proc, String(p), 'cmdline'), 'utf8')).split('\0').filter(Boolean); } catch (_) { return []; } };
  const own = argvOf(pid);
  if (own.includes('exec')) return 'exec';
  for (let p = parentOf(pid, { proc, readFile }), n = 0; p > 1 && n < 64; p = parentOf(p, { proc, readFile }), n++) {
    if (argvOf(p).some((a) => a === '--type=extensionHost' || a.includes('extensionHost'))) return 'panel';
  }
  return '';
}

/* Whether an app-server error says another process holds the conversation. */
const isHeldError = (e) => HELD.test(String((e && e.message) || e || ''));

module.exports = { lockHolders, holderKind, isHeldError, heldLocks, keyOf, LOCK_DIR };
