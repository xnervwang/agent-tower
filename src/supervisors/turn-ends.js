// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When each conversation's latest turn ended, from the events of the conversations a place runs, for the session
 * table's `endedAt` (src/supervisors/notices.js): a turn that starts and ends between two passes of the notices is never
 * seen working, and its end is what shows it ran. The conversation host gives its conversations' events (moduleApi
 * onEvent); a turn counts when its turnEnd names the turn, not for the turnEnd a refused message resolves with. The time
 * is when the end was heard here, on the same clock as the passes.
 *
 * The same events give the background work a conversation started that ended without finishing, for the session
 * table's `endedWork` (the notices' `ended`):
 *
 *   a `claude --bg` session   seen running, whose end says it failed, was stopped or lost its process, unless it was
 *                             stopped, or lost its process, because the conversation stopped or removed it itself from
 *                             its Bash or PowerShell tool, as the command or the CLI's line in its output says
 *                             (src/engines/claude/own-stops.js): `claude stop <id>`, `"$CC" rm <id>`, a loop over the
 *                             ids, `for j in <id> …; do "$CC" rm $j; done`, or an id from a variable or a file
 *   a `claude -p` worker      seen running, whose end says its transcript does not end on a reply without a tool call
 *                             (the engine's `finished: false`, src/engines/claude/left-running.js)
 *
 * One already ended when first heard of, as the program replays its transcript, is not counted. The stop the output
 * says may be heard after the end, so it is looked at again as of() gives the entries. With `dir`, the Claude engine's
 * folder for the machine, what was heard of the stops is kept there as well (own-stops.js), so that another place, or
 * this one after a reload or a new conversation host, knows a stop it did not hear; the conversation is named there by
 * its session id, the part of `key` after its last colon.
 *
 * They also give whether a conversation's latest turn ended with an error, for the session table's `failed` (the
 * notices' `failed`): { at, error }, `at` when that turnEnd was heard here and `error` the first line of its error's
 * message. A turnEnd that names its turn sets it when its reason is 'error' and clears it otherwise; a turnStart that
 * names its turn clears it, as that turn is no longer the latest to have ended. The turnEnd a refused message resolves
 * with names no turn and changes nothing.
 *
 * createEndedWork({ dir }) -> { event(key, ev), of(key), clear() } is that part alone, for a place that keeps the
 * session table elsewhere (the conversation host's state file, src/agent-host/host.js; a window's chat pages,
 * src/views.js): event() takes one event of conversation `key`, of() gives its entries, [{ key, running: false, why }].
 *
 * createFailedTurns({ now }) -> { event(key, ev, at), of(key), clear() } is the failed turn alone, for the same places:
 * event() takes the time the event was heard as `at`, now() when left out; of() gives { at, error } or null.
 *
 * createTurnEnds({ onEvent, now, dir }) -> { endedOf(hostKey), annotate(rows, hostKeyOf), dispose() }: `onEvent(fn)` calls
 * fn({ key, ev }) for each event and returns { dispose }; annotate() sets endedAt on each row of the session table whose
 * conversation's end was heard, endedWork on each whose work ended so, and failed on each whose latest turn ended with
 * an error, `hostKeyOf(row)` giving its key among the events.
 *
 * No editor API here.
 */
const { shellCommand } = require('../../chat/src/host/shell-calls');
const { createOwnStops, createTracker, mayStop } = require('../engines/claude/own-stops');

const MAX_KEPT = 1000;
const MAX_ENDED = 20;
const MAX_FAILED_WORDS = 300;
const UNFINISHED = new Set(['failed', 'stopped', 'died']);
/* The ends of a session the conversation stopped or removed itself that are not counted: all but a failure. */
const OWN_ENDS = new Set(['stopped', 'died']);
const WORKER = /^worker:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/* The words for session `id` (title `title`) that ended with `outcome`, after the conversation's name in the notice. */
const endedWords = (id, title, outcome) => `background session ${title ? `"${String(title).slice(0, 80)}" ` : ''}(${id}) ended without finishing: ${
  outcome === 'died' ? 'its process is gone' : `its state is ${outcome}`}`;
/* The words for a worker, session id `sid`, that ended in the middle of a turn. */
const workerWords = (sid) => `\`claude -p\` worker (${sid.slice(0, 8)}) ended in the middle of a turn`;

function createEndedWork({ dir = '' } = {}) {
  const store = createOwnStops({ dir });
  /* Per conversation: { running: Set of ids seen running, own: the sessions it stopped itself (own-stops.js),
     work: Map(id -> entry, with the session's `job` and `outcome`) }. */
  const bg = new Map();
  const bgOf = (k) => {
    let b = bg.get(k);
    if (!b) {
      b = { running: new Set(), own: createTracker({ store, conversation: () => k }), work: new Map() };
      bg.set(k, b);
      if (bg.size > MAX_KEPT) bg.delete(bg.keys().next().value);
    }
    return b;
  };
  /* Whether the entry is of a session the conversation stopped or removed itself, as heard by now. */
  const ownEnd = (b, w) => !!w.job && OWN_ENDS.has(w.outcome) && b.own.has(w.job);
  const keep = (b, id, entry) => {
    if (b.work.has(id)) return;
    b.work.set(id, entry);
    while (b.work.size > MAX_ENDED) b.work.delete(b.work.keys().next().value);
  };
  const sessionEvent = (b, ev) => {
    const id = String(ev.id || '');
    if (!/^[0-9a-f]{8}$/.test(id)) return;
    if (ev.status === 'running') { b.running.add(id); return; }
    if (ev.status !== 'done' || !b.running.has(id)) return;
    b.running.delete(id);
    const outcome = String(ev.outcome || '');
    if (!UNFINISHED.has(outcome)) return;
    const entry = { key: `job:${id}`, running: false, why: endedWords(id, ev.title, outcome), job: id, outcome };
    if (!ownEnd(b, entry)) keep(b, id, entry);
  };
  const workerEvent = (b, ev) => {
    const m = WORKER.exec(String(ev.id || ''));
    if (!m) return;
    const id = ev.id;
    if (ev.status === 'running') { b.running.add(id); return; }
    if (ev.status !== 'done' || !b.running.has(id)) return;
    b.running.delete(id);
    if (ev.finished !== false) return;
    const sid = m[1].toLowerCase();
    keep(b, id, { key: `worker:${sid}`, running: false, why: workerWords(sid) });
  };
  return {
    event(k, ev) {
      if (!ev || typeof k !== 'string' || !k) return;
      const command = ev.type === 'toolCall' ? shellCommand('claude', ev.name, ev.input) : null;
      if (command !== null) {
        if (mayStop(command)) bgOf(k).own.call(ev.id, command, { background: !!(ev.input && ev.input.run_in_background === true) });
        return;
      }
      if (ev.type === 'toolResult') { const b = bg.get(k); if (b) b.own.result(ev.id, ev.content); return; }
      if (ev.type !== 'background') return;
      if (ev.kind === 'session') sessionEvent(bgOf(k), ev);
      else if (ev.kind === 'worker') workerEvent(bgOf(k), ev);
    },
    of(k) {
      const b = bg.get(String(k || ''));
      if (!b || !b.work.size) return [];
      for (const [id, w] of [...b.work]) if (ownEnd(b, w)) b.work.delete(id);
      return [...b.work.values()].map((w) => ({ key: w.key, running: false, why: w.why }));
    },
    clear() { bg.clear(); },
  };
}

/* The words a failed turn's notice quotes of its error: the first line of its message that is not blank, else its kind. */
const failedWords = (error) => {
  const e = error && typeof error === 'object' ? error : {};
  const line = String(e.message == null ? '' : e.message).split(/\r?\n/).map((l) => l.trim()).find(Boolean) || String(e.kind || '').trim();
  return (line || 'an error').replace(/\s+/g, ' ').slice(0, MAX_FAILED_WORDS);
};

function createFailedTurns({ now = Date.now } = {}) {
  const failed = new Map();
  return {
    event(k, ev, at) {
      if (!ev || typeof k !== 'string' || !k || !ev.turnId || (ev.type !== 'turnStart' && ev.type !== 'turnEnd')) return;
      failed.delete(k);
      if (ev.type !== 'turnEnd' || ev.reason !== 'error') return;
      failed.set(k, { at: Number(at) > 0 ? Number(at) : now(), error: failedWords(ev.error) });
      if (failed.size > MAX_KEPT) failed.delete(failed.keys().next().value);
    },
    of(k) { const f = failed.get(String(k || '')); return f ? { ...f } : null; },
    clear() { failed.clear(); },
  };
}

/* The newest of `records` ({ at, error } each, as createFailedTurns gives them), for a session table that hears of a
   conversation's failed turn from more than one place; null when none is one. */
function newerFailed(...records) {
  let out = null;
  for (const f of records) {
    if (!f || typeof f !== 'object' || !(Number(f.at) > 0) || typeof f.error !== 'string' || !f.error) continue;
    if (!out || Number(f.at) > out.at) out = { at: Number(f.at), error: f.error.slice(0, MAX_FAILED_WORDS) };
  }
  return out;
}

function createTurnEnds({ onEvent, now = Date.now, dir = '' } = {}) {
  const ended = new Map();
  const work = createEndedWork({ dir });
  const failed = createFailedTurns({ now });
  let sub = null;
  try {
    sub = typeof onEvent === 'function' ? onEvent((x) => {
      const ev = x && x.ev;
      if (!ev || typeof x.key !== 'string') return;
      work.event(x.key, ev);
      if ((ev.type !== 'turnEnd' && ev.type !== 'turnStart') || !ev.turnId) return;
      const at = now();
      failed.event(x.key, ev, at);
      if (ev.type !== 'turnEnd') return;
      ended.delete(x.key);
      ended.set(x.key, at);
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
      const w = work.of(k);
      if (w.length) r.endedWork = w;
      const f = failed.of(k);
      if (f) r.failed = f;
    }
    return list;
  }

  return {
    endedOf,
    annotate,
    dispose() { try { if (sub && typeof sub.dispose === 'function') sub.dispose(); } catch (_) { /* gone */ } sub = null; ended.clear(); work.clear(); failed.clear(); },
  };
}

/*
 * The entries of `lists` (arrays of endedWork, as above), each key once, the first given kept, at most MAX_ENDED; for
 * a session table that hears of a conversation's ended work from more than one place.
 */
function mergeEnded(...lists) {
  const out = new Map();
  for (const l of lists) {
    for (const w of Array.isArray(l) ? l : []) {
      if (!w || typeof w.key !== 'string' || !w.key || w.running !== false || typeof w.why !== 'string' || !w.why || out.has(w.key)) continue;
      out.set(w.key, { key: w.key.slice(0, 200), running: false, why: w.why.slice(0, 300) });
    }
  }
  return [...out.values()].slice(-MAX_ENDED);
}

module.exports = { createTurnEnds, createEndedWork, createFailedTurns, mergeEnded, newerFailed, failedWords, MAX_ENDED, MAX_FAILED_WORDS };
