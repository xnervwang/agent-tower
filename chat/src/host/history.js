// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Turns a conversation's history into what the chat page takes: session records (contracts.js SessionRecord) go to the page's
 * view model whole (src/ui/view-model.js fromRecords); AgentEvents are replayed into it one by one, and an event
 * without a time takes the previous event's, so a reply from history is not shown with the time it was replayed. Bare
 * messages (contracts.js Message, optionally with `at`) are turned into message records.
 *
 * A long transcript's replay holds its latest turns and begins with an earlierHistory event; withEarlier() puts the
 * turns before it in front of such events, for the chat page's older messages.
 */
function historyFor(history) {
  const records = [], events = [];
  let at = 0;
  for (const x of Array.isArray(history) ? history : []) {
    if (!x || typeof x !== 'object') continue;
    /* An event has a type and may also have a kind (an other event's 'plan', a background event's 'shell'); a
       session record has a kind and never a type. */
    if (typeof x.type === 'string') {
      if (typeof x.at === 'number' && x.at > 0) at = x.at;
      /* An engine sends `at: 0` when it does not know the time. */
      events.push(at && typeof x.at !== 'number' ? { ...x, at } : x);
    }
    else if (typeof x.kind === 'string') records.push(x);
    else if (x.role === 'user' || x.role === 'assistant') {
      const { at, ...message } = x;
      records.push({ kind: 'message', at: typeof at === 'number' ? at : 0, message });
    }
  }
  return { records, events };
}

/* The events of a message: the user's, the agent's reply and a call the agent made. */
const MESSAGE_EVENTS = new Set(['userMessage', 'text', 'toolCall']);
/* Whether a conversation's history, as historyFor() gives it, holds a message: a session record of one, or an event of
   one. */
function hasMessages(saved) {
  if (!saved || typeof saved !== 'object') return false;
  if ((Array.isArray(saved.records) ? saved.records : []).some((r) => r && r.kind === 'message')) return true;
  return (Array.isArray(saved.events) ? saved.events : []).some((e) => !!e && MESSAGE_EVENTS.has(e.type));
}

/* The `before` of the earlierHistory event that `events` begin with (contract.js: the replay of a long transcript's
   latest turns), or null. */
function earlierOf(events) {
  const first = Array.isArray(events) ? events[0] : null;
  return first && first.type === 'earlierHistory' && Number.isInteger(first.before) && first.before >= 0 ? first.before : null;
}

const TOKENS = ['input', 'output', 'cacheRead', 'cacheWrite', 'contextUsed'];
/* A usage event with a cost and no tokens: the cost of the turns a replay leaves out, which the replay of the latest
   turns gives right after its earlierHistory event. */
const leftOut = (ev) => !!ev && ev.type === 'usage' && typeof ev.costUsd === 'number' && ev.costUsd > 0 && TOKENS.every((k) => !ev[k]);

/*
 * The events `had` (which begin with an earlierHistory event) with `older`, the turns before that point as
 * history({ before }) gives them, in front; null when `had` does not begin with one. The result begins with `older`'s
 * own earlierHistory event when it has one, since only the first counts. The cost of the turns `had` left out goes
 * first, less what `older`'s turns cost, so the conversation's cost is counted once and each turn's figures count the
 * cost before it.
 */
function withEarlier(older, had) {
  if (earlierOf(had) === null) return null;
  const list = (Array.isArray(older) ? older : []).filter((e) => e && typeof e.type === 'string');
  const head = earlierOf(list) !== null ? list.slice(0, 1) : [];
  const turns = head.length ? list.slice(1) : list;
  let rest = had.slice(1);
  if (leftOut(rest[0])) {
    const shown = turns.reduce((n, e) => n + (e.type === 'usage' && typeof e.costUsd === 'number' && isFinite(e.costUsd) ? e.costUsd : 0), 0);
    const left = Math.round((rest[0].costUsd - shown) * 1e6) / 1e6;
    if (left > 0) head.push({ ...rest[0], costUsd: left });
    rest = rest.slice(1);
  }
  return head.concat(turns, rest);
}

/* `saved` ({ records, events }, historyFor's) with the turns `older` put before its events, when they still begin at
   the earlierHistory event `before` that `older` was read for; otherwise `saved` as it is. */
function keepEarlier(saved, older, before) {
  if (!saved || earlierOf(saved.events) !== before) return saved;
  const events = withEarlier(older, saved.events);
  return events ? { ...saved, events } : saved;
}

module.exports = { historyFor, hasMessages, earlierOf, withEarlier, keepEarlier };
