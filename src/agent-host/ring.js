// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The events of one conversation since the host opened it, each with its sequence number (1, 2, ...). The newest ones,
 * up to `maxBytes` of JSON, are kept; an older one moves into `base`, the history the conversation had when it opened,
 * so that base followed by the entries is always the whole conversation. A run of text or reasoning deltas alike but for
 * their text and the time each came (`at`) is kept as one entry of several parts, which gives the run as one event with
 * the first delta's time and fields and still answers since() for a number inside the run. A page joins such deltas into
 * one row with the time of the first (chat/src/ui/view-model.js), so the run draws as its deltas do.
 *
 *   push(ev, size)  numbers `ev` and keeps it; returns its number. `size`, when the caller has it, is the length of
 *                   JSON.stringify(ev), which the ring counts the event as: the host has it from the line it writes to
 *                   the journal, or reads back from there (journal.js), and the ring then does not serialize the event
 *                   again; without it the ring works it out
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

/* Whether `ev` is a text or reasoning delta, which a run can be made of. */
const isDelta = (ev) => MERGED.has(ev.type) && typeof ev.delta === 'string';
/* Whether delta `ev` joins the run that `first` began: the same type, and the same fields with the same values but for
   the text and the time. */
function joins(first, ev) {
  if (first.type !== ev.type) return false;
  const rest = (o) => Object.keys(o).filter((k) => k !== 'delta' && k !== 'at');
  const a = rest(first);
  const b = rest(ev);
  return a.length === b.length && b.every((k) => Object.prototype.hasOwnProperty.call(first, k) && same(first[k], ev[k]));
}
const same = (x, y) => x === y || (!!x && !!y && typeof x === 'object' && typeof y === 'object' && json(x) !== '' && json(x) === json(y));

function json(v) {
  try { return JSON.stringify(v) || ''; } catch (_) { return ''; }
}
const sizeOf = (ev) => json(ev).length;

function createRing({ maxBytes = MAX_BYTES, base = [], start = 0 } = {}) {
  const entries = [];
  const history = Array.isArray(base) ? base.slice() : [];
  let seq = Math.max(0, Math.floor(Number(start) || 0));
  let bytes = 0;
  /* The number of the last event moved into the history. */
  let folded = seq;

  /* An entry as one event: a run's first delta, its fields in their order, with the run's text from part `from` on. */
  const eventOf = (e, from = 0) => {
    if (!e.parts) return e.ev;
    const out = {};
    for (const k of Object.keys(e.ev)) out[k] = k === 'delta' ? e.parts.slice(from).join('') : e.ev[k];
    return out;
  };

  return {
    get seq() { return seq; },
    get length() { return entries.length; },
    get bytes() { return bytes; },
    push(ev, size) {
      seq += 1;
      const last = entries[entries.length - 1];
      if (last && last.parts && isDelta(ev) && last.last === seq - 1 && joins(last.ev, ev)) {
        last.parts.push(ev.delta);
        last.last = seq;
        last.bytes += ev.delta.length;
        bytes += ev.delta.length;
      } else {
        const own = Number.isSafeInteger(size) && size >= 0 ? size : sizeOf(ev);
        const e = { first: seq, last: seq, ev, bytes: own, ...(isDelta(ev) ? { parts: [ev.delta] } : {}) };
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
