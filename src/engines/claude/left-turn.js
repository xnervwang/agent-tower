// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The turn a claude process of an earlier window goes on with, as a window that opens the conversation meanwhile shows
 * it (conversation.js history()). A window that reloads or closes leaves a program running a turn to finish it, its
 * input closed (conversation.js dispose()), and the engine's processes file names that program as one an earlier
 * window left (processes.js left()). The window that opens the conversation then has none of the program's output to
 * read: only the transcript, which the program goes on writing until it exits.
 *
 * leftOpen(events) is a replay of the transcript (history.js) with its last turn not ended, as a page that is given it
 * shows a turn that runs: without the turn's turnEnd, the usage event just before it, the subagents the replay stops
 * at that end because the transcript does not end them, and the background subagents it stops after its last turn.
 *
 * createLeftTurn() follows the program. Every pollMs it looks whether the program still runs (`alive`) and whether
 * the transcript's size changed (`size`), the first look counting as a change, since the replay it was given was read
 * before. On a change the transcript is replayed again (`replay(false)`) and the events that are new are given
 * (`give(events, false)`); once the program is gone it is replayed a last time (`replay(true)`) and the rest is given,
 * the end of the turn included (`give(events, true)`), `onEnd()` is called and `done` resolves. An event that adds a
 * thing of its own (a turn's start or end, a tool call or its result, a message, a prompt) is new when the replay given
 * before has none with its id, since a replay fills such an event in as later records come (a turn's effort); any
 * other is new when that replay has none the same, each counted as many times as it comes (fresh()). Only the new
 * events after the followed turn's turnStart are given: a replay works out again what comes before a turn, such as the
 * cost so far (history.js settle()), and the page keeps those where it has them. A replay that gives nothing, as one
 * that could not read the transcript, is passed over. events() is the replay as given so far, for a page that opens
 * the conversation meanwhile: it hears the rest as the others do.
 *
 * stop() has the program stopped through `stop(pid)`, as a session list's Stop the old process stops one
 * (process-stop.js); the turn then ends as stopped. A last turn whose replay has a tool call with no result ends as
 * stopped too: the program was gone before the call came back. close() leaves the program to go on unfollowed, as
 * when the conversation is let go, and resolves `done` without giving anything more.
 *
 * A program that `stays` does not end with its turn: the runner of the host that left it still holds its input
 * (processes.js inputHeld()), and no host here reaches that runner. It goes on after its turn waiting for input, and may
 * begin turns of its own (a background command that ended, a prompt it scheduled). What its own session record says
 * (`idle()`) decides then: while it says the program is idle the replay is given as it is, the end of its last turn
 * included, and `onIdle(true)` is told; once it says otherwise again the last turn is left open as above and
 * `onIdle(false)` is told. Each change of what the record says reads the transcript again. One whose input closes
 * meanwhile is followed from then on as any other, to its exit, and `onIdle(false)` is told.
 */
const { isAlive } = require('./processes');

/* How often the program and the transcript are looked at, as processes.js settle() looks at the program. */
const POLL_MS = 500;

/* A subagent the replay stops because the transcript has not ended it: a status of its own, not one of its steps. */
const stoppedSubagent = (ev) => !!ev && ev.type === 'subagent' && ev.status === 'stopped' && ev.event === undefined;

/* The index of the last turnStart of `list`, or -1. */
function lastStart(list) {
  for (let i = list.length - 1; i >= 0; i--) if (list[i] && list[i].type === 'turnStart') return i;
  return -1;
}

function leftOpen(events) {
  const list = Array.isArray(events) ? events.slice() : [];
  const start = lastStart(list);
  if (start < 0) return list;
  const turnId = list[start].turnId;
  let end = -1;
  for (let i = start + 1; i < list.length && end < 0; i++) if (list[i] && list[i].type === 'turnEnd' && list[i].turnId === turnId) end = i;
  if (end < 0) return list;
  let cut = end;
  if (cut - 1 > start && list[cut - 1] && list[cut - 1].type === 'usage') cut -= 1;
  while (cut - 1 > start && stoppedSubagent(list[cut - 1])) cut -= 1;
  return list.slice(0, cut).concat(list.slice(end + 1).filter((ev) => !stoppedSubagent(ev)));
}

const keyOf = (ev) => { try { return JSON.stringify(ev); } catch (_) { return ''; } };
/* The id of an event that adds a thing of its own to what a page shows, '' for the others: a replay fills in such an
   event as later records come (a turn's effort and model, history.js), and it is still the same one. */
const ID_OF = { turnStart: 'turnId', turnEnd: 'turnId', toolCall: 'id', toolResult: 'id', userMessage: 'messageId', permission: 'requestId',
  permissionSettled: 'requestId', question: 'requestId', questionSettled: 'requestId' };
const idOf = (ev) => {
  const k = ev && ID_OF[ev.type];
  const v = k ? ev[k] : '';
  return typeof v === 'string' && v ? `${ev.type}:${v}` : '';
};

/* The events of `after` that `before` does not have, and only those after the turnStart of turn `turnId` when `after`
   has it. An event with an id of its own (idOf()) is had when `before` has one with that id; any other when `before`
   has one the same, each counted as often as it comes. */
function fresh(before, after, turnId) {
  const ids = new Set();
  const left = new Map();
  for (const ev of before) {
    const id = idOf(ev);
    if (id) { ids.add(id); continue; }
    const k = keyOf(ev);
    left.set(k, (left.get(k) || 0) + 1);
  }
  let from = -1;
  if (turnId) for (let i = 0; i < after.length && from < 0; i++) if (after[i] && after[i].type === 'turnStart' && after[i].turnId === turnId) from = i;
  const out = [];
  after.forEach((ev, i) => {
    const id = idOf(ev);
    if (id) {
      if (ids.has(id)) return;
      ids.add(id);
      if (i > from) out.push(ev);
      return;
    }
    const k = keyOf(ev);
    const n = left.get(k) || 0;
    if (n > 0) left.set(k, n - 1);
    else if (i > from) out.push(ev);
  });
  return out;
}

/* Whether the last turn of `list` has a tool call of its own, not a subagent's, with no result. */
function cutOff(list) {
  const start = lastStart(list);
  if (start < 0) return false;
  const calls = new Set(), results = new Set();
  for (const ev of list.slice(start + 1)) {
    if (ev && ev.type === 'toolCall' && typeof ev.id === 'string') calls.add(ev.id);
    if (ev && ev.type === 'toolResult' && typeof ev.id === 'string') results.add(ev.id);
  }
  return [...calls].some((id) => !results.has(id));
}

/*
 * deps:
 *   pids          the program's processes, as processes.js left() gives them
 *   events        the replay the conversation's history() read, its turns marked as the conversation marks them
 *   replay(last)  Promise of the transcript replayed again in the same way, or null when there is none to read
 *   size()        the transcript's size now, -1 when it is not there
 *   give(events, last)   gives events to the conversation's listeners; `last` with the end of what the program ran
 *   stop(pid)     Promise of process-stop.js stopProcess()'s answer for one of the pids
 *   onEnd({ stopped })   once the program is gone and the rest given: `stopped` when stop() stopped it
 *   stays         whether the program goes on after its turn, its input held open (above): a boolean, or a function
 *                 asked again at each look, as its input may close meanwhile (an engine that lets it finish)
 *   idle()        for one that stays: whether its session record says it is idle now
 *   onIdle(idle)  for one that stays: what idle() says, at the first look and at each change
 *   log(line), alive(pid), pollMs, setTimer, clearTimer   the last four for the checks
 */
function createLeftTurn({ pids, events, replay, size, give, stop = () => Promise.resolve({ stopped: false }), onEnd = () => {}, log = () => {},
  stays = false, idle = () => false, onIdle = () => {}, alive = isAlive, pollMs = POLL_MS, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let list = leftOpen(events);
  const start = lastStart(list);
  const turnId = start >= 0 ? String(list[start].turnId || '') : '';
  let running = (Array.isArray(pids) ? pids : []).filter((p) => Number.isInteger(p) && p > 0);
  /* The transcript's size at the last replay: none yet, since `events` were read before the program was looked for,
     and the first look replays it again. */
  let seen = null;
  let closed = false, timer = null, busy = false, again = false, asked = false, stopped = false;
  /* Whether the program stays, as last asked; and for one that stays, what its record said at the last look, null
     before the first. */
  const staysOf = () => { try { return typeof stays === 'function' ? stays() === true : stays === true; } catch (_) { return false; } };
  let staysNow = staysOf();
  let idleNow = null;
  let finish = null;
  const done = new Promise((resolve) => { finish = resolve; });
  const close = () => {
    if (closed) return;
    closed = true;
    if (timer) clearTimer(timer);
    timer = null;
    finish();
  };
  const schedule = () => {
    if (closed || timer) return;
    timer = setTimer(() => { timer = null; tick(); }, pollMs);
    if (timer && typeof timer.unref === 'function') timer.unref();
  };
  const read = async (last) => {
    const next = await replay(last);
    if (closed || !Array.isArray(next) || (!next.length && list.length)) return;
    const after = last || (staysNow && idleNow === true) ? next.slice() : leftOpen(next);
    let out = fresh(list, after, turnId);
    list = after;
    if (last && (stopped || cutOff(after))) {
      const end = out.map((ev) => ev && ev.type).lastIndexOf('turnEnd');
      if (end >= 0 && out[end].reason !== 'aborted') out = out.map((ev, i) => (i === end ? { ...ev, reason: 'aborted' } : ev));
    }
    if (out.length) give(out, last);
  };
  const tick = async () => {
    if (closed) return;
    if (busy) { again = true; return; }
    busy = true;
    try {
      running = running.filter((p) => alive(p));
      if (!running.length) {
        stopped = stopped || asked;
        try { await read(true); } catch (e) { log(`the end of the turn could not be read from the transcript: ${(e && e.message) || e}`); }
        if (closed) return;
        try { onEnd({ stopped }); } catch (_) { /* the conversation's own */ }
        close();
        return;
      }
      /* What the record of a program that stays says: a change reads the transcript again, as one of its size does. */
      let changed = false;
      if (typeof stays === 'function') {
        const s = staysOf();
        if (s !== staysNow) { staysNow = s; changed = true; if (!s) idleNow = null; }
      }
      if (staysNow) {
        let said = false;
        try { said = idle() === true; } catch (_) { said = false; }
        if (said !== idleNow) { idleNow = said; changed = true; }
      }
      const now = size();
      if (now !== seen || changed) {
        seen = now;
        try { await read(false); } catch (e) { log(`the transcript could not be read again: ${(e && e.message) || e}`); }
      }
      if (changed && !closed) { try { onIdle(staysNow && idleNow === true); } catch (_) { /* the conversation's own */ } }
    } finally {
      busy = false;
    }
    if (again) { again = false; tick(); return; }
    schedule();
  };
  schedule();
  return {
    done,
    /* The replay as given so far, the turn open while the program runs. */
    events: () => list.slice(),
    /* Whether the program is still followed. */
    get following() { return !closed; },
    /* Whether the program goes on after its turn, its input held open, as last looked at; and its pids. */
    get stays() { return staysNow; },
    pids: running.slice(),
    stop() {
      if (closed || asked) return;
      asked = true;
      const pidsNow = running.slice();
      Promise.all(pidsNow.map((pid) => Promise.resolve().then(() => stop(pid)).catch((e) => ({ stopped: false, reason: String((e && e.message) || e) }))))
        .then((answers) => {
          if (!answers.some((a) => a && a.stopped)) {
            asked = false;
            const why = answers.map((a) => a && a.reason).filter(Boolean)[0] || 'it was not stopped';
            log(`claude process ${pidsNow.join(', ')}, which an earlier window started, could not be stopped: ${why}`);
          }
          if (timer) { clearTimer(timer); timer = null; }
          tick();
        });
    },
    close,
  };
}

module.exports = { createLeftTurn, leftOpen, fresh, cutOff, POLL_MS };
