// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The listings of the conversations the host makes (listSessions, for a window or for the host's modules), one at a
 * time in each lane. An engine's listing can hold the host's only thread for seconds: Claude Code's looks at each
 * process that has a conversation open, and on macOS each look starts ps. While one runs nothing else in the host moves,
 * so a message a window sends meanwhile reaches its program only after the listing ends, and a program that starts
 * gets no further than its next step. A window that opens a conversation asks for several listings at once.
 *
 *   - A lane is the engines a listing names (host.js laneOf): Claude Code's listings and Codex's go in lanes of their
 *     own, so that one engine's listing, which may spend seconds waiting for its program's answers with the thread free,
 *     does not hold back the other's.
 *   - A listing asked for again under the same key (the same connection and options) while the earlier ask still waits
 *     to run is answered by that one run.
 *   - Each listing starts in a turn of the event loop of its own, after what came in meanwhile (setImmediate), and no
 *     sooner than min(B, gapMaxMs) after the one before it in its lane ended, B being how long the thread was busy while
 *     that one ran (busy()): the thread is free for the rest of the host at least as long as listings take it. A listing
 *     that waits for its program's answers takes little of it.
 *   - While holding() is true, none starts: the host holds them while a message it handed to a conversation lately has
 *     not reached the conversation's program yet, so that the message gets there first. A listing waits so for at most
 *     holdMaxMs after it was asked, well within the time a window waits for its answer (src/session-list.js PAGE_MS): a
 *     program that takes seconds to start would otherwise hold every listing asked meanwhile past it.
 *
 * createListings({ holding, now, setTimer, clearTimer, defer, gapMaxMs, holdStepMs, holdMaxMs, busy, log, slowMs }) gives
 *   run(key, job, lane)   Promise of what job() resolves to; '' as the key shares the run with no other ask; `lane`
 *                         defaults to ''
 *   nudge()         holding() may have turned false: a queue waiting only for that looks again now
 *   stop(error)     refuses the asks still waiting with `error`; the ones already running are left to finish
 *   size()          the asks waiting and running, in every lane
 * busy() gives how long the thread has been busy so far, in milliseconds (by default the event loop's own count,
 * performance.eventLoopUtilization); where it gives no number, a listing's whole run counts as busy. A listing that
 * ended slowMs or more after it was asked is logged with how long it waited to start, how long it ran and how much of
 * that the thread was busy, with the listing and whatever else ran between its steps, and how many asks waited behind
 * it in its lane.
 */
const { AsyncResource } = require('async_hooks');
const { performance } = require('perf_hooks');

const GAP_MAX_MS = 2000;
/* How often a held queue looks again whether it still has to wait. */
const HOLD_STEP_MS = 50;
/* How long a listing waits at most for a message just handed to reach its program. */
const HOLD_MAX_MS = 2000;
/* A listing that takes this long from its ask to its end is logged: half of what a window waits (PAGE_MS). */
const SLOW_MS = 5000;
const threadBusy = () => { try { return performance.eventLoopUtilization().active; } catch (_) { return NaN; } };

function createListings({ holding = () => false, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout, defer = setImmediate,
  gapMaxMs = GAP_MAX_MS, holdStepMs = HOLD_STEP_MS, holdMaxMs = HOLD_MAX_MS, busy = threadBusy, log = null, slowMs = SLOW_MS } = {}) {
  /* lane -> { name, queue, running, starting, timer, nextAt } */
  const lanes = new Map();
  let stopped = null;
  /* A job runs in the context the queue was made in, not in that of whichever ask happened to start it: a job that
     needs an environment of its own sets it itself. */
  const outside = AsyncResource.bind((fn) => fn());
  const held = () => { try { return holding() === true; } catch (_) { return false; } };
  const laneOf = (name) => {
    let l = lanes.get(name);
    if (!l) { l = { name, queue: [], running: false, starting: false, timer: null, nextAt: 0 }; lanes.set(name, l); }
    return l;
  };
  /* Whether the first listing in lane `l` is still held for a message just handed to a conversation. */
  const holds = (l) => !!l.queue.length && now() - l.queue[0].askedAt < holdMaxMs && held();
  const busyNow = () => { try { const b = Number(busy()); return Number.isFinite(b) ? b : NaN; } catch (_) { return NaN; } };

  function pump(l) {
    if (stopped || l.running || l.starting || l.timer || !l.queue.length) return;
    const wait = Math.max(0, l.nextAt - now());
    if (wait > 0 || holds(l)) {
      l.timer = setTimer(() => { l.timer = null; pump(l); }, wait > 0 ? wait : holdStepMs);
      return;
    }
    l.starting = true;
    defer(() => outside(() => {
      l.starting = false;
      if (stopped || !l.queue.length) return;
      if (holds(l)) { pump(l); return; }
      l.running = true;
      const item = l.queue.shift();
      const began = now();
      const busyAt = busyNow();
      Promise.resolve().then(item.job).then(
        (value) => { for (const w of item.waiters) w.resolve(value); },
        (error) => { for (const w of item.waiters) w.reject(error); },
      ).finally(() => {
        l.running = false;
        const spent = busyNow() - busyAt;
        const took = Number.isFinite(spent) ? spent : now() - began;
        const waited = began - item.askedAt, ran = now() - began;
        if (typeof log === 'function' && waited + ran >= slowMs) {
          try {
            log(`listing (${l.name || 'every engine'}) waited ${waited} ms to start and ran ${ran} ms, the thread busy ${Number.isFinite(spent) ? `${Math.round(spent)} ms` : 'an unknown time'} meanwhile with it and all else;`
              + ` ${l.queue.length} more waiting in its lane`);
          } catch (_) { /* not logged */ }
        }
        l.nextAt = now() + Math.min(gapMaxMs, Math.max(0, took));
        pump(l);
      });
    }));
  }

  return {
    run(key, job, lane = '') {
      if (stopped) return Promise.reject(stopped);
      const l = laneOf(String(lane || ''));
      return new Promise((resolve, reject) => {
        const same = key ? l.queue.find((x) => x.key === key) : null;
        if (same) same.waiters.push({ resolve, reject });
        else l.queue.push({ key: String(key || ''), job, waiters: [{ resolve, reject }], askedAt: now() });
        pump(l);
      });
    },
    nudge() {
      for (const l of lanes.values()) {
        if (!l.timer || l.nextAt > now()) continue;
        clearTimer(l.timer);
        l.timer = null;
        pump(l);
      }
    },
    stop(error) {
      stopped = error || new Error('the listings stopped');
      for (const l of lanes.values()) {
        if (l.timer) { clearTimer(l.timer); l.timer = null; }
        for (const item of l.queue.splice(0)) for (const w of item.waiters) w.reject(stopped);
      }
    },
    size: () => [...lanes.values()].reduce((n, l) => n + l.queue.length + (l.running ? 1 : 0), 0),
  };
}

module.exports = { createListings, GAP_MAX_MS, HOLD_STEP_MS, HOLD_MAX_MS };
