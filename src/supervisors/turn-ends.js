// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When each conversation's latest turn ended, from the events of the conversations a place runs, for the session table's
 * `endedAt` (src/supervisors/notices.js): a turn that starts and ends between two passes of the notices is never seen
 * working, and its end is what shows it ran. The conversation host gives its conversations' events (moduleApi onEvent);
 * a turn counts when its turnEnd names the turn, not for the turnEnd a refused message resolves with. The time is when
 * the end was heard here, on the same clock as the passes.
 *
 * createTurnEnds({ onEvent, now }) -> { endedOf(hostKey), annotate(rows, hostKeyOf), dispose() }: `onEvent(fn)` calls
 * fn({ key, ev }) for each event and returns { dispose }; annotate() sets endedAt on each row of the session table whose
 * conversation's end was heard, `hostKeyOf(row)` giving its key among the events.
 *
 * No editor API here.
 */
const MAX_KEPT = 1000;

function createTurnEnds({ onEvent, now = Date.now } = {}) {
  const ended = new Map();
  let sub = null;
  try {
    sub = typeof onEvent === 'function' ? onEvent((x) => {
      const ev = x && x.ev;
      if (!ev || ev.type !== 'turnEnd' || !ev.turnId || typeof x.key !== 'string') return;
      ended.delete(x.key);
      ended.set(x.key, now());
      if (ended.size > MAX_KEPT) ended.delete(ended.keys().next().value);
    }) : null;
  } catch (_) { sub = null; }

  const endedOf = (k) => ended.get(String(k || '')) || 0;
  function annotate(rows, hostKeyOf) {
    const list = Array.isArray(rows) ? rows : [];
    for (const r of list) {
      if (!r || typeof r !== 'object') continue;
      let k = '';
      try { k = hostKeyOf(r) || ''; } catch (_) { k = ''; }
      const at = endedOf(k);
      if (at > (Number(r.endedAt) || 0)) r.endedAt = at;
    }
    return list;
  }

  return {
    endedOf,
    annotate,
    dispose() { try { if (sub && typeof sub.dispose === 'function') sub.dispose(); } catch (_) { /* gone */ } sub = null; ended.clear(); },
  };
}

module.exports = { createTurnEnds };
