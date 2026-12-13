// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The small files of the conversation host: folders only the user can open, atomic writes of JSON files other
 * processes read, and the secret of a host instance, which a window proves it can read (wire.js) instead of sending it.
 */
const crypto = require('crypto');
const childProcess = require('child_process');
const fs = require('fs');
const path = require('path');

/* Creates `dir` with mode 0700 where the system has modes, and makes an existing one 0700 too. */
function privateDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (process.platform !== 'win32') { try { fs.chmodSync(dir, 0o700); } catch (_) { /* not ours to change */ } }
}

/* Replaces `file` with `text` through a temporary file beside it, readable by its owner only. */
function writeAtomic(file, text, mode = 0o600) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const part = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(part, text, { mode });
  try { fs.renameSync(part, file); } catch (e) { try { fs.unlinkSync(part); } catch (_) { /* gone */ } throw e; }
}

function readJson(file) {
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch (_) { return null; }
}

/*
 * Writes a new secret to `file`. On Windows the file is in the user's profile, which only the user, SYSTEM and
 * administrators can open; icacls then takes the inherited entries off the file and leaves the user's own.
 */
function writeSecret(file, { log = () => {}, platform = process.platform, execFile = childProcess.execFile } = {}) {
  const secret = crypto.randomBytes(32).toString('hex');
  privateDir(path.dirname(file));
  writeAtomic(file, `${secret}\n`, 0o600);
  if (platform === 'win32' && process.env.USERNAME) {
    try {
      execFile('icacls', [file, '/inheritance:r', '/grant:r', `${process.env.USERNAME}:F`], { windowsHide: true, timeout: 15000 },
        (err) => { if (err) log(`icacls on the secret: ${String(err.message).split('\n')[0]}`); });
    } catch (e) { log(`icacls on the secret: ${e.message}`); }
  }
  return secret;
}

function readSecret(file) {
  try { return fs.readFileSync(file, 'utf8').trim(); } catch (_) { return ''; }
}

/* HMAC-SHA256 of `nonce` under `secret`, in hex. */
const proof = (secret, nonce) => crypto.createHmac('sha256', String(secret)).update(String(nonce)).digest('hex');

/* Whether `a` and `b` are the same proof, compared in constant time. */
function sameProof(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

/* Whether a process with this id runs; EPERM also means it does. */
function processAlive(pid) {
  if (!(pid > 0)) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return !!(e && e.code === 'EPERM'); }
}

/* Moves `p` out of the way under a random name, then removes it: of two processes doing this at once, one moves it
   and the other finds it gone. Returns whether this one moved it. */
function removeAside(p) {
  const aside = `${p}.stale-${crypto.randomBytes(4).toString('hex')}`;
  try { fs.renameSync(p, aside); } catch (_) { return false; }
  try { fs.rmSync(aside, { recursive: true, force: true }); } catch (_) { /* left for the next cleanup */ }
  return true;
}

module.exports = { privateDir, writeAtomic, readJson, writeSecret, readSecret, proof, sameProof, processAlive, removeAside };
