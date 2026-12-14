// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A stand-in for Windows refusing to replace a file another process has open, preloaded (node -r) into a run of
 * test/check.js by test/parts/96u-codex-windows.js. Renames onto a file named threads.json fail as Windows fails them,
 * and renames are retried as on Windows (src/engines/codex/replace-file.js onWindows). FAKE_WINDOWS_RENAMES says how:
 *
 *   twice    each such rename fails twice, with EPERM and then EBUSY, and then goes through
 *   unlock   a rename that would take failList out of the file fails every time, the others go through
 *
 * Each refusal adds a line to the file FAKE_WINDOWS_RENAMES_LOG names.
 */
const fs = require('fs');
const path = require('path');

require(path.join(__dirname, '..', '..', 'src', 'engines', 'codex', 'replace-file.js')).onWindows = true;

const mode = process.env.FAKE_WINDOWS_RENAMES || '';
const logFile = process.env.FAKE_WINDOWS_RENAMES_LOG || '';
const real = fs.renameSync;
const tries = new Map();
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };

const refuse = (code, from, to) => {
  if (logFile) fs.appendFileSync(logFile, `${code} ${path.basename(String(to))}\n`);
  return Object.assign(new Error(`${code}: operation not permitted, rename '${from}' -> '${to}'`), { code, syscall: 'rename' });
};

fs.renameSync = function renameSync(from, to) {
  if (path.basename(String(to)) === 'threads.json') {
    if (mode === 'twice') {
      const n = tries.get(from) || 0;
      tries.set(from, n + 1);
      if (n < 2) throw refuse(n === 0 ? 'EPERM' : 'EBUSY', from, to);
      tries.delete(from);
    } else if (mode === 'unlock') {
      const now = readJson(to);
      const next = readJson(from);
      if (now && now.failList && next && !next.failList) throw refuse('EPERM', from, to);
    }
  }
  return real.apply(this, arguments);
};
