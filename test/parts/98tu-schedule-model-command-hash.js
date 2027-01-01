// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The fingerprint of a model's command's files (src/schedules/model-command.js fingerprintOf) as it reads a large file,
 * such as a program the user installed: in chunks of CHUNK bytes on the handle it opened, so that the read holds no
 * more memory than a chunk and lets the host's event loop run between chunks, its SHA-256 that of the whole file read
 * at once. A file whose identity (device, inode, size, and change and status-change times in nanoseconds) is that of
 * a known entry keeps the entry's hash without being read again; one byte changed, its change time put back, is read
 * again and told, since its status-change time moved.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp }) => {
  const M = require(path.join(__dirname, '..', '..', 'src', 'schedules', 'model-command.js'));
  const CHUNK = M.CHUNK || 1024 * 1024;
  const dir = fs.realpathSync(tmp('model-hash'));
  const big = path.join(dir, 'big.bin');
  const SIZE = 40 * 1024 * 1024 + 12345;
  {
    const fd = fs.openSync(big, 'w');
    const piece = crypto.randomBytes(1024 * 1024);
    for (let at = 0; at < SIZE; at += piece.length) fs.writeSync(fd, piece, 0, Math.min(piece.length, SIZE - at));
    fs.closeSync(fd);
  }

  /* ── Memory and the event loop while it reads ── */
  const before = process.memoryUsage().arrayBuffers;
  let peak = 0, ticks = 0, on = true;
  const sample = () => { peak = Math.max(peak, process.memoryUsage().arrayBuffers - before); if (on) { ticks++; setImmediate(sample); } };
  setImmediate(sample);
  const got = await M.fingerprintOf([big], { platform: 'linux' });
  peak = Math.max(peak, process.memoryUsage().arrayBuffers - before);
  on = false;
  const seenTicks = ticks;
  eq([peak <= CHUNK + 256 * 1024, seenTicks >= 10], [true, true],
    `reading ${SIZE} bytes holds no more memory than a chunk, and the event loop runs between chunks (${Math.round(peak / 1024)} KB more at most, ${seenTicks} turns)`);

  /* ── The same hash as the whole file read at once ── */
  const whole = crypto.createHash('sha256').update(fs.readFileSync(big)).digest('hex');
  const entry = (got.fingerprint || [])[0] || {};
  eq([entry.sha256 === whole, entry.size, entry.exempt, typeof (got.texts || {})[big]], [true, SIZE, false, 'undefined'],
    'its SHA-256 is that of the whole file, its size the bytes read, and a file larger than COPY_MAX keeps no text');

  /* ── A known identity keeps its hash; a changed one is read again ── */
  const known = [{ real: big, stamp: entry.stamp, sha256: 'f'.repeat(64) }];
  const kept = await M.fingerprintOf([big], { platform: 'linux', known });
  eq([typeof entry.stamp, ((kept.fingerprint || [])[0] || {}).sha256], ['string', 'f'.repeat(64)],
    'a file whose device, inode, size and times are those a known entry gives keeps that entry\'s hash, not read again');
  const st = fs.statSync(big);
  const fd = fs.openSync(big, 'r+');
  const was = Buffer.alloc(1);
  fs.readSync(fd, was, 0, 1, 1234567);
  // The file is random bytes: write the byte's complement, so that the byte surely changes.
  fs.writeSync(fd, Buffer.from([was[0] ^ 0xff]), 0, 1, 1234567);
  fs.closeSync(fd);
  fs.utimesSync(big, st.atime, st.mtime);
  const after = await M.fingerprintOf([big], { platform: 'linux', known: got.fingerprint || [] });
  const a = (after.fingerprint || [])[0] || {};
  eq([a.sha256 === crypto.createHash('sha256').update(fs.readFileSync(big)).digest('hex'), a.sha256 !== entry.sha256, M.changeOf(got.fingerprint, after.fingerprint)], [true, true, `${big} changed`],
    'one byte changed, its change time put back, is read again: its status-change time moved, and the change is told');
};
