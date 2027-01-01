// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When the session list tries again to delete a temporary conversation whose delete its source refused
 * (src/session-list.js deleteTemps), as one another process holds: FIRST_MS after the first try, twice as long after
 * each further one, at most MAX_MS apart. Without the wait the list's refresh after a try started the next one at once,
 * and a delete that kept being refused ran hundreds of times a second, each with a line in the log. One whose delete
 * failed, its agent's program unable to delete it, is not tried again by itself while it stays due at the time it
 * failed at (stop()): the user is told, and Delete Now tries again. Delete Now, Keep and a delete that is done start
 * the count again (clear()). Kept in memory only: a window that starts again tries at its first refresh.
 *
 * createTempRetry({ now }) gives:
 *   failed(key)        a try of row `key` was refused: the wait in ms before the next one
 *   stop(key, due)     a try of `key`, due at `due`, failed: none comes by itself while it is due at `due`
 *   stopped(key, due)  whether that holds for `key` due at `due`
 *   clear(key)         the next try of `key` may come at once
 *   at(key)            when `key` may be tried next, 0 when at once
 *   waiting(key)       whether that time is still to come
 */
const FIRST_MS = 5000;
const MAX_MS = 5 * 60e3;

function createTempRetry({ now = Date.now, firstMs = FIRST_MS, maxMs = MAX_MS } = {}) {
  const tries = new Map();
  return {
    failed(key) {
      const n = ((tries.get(key) || {}).n || 0) + 1;
      const wait = Math.min(maxMs, firstMs * 2 ** Math.min(n - 1, 20));
      tries.set(key, { n, at: now() + wait });
      return wait;
    },
    stop(key, due) { tries.set(key, { n: 0, at: 0, due: Number(due) || 0 }); },
    stopped(key, due) { const t = tries.get(key); return !!t && t.due > 0 && t.due === due; },
    clear(key) { tries.delete(key); },
    at(key) { const t = tries.get(key); return t ? t.at : 0; },
    waiting(key) { const t = tries.get(key); return !!t && t.at > now(); },
  };
}

/* A wait in words for the log: "5 s", "2 min 40 s". */
function waitText(ms) {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`;
}

module.exports = { createTempRetry, waitText, FIRST_MS, MAX_MS };
