// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The turns Agent Tower starts on its own in an OpenCode conversation shown on a chat page of this window: the message
 * of a wake-up the model set (wakeups.js) and the notice that a command the conversation left detached is no longer
 * running (detached-ends.js). Each goes through the conversation's gate, so that neither cuts into a turn, lands right
 * on the heels of one, or goes to a conversation no page shows any more or to another conversation.
 *
 * open(conv) makes the gate of conversation `conv` when the first page of it opens (or returns the one it already has)
 * and returns { gate, release }; release() once that page has closed, and the gate closes with the last one. Each part
 * that sends through gates hears of each new one with onOpen(fn), and of its end with the gate's onClose(fn).
 *
 * A gate is ready when its conversation is still the one it was made for (the same object, with the same id), has no
 * turn running or starting and waits for nothing (`status` idle), no turn of Agent Tower's is on its way, SETTLE_MS
 * have passed since the latest of these: its last turn ended, a message went to it, the gate was made (a page opening
 * or a window restoring its tabs); and canSend(id) allows it: the window tells it so that a page held while a program
 * outside Agent Tower writes the conversation sends nothing. Agent Tower announces a reply after five seconds without a
 * new turn; a turn of its own sooner would hold that back.
 *
 * whenReady(fn) runs fn() once the gate is ready: on the next tick if it already is, else once the conversation's turn
 * has ended and the settling time after it is over. The fns run one at a time in the order they came, the next only
 * while the gate is still ready, since one that sends makes it busy again. A gate has a timer only while a fn waits and
 * its conversation has settled into idle without yet being ready; a busy one waits for its turnEnd event. kick() looks
 * again after something the gate cannot hear of, such as an outside program letting go of the conversation. Closing
 * drops the fns that wait: what was to be sent then is the part's to keep or forget.
 *
 * send(text, { notice }) starts the turn with the conversation's sendNotice() when `notice` is set and it has one, else
 * its send(), only while the gate is ready; a Promise of the turn's turnEnd, or of null when nothing was sent.
 */

const SETTLE_MS = 10e3;

function createIdleTurns({ now = Date.now, settleMs = SETTLE_MS, timers = {}, canSend = () => true, log = () => {} } = {}) {
  const setTimer = timers.setTimeout || setTimeout;
  const clearTimer = timers.clearTimeout || clearTimeout;
  const settle = () => { const v = typeof settleMs === 'function' ? settleMs() : settleMs; return Number.isFinite(v) && v >= 0 ? v : SETTLE_MS; };
  const gates = new Map();
  const openers = new Set();

  function makeGate(conv) {
    const id = String(conv.id || '');
    let refs = 0;
    let closed = false;
    /* A message or turn is in flight, from its first event to its turnEnd. */
    let busy = conv.turnRunning === true || conv.status === 'working' || conv.status === 'waiting';
    let quietSince = now();
    let sending = false;
    let timer = null;
    const waiting = [];
    const closers = new Set();
    const allowed = () => { try { return canSend(id) !== false; } catch (_) { return false; } };
    const idleNow = () => !conv.disposed && (conv.status === undefined || conv.status === 'idle');
    const same = () => !closed && !conv.disposed && String(conv.id || '') === id && gates.get(conv) === gate;
    const settled = () => now() - quietSince >= settle();
    const ready = () => same() && !busy && !sending && idleNow() && settled() && allowed();
    const stop = () => { if (timer) { clearTimer(timer); timer = null; } };

    function arm() {
      stop();
      if (!waiting.length || !same() || busy || sending) return;
      const left = quietSince + settle() - now();
      timer = setTimer(fire, Math.max(0, left));
      if (timer && typeof timer.unref === 'function') timer.unref();
    }

    function fire() {
      timer = null;
      while (waiting.length && ready()) {
        const fn = waiting.shift();
        try { fn(); } catch (e) { log(`a turn of Agent Tower's for ${id}: ${(e && e.message) || e}`); }
      }
      /* Not ready only because it has not settled yet, as after a fn that went without sending: look again then. A
         conversation that is busy, waits or is held waits for an event or a kick() instead. */
      if (waiting.length && same() && !busy && !sending && idleNow() && !settled()) arm();
    }

    const off = conv.on((ev) => {
      if (!ev || typeof ev !== 'object' || closed) return;
      if (ev.type === 'turnStart' || (ev.type === 'userMessage' && ev.held !== true && !busy)) { busy = true; quietSince = now(); stop(); }
      else if (ev.type === 'turnEnd') { busy = false; sending = false; quietSince = now(); arm(); }
    });

    const gate = {
      id,
      conv,
      get closed() { return closed; },
      ready,
      whenReady(fn) {
        if (closed || typeof fn !== 'function') return () => {};
        waiting.push(fn);
        arm();
        return () => { const i = waiting.indexOf(fn); if (i >= 0) waiting.splice(i, 1); if (!waiting.length) stop(); };
      },
      kick: () => arm(),
      send(text, { notice = false } = {}) {
        if (!ready()) return Promise.resolve(null);
        sending = true;
        quietSince = now();
        stop();
        const fn = notice && typeof conv.sendNotice === 'function' ? conv.sendNotice : conv.send;
        let p;
        try { p = Promise.resolve(fn.call(conv, text)); } catch (e) { p = Promise.reject(e); }
        return p.then((end) => end || null, (e) => { log(`a turn of Agent Tower's for ${id} was not sent: ${(e && e.message) || e}`); return null; })
          .then((end) => { sending = false; if (!busy) quietSince = now(); arm(); return end; });
      },
      onClose(fn) { if (closed) { try { fn(); } catch (_) { /* gone */ } return () => {}; } closers.add(fn); return () => closers.delete(fn); },
      hold() { refs++; },
      drop() {
        if (closed || --refs > 0) return;
        closed = true;
        stop();
        waiting.length = 0;
        if (gates.get(conv) === gate) gates.delete(conv);
        try { if (typeof off === 'function') off(); else if (off && typeof off.dispose === 'function') off.dispose(); } catch (_) { /* gone */ }
        for (const fn of [...closers]) { try { fn(); } catch (e) { log(`closing the turns of ${id}: ${(e && e.message) || e}`); } }
        closers.clear();
      },
    };
    return gate;
  }

  return {
    open(conv) {
      if (!conv || typeof conv.on !== 'function' || !conv.id) return { gate: null, release: () => {} };
      let g = gates.get(conv);
      const fresh = !g;
      if (fresh) { g = makeGate(conv); gates.set(conv, g); }
      g.hold();
      if (fresh) for (const fn of [...openers]) { try { fn(g); } catch (e) { log(`opening the turns of ${g.id}: ${(e && e.message) || e}`); } }
      let done = false;
      return { gate: g, release: () => { if (!done) { done = true; g.drop(); } } };
    },
    onOpen(fn) {
      openers.add(fn);
      for (const g of [...gates.values()]) { try { fn(g); } catch (e) { log(`opening the turns of ${g.id}: ${(e && e.message) || e}`); } }
      return { dispose: () => openers.delete(fn) };
    },
    /* The open gate of conversation `id`, or null. */
    of(id) { for (const g of gates.values()) if (g.id === String(id || '') && !g.closed) return g; return null; },
    kick(id) { const g = this.of(id); if (g) g.kick(); },
    dispose() {
      openers.clear();
      for (const g of [...gates.values()]) { while (!g.closed) g.drop(); }
    },
  };
}

module.exports = { createIdleTurns, SETTLE_MS };
