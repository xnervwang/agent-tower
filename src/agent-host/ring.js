// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The events of one conversation since the host opened it, each with its sequence number (1, 2, ...), after `base`, the
 * history the conversation had when it opened, so that base followed by the entries is always the whole conversation.
 * The newest ones, up to `maxBytes` of JSON, are kept as entries. A run of text or reasoning deltas alike but for their
 * text and the time each came (`at`) is kept as one entry of several parts, which gives the run as one event with the
 * first delta's time and fields and still answers since() for a number inside the run. A page joins such deltas into
 * one row with the time of the first (chat/src/ui/view-model.js), so the run draws as its deltas do.
 *
 * What comes before the entries is kept in one of two ways. Without `older`, in memory: an entry that leaves the ring
 * moves into the history after base. With `older(from, upTo)`, which reads the conversation back from where every event
 * is written as it comes (the host's journal, journal.js earlier()), the ring keeps base in memory only while base and
 * the entries fit in maxBytes together (base counted as `baseBytes` when the caller has it, as JSON.stringify of each
 * event would count it), then lets go of it, and keeps none of the entries that leave: all() reads them back, its
 * memory staying at maxBytes however long the conversation grows. `older` gives { base, events }: the history before
 * number `from` + 1, and [{ seq, ev }] from that number to `upTo`, each event as it came; or null when it cannot, and
 * all() then gives the entries alone.
 *
 *   push(ev, size)  numbers `ev` and keeps it; returns its number. `size`, when the caller has it, is the length of
 *                   JSON.stringify(ev), which the ring counts the event as: the host has it from the line it writes to
 *                   the journal, or reads back from there (journal.js), and the ring then does not serialize the event
 *                   again; without it the ring works it out
 *   since(n)        [{ seq, ev }] after number n, a run's deltas joined; null when an entry after n has left the ring,
 *                   so a reader that saw n must read everything again
 *   all()           base followed by every entry, as plain events
 *   has(type)       whether an event of that type is among them, without reading anything back
 *   seq             the last number given
 *   length, bytes   the entries, and the size they are counted as
 *   held            with `older`, the size of all it keeps in memory: the entries, and the history while it is kept
 *
 * `start` is the number before the first event pushed, for a ring read back from the host's journal (journal.js),
 * whose earlier events are in `base` already.
 */
const MERGED = new Set(['text', 'reasoning']);
/* About 170 turns of a Claude Code conversation (some 6 KB of events a turn): far more than a window that connects
   again after a moment has missed, and what a window that opens the conversation reads back of the rest costs some
   3 ms a megabyte. */
const MAX_BYTES = 1024 * 1024;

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

/* Takes event `ev`, numbered `seq`, into `list`: into its last entry when it goes on that entry's run, else as an entry
   of its own, counted as `size`. Returns the bytes it adds. */
function take(list, seq, ev, size) {
  const last = list[list.length - 1];
  if (last && last.parts && isDelta(ev) && last.last === seq - 1 && joins(last.ev, ev)) {
    last.parts.push(ev.delta);
    last.last = seq;
    last.bytes += ev.delta.length;
    return ev.delta.length;
  }
  const own = Number.isSafeInteger(size) && size >= 0 ? size : sizeOf(ev);
  list.push({ first: seq, last: seq, ev, bytes: own, ...(isDelta(ev) ? { parts: [ev.delta] } : {}) });
  return own;
}
/* An entry as one event: a run's first delta, its fields in their order, with the run's text from part `from` on. */
function eventOf(e, from = 0) {
  if (!e.parts) return e.ev;
  const out = {};
  for (const k of Object.keys(e.ev)) out[k] = k === 'delta' ? e.parts.slice(from).join('') : e.ev[k];
  return out;
}

function createRing({ maxBytes = MAX_BYTES, base = [], start = 0, older = null, baseBytes } = {}) {
  const readBack = typeof older === 'function' ? older : null;
  const entries = [];
  /* What comes before the entries, while it is kept in memory; null once it is read back from `older` instead. */
  let history = Array.isArray(base) ? base.slice() : [];
  let seq = Math.max(0, Math.floor(Number(start) || 0));
  const from = seq;
  let bytes = 0;
  /* The number of the last event moved out of the entries. */
  let folded = seq;
  /* The size of the history kept, counted only where it can be let go of. */
  let histBytes = 0;
  if (readBack) {
    if (Number.isSafeInteger(baseBytes) && baseBytes >= 0) histBytes = baseBytes;
    else for (const ev of history) { histBytes += sizeOf(ev); if (histBytes > maxBytes) break; }
    if (histBytes > maxBytes) { history = null; histBytes = 0; }
  }
  const types = new Set();
  for (const ev of Array.isArray(base) ? base : []) if (ev && typeof ev === 'object') types.add(ev.type);

  /* The events before the entries, read back: the history first, then the events from `from` on joined into runs as
     the entries were. */
  function before() {
    let got = null;
    try { got = readBack(from, folded); } catch (_) { got = null; }
    if (!got || !Array.isArray(got.base) || !Array.isArray(got.events)) return [];
    const runs = [];
    for (const x of got.events) take(runs, x.seq, x.ev, 0);
    return [...got.base, ...runs.map((e) => eventOf(e))];
  }

  return {
    get seq() { return seq; },
    get length() { return entries.length; },
    get bytes() { return bytes; },
    get held() { return bytes + histBytes; },
    push(ev, size) {
      seq += 1;
      if (ev && typeof ev === 'object') types.add(ev.type);
      bytes += take(entries, seq, ev, size);
      if (readBack && history && bytes + histBytes > maxBytes) { history = null; histBytes = 0; }
      while (bytes > maxBytes && entries.length > 1) {
        const old = entries.shift();
        bytes -= old.bytes;
        if (history) history.push(eventOf(old));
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
      return [...(history || before()), ...entries.map((e) => eventOf(e))];
    },
    has: (type) => types.has(type),
  };
}

module.exports = { createRing, MAX_BYTES };
