// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Putting a file written next to another in its place with rename, for the stand-in Codex app-server's threads.json,
 * which the session list check reads while it is replaced (session-list.js, windows-renames.js). Agent Tower's own
 * files are written with src/files.js writeAtomic(), which tries a refused rename again on Windows with waits of its
 * own.
 *
 * On Windows a rename onto a file fails with EPERM, EBUSY or EACCES while another process has that file open in a way
 * that does not let it be replaced, and programs that look at every new file (an antivirus, the search indexer) open
 * one for a moment right after it is written. The rename is tried again a few times, waiting a little longer each time
 * (about half a second in all), and the last error is thrown. Elsewhere those errors do not pass with time, so they are
 * thrown at once.
 *
 *   renameSync(from, to, opts?)   fs.renameSync with those retries; opts.fs, opts.sleep(ms) and opts.onWindows stand in
 *                                 for the real ones
 *   onWindows                     whether renames are retried when opts.onWindows does not say, true on Windows
 */
const fs = require('fs');

const RETRIED = Object.freeze(['EPERM', 'EBUSY', 'EACCES']);
const WAITS_MS = Object.freeze([10, 20, 40, 80, 160, 250]);

/* The thread waits without spinning: the callers write a small file and go on, and have nothing to yield to. */
function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function renameSync(from, to, opts = {}) {
  const f = opts.fs || fs;
  const sleep = opts.sleep || sleepSync;
  const retry = typeof opts.onWindows === 'boolean' ? opts.onWindows : module.exports.onWindows;
  for (let i = 0; ; i++) {
    try {
      f.renameSync(from, to);
      return;
    } catch (e) {
      if (!retry || !e || !RETRIED.includes(e.code) || i >= WAITS_MS.length) throw e;
      sleep(WAITS_MS[i]);
    }
  }
}

module.exports = { renameSync, onWindows: process.platform === 'win32', RETRIED, WAITS_MS };
