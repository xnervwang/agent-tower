// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The events of one conversation since the host opened it, each with its sequence number (1, 2, ...). The newest ones,
 * up to `maxBytes` of JSON, are kept; an older one moves into `base`, the history the conversation had when it opened,
 * so that base followed by the entries is always the whole conversation. A run of text or reasoning deltas is kept as
 * one entry of several parts, which still answers since() for a number inside the run.
 *
 *   push(ev)        numbers `ev` and keeps it; returns its number
 *   since(n)        [{ seq, ev }] after number n, a run's deltas joined; null when an entry after n has moved into
 *                   base, so a reader that saw n must read everything again
 *   all()           base followed by every entry, as plain events
 *   seq             the last number given
 *
 * `start` is the number before the first event pushed, for a ring read back from the host's journal (journal.js),
 * whose earlier events are in `base` already.
 */
const MERGED = new Set(['text', 'reasoning']);
const MAX_BYTES = 32 * 1024 * 1024;

/* Whether `ev` is a bare delta that can join the run before it: nothing but its type and text. */
const bare = (ev) => MERGED.has(ev.type) && typeof ev.delta === 'string' && Object.keys(ev).every((k) => k === 'type' || k === 'delta');

function sizeOf(ev) {
  try { return JSON.stringify(ev).length; } catch (_) { return 0; }
}

function createRing({ maxBytes = MAX_BYTES, base = [], start = 0 } = {}) {
  const entries = [];
  const history = Array.isArray(base) ? base.slice() : [];
  let seq = Math.max(0, Math.floor(Number(start) || 0));
  let bytes = 0;
  /* The number of the last event moved into the history. */
  let folded = seq;

  const eventOf = (e, from = 0) => (e.parts ? { type: e.ev.type, delta: e.parts.slice(from).join('') } : e.ev);

  return {
    get seq() { return seq; },
    get length() { return entries.length; },
    get bytes() { return bytes; },
    push(ev) {
      seq += 1;
      const last = entries[entries.length - 1];
      if (last && last.parts && bare(ev) && last.ev.type === ev.type && last.last === seq - 1) {
        last.parts.push(ev.delta);
        last.last = seq;
        last.bytes += ev.delta.length;
        bytes += ev.delta.length;
      } else {
        const e = bare(ev) ? { first: seq, last: seq, ev: { type: ev.type }, parts: [ev.delta], bytes: ev.delta.length + 30 } : { first: seq, last: seq, ev, bytes: sizeOf(ev) };
        entries.push(e);
        bytes += e.bytes;
      }
      while (bytes > maxBytes && entries.length > 1) {
        const old = entries.shift();
        bytes -= old.bytes;
        history.push(eventOf(old));
        folded = old.last;
      }
      return seq;
    },
    since(n) {
      const after = Math.max(0, Math.floor(Number(n) || 0));
      if (after < folded) return null;
      const out = [];
      for (const e of entries) {
        if (e.last <= after) continue;
        out.push({ seq: e.last, ev: eventOf(e, e.first <= after ? after - e.first + 1 : 0) });
      }
      return out;
    },
    all() {
      return [...history, ...entries.map((e) => eventOf(e))];
    },
  };
}

module.exports = { createRing, MAX_BYTES };
