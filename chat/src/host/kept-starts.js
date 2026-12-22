// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A new conversation a supervisor asked for, in a window whose program of that agent is not installed: the session
 * action 'create' carries the message it starts with and the supervisor that asked (`first`, docs/protocol.md), and the
 * source answers it at once with no id, so the supervisor learns only that it is not known (uncertain). The request is
 * kept here with its first message and how it was to open, and a notification says the agent is not installed, with
 * Install <name> (src/host/agent-install.js tell). Once the install finds the program, the conversation is started as
 * it was asked for, its first message is delivered to it, and the supervisor is told, with a notice (its words in
 * startedWords), that the agent was installed, the conversation is open (its key) and the first message reached it, or
 * why not. A request is kept for KEEP_MS at most, and MAX of them at once, the oldest going first: one whose
 * notification was dismissed, or whose install did not find the program, is dropped then, and nothing is said to the
 * supervisor.
 *
 *   createKeptStarts({ installs, deliver(sessionId, text, engine), notify(supervisor, text), keyOf(engine, sessionId),
 *     labelOf, keepMs, max, readyMs, retryMs, log, setTimeout, clearTimeout })
 *     keep(engine, first, start)  keeps a request: first { text, supervisor: { sourceId, sessionId } | null }, start()
 *                                 the Promise of the id of the conversation it starts ('' when none started)
 *     size()                      the requests kept now
 *     dispose()
 *   deliver resolves { outcome, reason } as the core's deliver() does, notify likewise; keyOf gives the supervisors'
 *   key of a conversation (src/supervisors/keys.js keyOf). A conversation just started may not take a message yet, as
 *   the core's list has not got it: a delivery answered notReceived is tried again every `retryMs`, for `readyMs`, as
 *   the supervisor's own request waits for the conversation to take one (src/supervisors/window.js READY_MS).
 */
const KEEP_MS = 30 * 60 * 1000;
const MAX = 20;
const READY_MS = 60000;
const RETRY_MS = 1000;
const TEXT_MAX = 200000;

/* The not-installed notification's words, and the notice the supervisor gets once its conversation started. */
const askWords = (label) => `${label} is not installed, so the conversation a supervisor asked for has not started. Install it to start that conversation with the supervisor's first message.`;
const startedWords = (label, key, d) => (d && d.outcome === 'submitted'
  ? `${label} was installed, and the conversation you asked for is open (${key}). Your first message was delivered to it.`
  : `${label} was installed, and the conversation you asked for is open (${key}), but your first message did not reach it: ${(d && d.reason) || (d && d.outcome) || 'it could not be delivered'}.`);

function createKeptStarts({ installs, deliver, notify, keyOf, labelOf = (e) => e, keepMs = KEEP_MS, max = MAX, readyMs = READY_MS, retryMs = RETRY_MS,
  log = () => {}, setTimeout: later = setTimeout, clearTimeout: stop = clearTimeout } = {}) {
  const kept = new Map();
  let seq = 0;
  const drop = (n, why) => {
    const r = kept.get(n);
    if (!r) return;
    kept.delete(n);
    stop(r.timer);
    if (why) log(`the ${labelOf(r.engine)} conversation a supervisor asked for is no longer kept: ${why}`);
  };
  async function start(n) {
    const r = kept.get(n);
    if (!r) return '';
    drop(n, '');
    const label = labelOf(r.engine);
    let id = '';
    try { id = String((await r.start()) || ''); } catch (e) { log(`starting the ${label} conversation a supervisor asked for failed: ${(e && e.message) || e}`); id = ''; }
    if (!id) return '';
    let d = null;
    for (const until = Date.now() + readyMs; ;) {
      try { d = await deliver(id, r.first.text, r.engine); } catch (e) { d = { outcome: 'notReceived', reason: String((e && e.message) || e).slice(0, 200) }; }
      if (!d || d.outcome !== 'notReceived' || Date.now() + retryMs > until) break;
      await new Promise((go) => later(go, retryMs));
    }
    log(`started ${id} for a supervisor once ${label} was installed; its first message: ${(d && d.outcome) || 'not delivered'}`);
    if (r.first.supervisor) {
      try { await notify(r.first.supervisor, startedWords(label, keyOf(r.engine, id), d)); } catch (e) { log(`telling the supervisor failed: ${(e && e.message) || e}`); }
    }
    return id;
  }
  return {
    keep(engine, first, startIt) {
      const text = first && typeof first.text === 'string' ? first.text.slice(0, TEXT_MAX) : '';
      if (!text.trim() || typeof startIt !== 'function') return false;
      const s = first.supervisor && typeof first.supervisor.sourceId === 'string' && typeof first.supervisor.sessionId === 'string'
        ? { sourceId: first.supervisor.sourceId, sessionId: first.supervisor.sessionId } : null;
      while (kept.size >= max) drop(kept.keys().next().value, 'too many were kept');
      const n = ++seq;
      const timer = later(() => drop(n, 'it was not installed in time'), keepMs);
      if (timer && typeof timer.unref === 'function') timer.unref();
      kept.set(n, { engine, first: { text, supervisor: s }, start: startIt, timer });
      Promise.resolve(installs.tell(engine, askWords(labelOf(engine)), { then: () => start(n) })).catch((e) => log(`the notification that ${labelOf(engine)} is not installed: ${(e && e.message) || e}`));
      return true;
    },
    size: () => kept.size,
    dispose() { for (const n of [...kept.keys()]) drop(n, ''); },
  };
}

module.exports = { createKeptStarts, askWords, startedWords, KEEP_MS, MAX };
