// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a command prints while it runs, as the conversation's toolOutput events (src/engines/contract.js). Codex sends
 * item/commandExecution/outputDelta, the text of each piece a command prints, which can be thousands a second, and each
 * event a conversation gives is written to the conversation host's journal and sent to every window that shows it
 * (src/agent-host/host.js onEvent). So a call's pieces are held and passed on together:
 *
 *   - the first piece held starts a wait; what came meanwhile then goes as one event, so a call that prints all the
 *     time gives one event in each wait;
 *   - an event carries at most the last SHOWN characters of what came in its wait, 20000, all a page shows of a
 *     running call (chat/src/ui/view-model.js) and all Codex's own panel keeps of a command's output; `skipped` says how
 *     many came before them, so that a page shows the end of what was printed, as Codex's panel does;
 *   - the wait is INTERVAL_MS, 50 ms, the interval Codex's own panel merges these pieces at, until the call has passed
 *     on SHOWN characters; then LATE_INTERVAL_MS, a second, until it has passed on LATE_MAX, a million; then
 *     SLOW_INTERVAL_MS, five seconds;
 *   - a call passes on at most MAX characters, four million: past that what it prints waits for its result, which
 *     gives all of it. A journal trims only at a turn's end, so this bounds what one command adds to it within a turn.
 *
 *   add(id, delta)   holds what call `id` printed
 *   end(id)          the call has its result: what is held for it is dropped, and its wait called off
 *   clear()          the same for every call, as the conversation closes
 *   size             the calls it holds anything for or has passed anything on for
 *   holding          whether it holds anything printed for an event still to come
 *
 * `schedule(fn, ms)`, in place of setTimeout, returns a function that calls the wait off; `now()` gives each event's
 * time. `interval`, `lateInterval`, `slowInterval`, `shown`, `lateMax` and `max` are there for checks.
 *
 * A page draws a command's output as text, so a terminal's colour and cursor codes in it (ESC [ ... letter, ESC ] ...
 * BEL or ESC \, ESC ( B) would be boxes and bracket codes between the words: plainOutput(text) leaves them out, and so
 * does each event, holding back a code cut off at the end of its wait until the rest comes (CODE_BEGUN).
 */
const INTERVAL_MS = 50;
const LATE_INTERVAL_MS = 1000;
const SLOW_INTERVAL_MS = 5000;
const SHOWN = 20000;
const LATE_MAX = 1000000;
const MAX = 4000000;

const TERMINAL_CODES = /\u001b\[[0-9;?]*[ -\/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[ -\/]*[0-~]/g;
/* A code cut off at the end of a piece. */
const CODE_BEGUN = /\u001b(?:\[[0-9;?]*[ -\/]*|\][^\u0007\u001b]*\u001b?|[ -\/]+)?$/;
const plainOutput = (text) => String(text).replace(TERMINAL_CODES, '');

/* The end of `text` in at most `room` code units, not cut between the two halves of a character. */
function tail(text, room) {
  if (text.length <= room) return text;
  let at = text.length - room;
  const code = text.charCodeAt(at);
  if (code >= 0xdc00 && code <= 0xdfff) at += 1;
  return text.slice(at);
}

function createLiveOutput({ emit, now = Date.now, schedule = null, interval = INTERVAL_MS, lateInterval = LATE_INTERVAL_MS,
  slowInterval = SLOW_INTERVAL_MS, shown = SHOWN, lateMax = LATE_MAX, max = MAX } = {}) {
  const later = typeof schedule === 'function' ? schedule : (fn, ms) => {
    const t = setTimeout(fn, ms);
    if (t && typeof t.unref === 'function') t.unref();
    return () => clearTimeout(t);
  };
  /* Call id -> { held, skipped, given, cancel }: the end of the text held, how much came before it in this wait, the
     characters passed on, and the wait running. */
  const calls = new Map();
  const waitFor = (given) => (given < shown ? interval : given < lateMax ? lateInterval : slowInterval);
  function pass(id) {
    const c = calls.get(id);
    if (!c) return;
    c.cancel = null;
    if (!c.held) return;
    const begun = CODE_BEGUN.exec(c.held);
    const rest = begun ? begun[0] : '';
    const delta = plainOutput(rest ? c.held.slice(0, -rest.length) : c.held);
    const skipped = c.skipped;
    c.held = rest;
    c.skipped = 0;
    if (rest) c.cancel = later(() => pass(id), waitFor(c.given));
    if (!delta) return;
    c.given += delta.length;
    emit({ type: 'toolOutput', id, delta, ...(skipped > 0 ? { skipped } : {}), at: now() });
  }
  function end(id) {
    const c = calls.get(String(id || ''));
    if (!c) return;
    if (c.cancel) c.cancel();
    calls.delete(String(id || ''));
  }
  return {
    add(id, delta) {
      const key = String(id || '');
      if (!key || typeof delta !== 'string' || !delta) return;
      let c = calls.get(key);
      if (!c) { c = { held: '', skipped: 0, given: 0, cancel: null }; calls.set(key, c); }
      if (c.given >= max) return;
      const all = c.held + delta;
      const kept = tail(all, Math.min(shown, max - c.given));
      c.skipped += all.length - kept.length;
      c.held = kept;
      if (!c.cancel) c.cancel = later(() => pass(key), waitFor(c.given));
    },
    end,
    clear() { for (const key of [...calls.keys()]) end(key); },
    get size() { return calls.size; },
    get holding() { for (const c of calls.values()) if (c.held) return true; return false; },
  };
}

module.exports = { createLiveOutput, plainOutput, INTERVAL_MS, LATE_INTERVAL_MS, SLOW_INTERVAL_MS, SHOWN, LATE_MAX, MAX };
