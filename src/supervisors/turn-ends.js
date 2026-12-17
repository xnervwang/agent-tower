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
 * The same events give the `claude --bg` sessions a conversation started that ended without finishing, for the session
 * table's `endedWork` (the notices' `ended`), as Claude Code Plus finds them (its src/steward-watch.js howEnded): a
 * session seen running whose end says it failed, was stopped or lost its process, unless the conversation stopped or
 * removed it itself with `claude stop <id>` or `claude rm <id>` in a Bash call. One already ended when first heard of,
 * as the program replays its transcript, is not counted.
 *
 * createTurnEnds({ onEvent, now }) -> { endedOf(hostKey), annotate(rows, hostKeyOf), dispose() }: `onEvent(fn)` calls
 * fn({ key, ev }) for each event and returns { dispose }; annotate() sets endedAt on each row of the session table whose
 * conversation's end was heard, and endedWork, [{ key, running: false, why }], on each whose sessions ended so,
 * `hostKeyOf(row)` giving its key among the events.
 *
 * No editor API here.
 */
const MAX_KEPT = 1000;
const MAX_ENDED = 20;
const UNFINISHED = new Set(['failed', 'stopped', 'died']);
const OWN_STOP = /\b(?:stop|rm)\s+["']?([0-9a-f]{8})\b/g;

/* The words for session `id` (title `title`) that ended with `outcome`, after the conversation's name in the notice. */
const endedWords = (id, title, outcome) => `background session ${title ? `"${String(title).slice(0, 80)}" ` : ''}(${id}) ended without finishing: ${
  outcome === 'died' ? 'its process is gone' : `its state is ${outcome}`}`;

function createTurnEnds({ onEvent, now = Date.now } = {}) {
  const ended = new Map();
  /* Per conversation: { running: Set of session ids seen running, own: Set of ids it stopped itself, work: Map(id -> entry) }. */
  const bg = new Map();
  const bgOf = (k) => {
    let b = bg.get(k);
    if (!b) { b = { running: new Set(), own: new Set(), work: new Map() }; bg.set(k, b); if (bg.size > MAX_KEPT) bg.delete(bg.keys().next().value); }
    return b;
  };
  const sessionEvent = (k, ev) => {
    const id = String(ev.id || '');
    if (!/^[0-9a-f]{8}$/.test(id)) return;
    const b = bgOf(k);
    if (ev.status === 'running') { b.running.add(id); return; }
    if (ev.status !== 'done' || !b.running.has(id)) return;
    b.running.delete(id);
    const outcome = String(ev.outcome || '');
    if (!UNFINISHED.has(outcome) || b.own.has(id) || b.work.has(id)) return;
    b.work.set(id, { key: `job:${id}`, running: false, why: endedWords(id, ev.title, outcome) });
    while (b.work.size > MAX_ENDED) b.work.delete(b.work.keys().next().value);
  };
  let sub = null;
  try {
    sub = typeof onEvent === 'function' ? onEvent((x) => {
      const ev = x && x.ev;
      if (!ev || typeof x.key !== 'string') return;
      if (ev.type === 'toolCall' && ev.name === 'Bash' && ev.input && typeof ev.input.command === 'string') {
        for (const m of ev.input.command.matchAll(OWN_STOP)) bgOf(x.key).own.add(m[1]);
        return;
      }
      if (ev.type === 'background' && ev.kind === 'session') { sessionEvent(x.key, ev); return; }
      if (ev.type !== 'turnEnd' || !ev.turnId) return;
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
      const b = bg.get(k);
      if (b && b.work.size) r.endedWork = [...b.work.values()].map((w) => Object.assign({}, w));
    }
    return list;
  }

  return {
    endedOf,
    annotate,
    dispose() { try { if (sub && typeof sub.dispose === 'function') sub.dispose(); } catch (_) { /* gone */ } sub = null; ended.clear(); bg.clear(); },
  };
}

module.exports = { createTurnEnds };
