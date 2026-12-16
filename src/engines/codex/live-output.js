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
 *   - the first piece held starts a wait of INTERVAL_MS, 50 ms, the interval Codex's own panel merges these pieces at;
 *     what came meanwhile then goes as one event, so a call that prints all the time gives one event in each wait;
 *   - once a call has passed on SHOWN characters, what a page shows of a result (chat/src/ui/view-model.js MAX_SHOWN, and
 *     all Codex's own panel keeps of a command's output), what it prints after them only adds to the count the page
 *     writes under them, and its pieces wait LATE_INTERVAL_MS, a second;
 *   - a call passes on at most MAX characters, a million: past that what it prints waits for its result, which gives
 *     all of it, so that a turn of several large commands still adds little to a journal of 32 MB.
 *
 *   add(id, delta)   holds what call `id` printed
 *   end(id)          the call has its result: what is held for it is dropped, and its wait called off
 *   clear()          the same for every call, as the conversation closes
 *   size             the calls it holds anything for or has passed anything on for
 *
 * `schedule(fn, ms)`, in place of setTimeout, returns a function that calls the wait off; `now()` gives each event's
 * time. `interval`, `lateInterval`, `shown` and `max` are there for checks.
 */
const INTERVAL_MS = 50;
const LATE_INTERVAL_MS = 1000;
const SHOWN = 20000;
const MAX = 1000000;

/* The start of `text` that fits in `room` code units, not cut between the two halves of a character. */
function fit(text, room) {
  if (text.length <= room) return text;
  const code = text.charCodeAt(room - 1);
  return text.slice(0, code >= 0xd800 && code <= 0xdbff ? room - 1 : room);
}

function createLiveOutput({ emit, now = Date.now, schedule = null, interval = INTERVAL_MS, lateInterval = LATE_INTERVAL_MS, shown = SHOWN, max = MAX } = {}) {
  const later = typeof schedule === 'function' ? schedule : (fn, ms) => {
    const t = setTimeout(fn, ms);
    if (t && typeof t.unref === 'function') t.unref();
    return () => clearTimeout(t);
  };
  /* Call id -> { held, given, cancel }: the text held, the characters passed on, and the wait running. */
  const calls = new Map();
  function pass(id) {
    const c = calls.get(id);
    if (!c) return;
    c.cancel = null;
    if (!c.held) return;
    const delta = c.held;
    c.held = '';
    c.given += delta.length;
    emit({ type: 'toolOutput', id, delta, at: now() });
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
      if (!c) { c = { held: '', given: 0, cancel: null }; calls.set(key, c); }
      const room = max - c.given - c.held.length;
      if (room <= 0) return;
      const piece = fit(delta, room);
      if (!piece) return;
      c.held += piece;
      if (!c.cancel) c.cancel = later(() => pass(key), c.given >= shown ? lateInterval : interval);
    },
    end,
    clear() { for (const key of [...calls.keys()]) end(key); },
    get size() { return calls.size; },
  };
}

module.exports = { createLiveOutput, INTERVAL_MS, LATE_INTERVAL_MS, SHOWN, MAX };
