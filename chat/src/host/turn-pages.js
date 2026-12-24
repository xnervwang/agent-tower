// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long conversation's events cut into pages of whole turns, so that its page draws its latest rows first and loads
 * the rest a page at a time on Show older messages, as Claude Code's panel does: it keeps about SHOWN_ROWS rows of a
 * conversation it reads whole, and each Show older messages brings in about OLDER_ROWS more.
 *
 * rowsOf() counts the rows events make in the chat's view, about as chat/src/ui/view-model.js makes them: one for each
 * message, tool call, permission request, question, subagent and error, one for each run of reply text or of
 * thinking, and one for the figures of a turn that reported its usage. cut() splits events (which may begin with an engine's earlierHistory event and the cost it left out) into
 * the latest turns that make at most `rows` rows, the last turn always, and the events before them. page() gives the
 * events a page shows in front of the ones after it, as history({ before }) gives them (src/engines/contract.js): the
 * page's turns after an earlierHistory event naming where the events still before them end, or the events whole
 * when they all fit.
 *
 * A tab kept open puts its earliest turns back the same way once its view makes more than OVER_ROWS rows over
 * SHOWN_ROWS and the rows brought back with Show older messages (chat/src/ui/chat-panel.js trimView), as Claude Code's
 * panel does with a conversation that goes on in it.
 */
const SHOWN_ROWS = 600;
const OLDER_ROWS = 200;
const OVER_ROWS = 100;

const ROW_EVENTS = new Set(['userMessage', 'toolCall', 'permission', 'question', 'subagent', 'error']);

function rowsOf(events) {
  let n = 0;
  let run = '';
  let inTurn = false;
  let figures = false;
  for (const ev of Array.isArray(events) ? events : []) {
    const t = ev && ev.type;
    if (t === 'text' || t === 'reasoning') {
      if (run !== t) { n++; run = t; }
    } else if (ROW_EVENTS.has(t)) {
      n++;
      run = '';
    } else if (t === 'turnStart') {
      if (figures) n++;
      inTurn = true;
      figures = false;
    } else if (t === 'usage' && inTurn) {
      figures = true;
    }
  }
  return figures ? n + 1 : n;
}

/* The index of each turnStart in `events`. */
function turnStarts(events) {
  const at = [];
  events.forEach((ev, i) => { if (ev && ev.type === 'turnStart') at.push(i); });
  return at;
}

/* { older, latest }: `latest` the last turns of `events` that make at most `rows` rows (the last turn however many it
   makes) and `older` what comes before them, the events before the first turn among them; null when every turn fits. */
function cut(events, rows) {
  const list = Array.isArray(events) ? events : [];
  const starts = turnStarts(list);
  if (starts.length < 2) return null;
  let from = starts.length - 1;
  let n = rowsOf(list.slice(starts[from]));
  while (from > 0) {
    const more = rowsOf(list.slice(starts[from - 1], starts[from]));
    if (n + more > rows) break;
    n += more;
    from--;
  }
  if (from === 0) return null;
  return { older: list.slice(0, starts[from]), latest: list.slice(starts[from]) };
}

/* What the turns of `events` cost, by their usage events. */
function costOf(events) {
  let sum = 0;
  for (const ev of events) if (ev && ev.type === 'usage' && typeof ev.costUsd === 'number' && isFinite(ev.costUsd)) sum += ev.costUsd;
  return Math.round(sum * 1e6) / 1e6;
}

/*
 * The events a page shows of `events`: { shown, older }, where `shown` begins with { type: 'earlierHistory', before }
 * (`before` the count of the events in `older`) and the cost `older` holds, as an engine's replay of its latest turns
 * does (chat/src/host/history.js withEarlier), followed by the latest turns that make at most `rows` rows; null when
 * every turn fits.
 */
function page(events, rows = SHOWN_ROWS) {
  const c = cut(events, rows);
  if (!c) return null;
  const cost = costOf(c.older);
  const at = c.latest[0] && typeof c.latest[0].at === 'number' ? { at: c.latest[0].at } : {};
  const shown = [{ type: 'earlierHistory', before: c.older.length }, ...(cost > 0 ? [{ type: 'usage', costUsd: cost, ...at }] : []), ...c.latest];
  return { shown, older: c.older };
}

/*
 * What an engine's history(opts) gives of `events`, its conversation's whole replay, as src/engines/contract.js has
 * it: without `opts.before`, the latest turns that make about SHOWN_ROWS rows, after an earlierHistory event whose
 * `before` is how many events come before them, or all of them when they fit; with it, the same of the events before
 * that place, OLDER_ROWS rows at a time. Nothing for a place the events do not have.
 */
function historyPage(events, opts) {
  const list = Array.isArray(events) ? events : [];
  const before = opts ? opts.before : undefined;
  if (before === undefined) {
    const p = page(list, SHOWN_ROWS);
    return p ? p.shown : list;
  }
  if (!Number.isInteger(before) || before < 0 || before > list.length) return [];
  const head = list.slice(0, before);
  const p = page(head, OLDER_ROWS);
  return p ? p.shown : head;
}

module.exports = { SHOWN_ROWS, OLDER_ROWS, OVER_ROWS, rowsOf, turnStarts, cut, page, costOf, historyPage };
