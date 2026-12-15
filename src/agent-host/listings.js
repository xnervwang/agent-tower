// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The listings of the conversations the host makes (listSessions, for a window or for the host's modules), one at a
 * time. An engine's listing can hold the host's only thread for seconds: Claude Code's looks at each process that has a
 * conversation open, and on macOS each look starts ps. While one runs nothing else in the host moves, so a message a
 * window sends then is written to its program only after it, and a program that starts gets no further than its next
 * step. A window that opens a conversation asks for several listings at once.
 *
 *   - A listing asked for again under the same key (the same connection and options) while the earlier ask still waits
 *     to run is answered by that one run.
 *   - Each listing starts in a turn of the event loop of its own, after what came in meanwhile (setImmediate), and no
 *     sooner than min(T, gapMaxMs) after the one before it ended, T being how long that one took: the thread is free for
 *     the rest of the host at least as long as listings take it.
 *   - While holding() is true, none starts: the host holds them while a message it handed to a conversation lately has
 *     not reached the conversation's program yet, so that the message gets there first.
 *
 * createListings({ holding, now, setTimer, clearTimer, defer, gapMaxMs, holdStepMs }) gives
 *   run(key, job)   Promise of what job() resolves to; '' as the key shares the run with no other ask
 *   nudge()         holding() may have turned false: a queue waiting only for that looks again now
 *   stop(error)     the asks still waiting are refused with `error`; the one running ends as it does
 *   size()          the asks waiting and running
 */
const { AsyncResource } = require('async_hooks');

const GAP_MAX_MS = 2000;
/* How often a held queue looks again whether it still has to wait. */
const HOLD_STEP_MS = 50;

function createListings({ holding = () => false, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout, defer = setImmediate,
  gapMaxMs = GAP_MAX_MS, holdStepMs = HOLD_STEP_MS } = {}) {
  const queue = [];
  let running = false;
  let starting = false;
  let timer = null;
  let nextAt = 0;
  let stopped = null;
  /* A job runs in the context the queue was made in, not in that of whichever ask happened to start it: a job that
     needs an environment of its own sets it itself. */
  const outside = AsyncResource.bind((fn) => fn());
  const held = () => { try { return holding() === true; } catch (_) { return false; } };

  function pump() {
    if (running || starting || timer || !queue.length) return;
    const wait = Math.max(0, nextAt - now());
    if (wait > 0 || held()) {
      timer = setTimer(() => { timer = null; pump(); }, wait > 0 ? wait : holdStepMs);
      return;
    }
    starting = true;
    defer(() => outside(() => {
      starting = false;
      if (!queue.length) return;
      if (held()) { pump(); return; }
      running = true;
      const item = queue.shift();
      const began = now();
      Promise.resolve().then(item.job).then(
        (value) => { for (const w of item.waiters) w.resolve(value); },
        (error) => { for (const w of item.waiters) w.reject(error); },
      ).finally(() => {
        running = false;
        nextAt = now() + Math.min(gapMaxMs, Math.max(0, now() - began));
        pump();
      });
    }));
  }

  return {
    run(key, job) {
      if (stopped) return Promise.reject(stopped);
      return new Promise((resolve, reject) => {
        const same = key ? queue.find((x) => x.key === key) : null;
        if (same) same.waiters.push({ resolve, reject });
        else queue.push({ key: String(key || ''), job, waiters: [{ resolve, reject }] });
        pump();
      });
    },
    nudge() {
      if (!timer || nextAt > now()) return;
      clearTimer(timer);
      timer = null;
      pump();
    },
    stop(error) {
      stopped = error || new Error('the listings stopped');
      if (timer) { clearTimer(timer); timer = null; }
      for (const item of queue.splice(0)) for (const w of item.waiters) w.reject(stopped);
    },
    size: () => queue.length + (running ? 1 : 0),
  };
}

module.exports = { createListings, GAP_MAX_MS, HOLD_STEP_MS };
