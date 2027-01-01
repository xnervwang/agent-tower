// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The fingerprint of the files a user's command names (src/schedules/command-files.js fingerprintOf) reads them as a
 * model's command's are read (src/schedules/model-command.js), through the one reading both call
 * (src/schedules/file-hash.js hashFile): in chunks on the handle it opened, so that a large file the command names holds
 * no more memory than a chunk and lets the event loop run between chunks; a file whose identity is that of a known entry
 * keeps the entry's hash, not read again; one byte changed is told. What it did before stays: a file over HASH_MAX is
 * kept by its size and change time, one that is not there by a size of -1.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp }) => {
  const F = require(path.join(__dirname, '..', '..', 'src', 'schedules', 'command-files.js'));
  const M = require(path.join(__dirname, '..', '..', 'src', 'schedules', 'model-command.js'));
  let H = null;
  try { H = require(path.join(__dirname, '..', '..', 'src', 'schedules', 'file-hash.js')); } catch (_) { H = null; }
  const CHUNK = (H && H.CHUNK) || 1024 * 1024;
  const dir = fs.realpathSync(tmp('files-hash'));
  const big = path.join(dir, 'data.bin');
  const SIZE = 15 * 1024 * 1024 + 4321;
  {
    const fd = fs.openSync(big, 'w');
    const piece = crypto.randomBytes(1024 * 1024);
    for (let at = 0; at < SIZE; at += piece.length) fs.writeSync(fd, piece, 0, Math.min(piece.length, SIZE - at));
    fs.closeSync(fd);
  }
  const files = [{ path: big, real: big }];

  /* ── Memory and the event loop while it reads a file the command names ── */
  const before = process.memoryUsage().arrayBuffers;
  let peak = 0, ticks = 0, on = true;
  const sample = () => { peak = Math.max(peak, process.memoryUsage().arrayBuffers - before); if (on) { ticks++; setImmediate(sample); } };
  setImmediate(sample);
  const got = await F.fingerprintOf(files);
  peak = Math.max(peak, process.memoryUsage().arrayBuffers - before);
  on = false;
  const seen = ticks;
  eq([peak <= CHUNK + 256 * 1024, seen >= 10], [true, true],
    `reading ${SIZE} bytes a user's command names holds no more memory than a chunk, and the event loop runs between chunks (${Math.round(peak / 1024)} KB more at most, ${seen} turns)`);
  const whole = crypto.createHash('sha256').update(fs.readFileSync(big)).digest('hex');
  const e = (got || [])[0] || {};
  eq([e.sha256 === whole, e.size, e.path, e.real], [true, SIZE, big, big], 'its SHA-256 is that of the whole file, with its size, path and real path');

  /* ── A known identity keeps its hash; one byte changed is told ── */
  const kept = await F.fingerprintOf(files, { known: [{ real: big, stamp: e.stamp, sha256: 'f'.repeat(64) }] });
  eq([typeof e.stamp, ((kept || [])[0] || {}).sha256], ['string', 'f'.repeat(64)], 'a file whose identity is that of a known entry keeps the entry\'s hash, not read again');
  const fd = fs.openSync(big, 'r+');
  const was = Buffer.alloc(1);
  fs.readSync(fd, was, 0, 1, 777777);
  // The file is random bytes: write the byte's complement, so that the byte surely changes.
  fs.writeSync(fd, Buffer.from([was[0] ^ 0xff]), 0, 1, 777777);
  fs.closeSync(fd);
  const after = await F.fingerprintOf(files, { known: got || [] });
  eq([F.sameFingerprint(got, after), ((after || [])[0] || {}).sha256 === crypto.createHash('sha256').update(fs.readFileSync(big)).digest('hex')], [false, true],
    'one byte changed, the file is read again and the fingerprint tells the change');

  /* ── What it did before stays ── */
  const huge = path.join(dir, 'huge.bin');
  fs.writeFileSync(huge, '');
  fs.truncateSync(huge, F.HASH_MAX + 1);
  const gone = path.join(dir, 'gone.bin');
  const odd = await F.fingerprintOf([{ path: huge, real: huge }, { path: gone, real: gone }]);
  eq([(odd || []).map((x) => [x.size, x.sha256]), typeof ((odd || [])[0] || {}).mtimeMs], [[[F.HASH_MAX + 1, ''], [-1, '']], 'number'],
    'a file over 16 MB is kept by its size and change time, unread, and one that is not there by a size of -1');

  /* ── One reading for both ── */
  const calls = [];
  let shared = false;
  if (H && typeof H.hashFile === 'function') {
    const real = H.hashFile;
    H.hashFile = (file, opts) => { calls.push(file); return real(file, opts); };
    try {
      const small = path.join(dir, 'small.txt');
      fs.writeFileSync(small, 'small\n');
      await F.fingerprintOf([{ path: small, real: small }]);
      await M.fingerprintOf([small], { platform: process.platform === 'win32' ? 'win32' : 'linux' });
      shared = calls.length === 2 && calls.every((c) => c === small);
    } finally { H.hashFile = real; }
  }
  eq(shared, true, 'the fingerprint of a user\'s command and that of a model\'s read a file through the one reading, file-hash.js hashFile');
};
