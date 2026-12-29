// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a scheduled command's files are read for their fingerprint, the one reading both a model's command
 * (src/schedules/model-command.js) and the user's (src/schedules/command-files.js) use: the file opened without following
 * a link at its last part, looked at and read on that one handle, its SHA-256 taken in chunks of CHUNK bytes, so that a
 * large file costs no more memory than a chunk and the event loop runs between chunks. A file's identity (its stamp:
 * device, inode, size, and change and status-change times in nanoseconds) names it as it is: while none of it changed,
 * neither did its content, as a change of content moves the status-change time, which no one but the system sets. A
 * file whose stamp is one a known entry gives keeps that entry's hash and is not read.
 *
 *   hashFile(real, { max, keep, known, skip })   a Promise of { size, mtimeMs, stamp, sha256, text, why }:
 *       why ''              read, or its hash kept from `known`; sha256 its hash
 *       why 'not-a-file'    not a regular file, not read
 *       why 'skipped'       skip(stat) said so (stat from fstat with bigint), not read
 *       why 'too-large'     larger than `max` bytes, not read
 *       why 'unreadable'    reading it failed after it was opened; `error` the error
 *     `text` the whole content when the file has at most `keep` bytes and was read, else null. Opening or looking at
 *     it failing rejects the Promise with that error.
 *   knownOf(entries)    the lookup hashFile takes as `known`, from entries { real, stamp, sha256 }, the first of an
 *                       identity kept
 *   stampOf(stat)       the stamp of a bigint stat
 *
 * No editor API here.
 */
const crypto = require('crypto');
const fs = require('fs');

/* The bytes a file is read by at a time. */
const CHUNK = 1024 * 1024;
const NOFOLLOW = fs.constants.O_NOFOLLOW || 0;

const stampOf = (st) => [st.dev, st.ino, st.size, st.mtimeNs, st.ctimeNs].map(String).join(':');

function knownOf(entries) {
  if (entries instanceof Map) return entries;
  const known = new Map();
  for (const k of Array.isArray(entries) ? entries : []) {
    if (!k || typeof k.real !== 'string' || typeof k.stamp !== 'string' || !k.stamp || typeof k.sha256 !== 'string' || !k.sha256) continue;
    if (!known.has(k.real)) known.set(k.real, new Map());
    if (!known.get(k.real).has(k.stamp)) known.get(k.real).set(k.stamp, k.sha256);
  }
  return known;
}

async function hashFile(real, { max = Infinity, keep = 0, known = null, skip = null } = {}) {
  const fh = await fs.promises.open(real, fs.constants.O_RDONLY | NOFOLLOW);
  try {
    const st = await fh.stat({ bigint: true });
    const size = Number(st.size);
    const out = { size, mtimeMs: Number(st.mtimeNs) / 1e6, stamp: stampOf(st), sha256: null, text: null, why: '' };
    if (!st.isFile()) return Object.assign(out, { why: 'not-a-file' });
    if (typeof skip === 'function' && skip(st)) return Object.assign(out, { why: 'skipped' });
    const k = known ? knownOf(known) : null;
    const same = k && k.has(real) ? k.get(real).get(out.stamp) : undefined;
    if (same) return Object.assign(out, { sha256: same });
    if (size > max) return Object.assign(out, { why: 'too-large' });
    try {
      const hash = crypto.createHash('sha256');
      const chunk = Buffer.allocUnsafe(Math.max(1, Math.min(CHUNK, size)));
      let whole = size <= keep ? [] : null;
      let at = 0;
      while (at < size) {
        const { bytesRead } = await fh.read(chunk, 0, Math.min(chunk.length, size - at), at);
        if (!bytesRead) break;
        hash.update(chunk.subarray(0, bytesRead));
        if (whole) whole.push(Buffer.from(chunk.subarray(0, bytesRead)));
        at += bytesRead;
      }
      const text = whole ? Buffer.concat(whole) : null;
      whole = null;
      return Object.assign(out, { size: at, sha256: hash.digest('hex'), text });
    } catch (e) {
      return Object.assign(out, { why: 'unreadable', error: e });
    }
  } finally { try { await fh.close(); } catch (_) { /* closed */ } }
}

module.exports = { hashFile, knownOf, stampOf, CHUNK };
