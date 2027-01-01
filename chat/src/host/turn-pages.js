// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long conversation's events cut into pages of whole turns, so that its page draws its latest rows first and loads
 * the rest a page at a time on Show older messages, as Claude Code's panel does: of a conversation it reads whole it
 * keeps about SHOWN_ROWS rows of your messages and its replies, and each Show older messages brings in about
 * OLDER_ROWS more rows.
 *
 * rowsOf() counts the rows events make in the chat page of an agent (`engine`, the page's agent as
 * chat/src/ui/view-model.js names it: 'claude', 'codex', 'opencode' or 'antigravity', OpenCode's when not given): the
 * items the view model builds from them, each a row the page draws, counted from the events alone
 * (view-model.js rowKinds). kindsOf() counts them in Claude Code's panel's two kinds: the prompts and replies (your
 * messages, the runs of reply text, the notices, a turn's figures, the agent's own rows, the asides and the
 * compactions) and the steps between them (the calls, the runs of thinking, the requests and the subagents' rows);
 * the line where steps were left out is a row of neither. Every function here that counts rows takes the page's agent
 * last.
 *
 * As that panel does, the two kinds have lines of their own: SHOWN_ROWS for the prompts and replies, and for the
 * steps stepLine() of the prompts and replies kept, at least STEP_ROWS. A kind that goes over its line is brought
 * OVER_ROWS under it: the prompts and replies by the earliest whole turns going (latestCut), the steps by the earliest
 * steps going from the turns that stay (chat/src/host/step-prune.js), their place in the events kept by a STEPS_LEFT
 * event that holds them. expand() puts all of them back, as the turns that hold them go behind Show older messages;
 * stepsBack() the earliest, about OLDER_ROWS rows at a time, as the page's line about them asks.
 *
 * cut() splits events (which may begin with an engine's earlierHistory event and the cost it left out) into the latest
 * turns that make at most `rows` rows, the last turn always, and the events before them, as a page of older turns is
 * cut. page() and latestPage() give the events a page shows in front of the ones after it, as history({ before })
 * gives them (src/engines/contract.js): the page's turns after an earlierHistory event naming where the events still
 * before them end, or the events whole when they all fit.
 *
 * A tab kept open puts its earliest turns and steps back the same way once a kind goes over its line, its lines raised
 * by the rows brought back with Show older messages (chat/src/ui/chat-panel.js trimView), as Claude Code's panel does
 * with a conversation that goes on in it.
 */
const SHOWN_ROWS = 600;
const STEP_ROWS = 300;
const OLDER_ROWS = 200;
const OVER_ROWS = 100;
/* The type of the event that stands for steps left out of a view, its `events` the events they were made of. */
const STEPS_LEFT = 'stepsLeftOut';
const vm = require('../ui/view-model');

/* { prompts, steps }: the rows `events` make of each kind on a page of `engine`. */
function kindsOf(events, engine) {
  const k = vm.rowKinds(events, engine);
  return { prompts: k.prompts, steps: k.steps };
}

/* All the rows `events` make on a page of `engine`. */
function rowsOf(events, engine) {
  return vm.rowKinds(events, engine).rows;
}

/* The rows of each turn of `events` on a page of `engine`, one { prompts, steps, rows } for each turnStart in order
   (turnStarts): those of the events from it to the next one, with the figures that the next one ends it with. */
function turnKinds(events, engine) {
  return vm.rowKinds(events, engine, true).turns;
}

/* The line of the steps beside `prompts` rows of prompts and replies, as Claude Code's panel draws it. */
function stepLine(prompts) {
  return Math.max(STEP_ROWS, SHOWN_ROWS - prompts);
}

/* `events` with the steps a STEPS_LEFT event holds in its place. */
function expand(events) {
  const list = Array.isArray(events) ? events : [];
  if (!list.some((ev) => ev && ev.type === STEPS_LEFT)) return list;
  const out = [];
  const put = (ev) => {
    if (ev && ev.type === STEPS_LEFT) { for (const e of Array.isArray(ev.events) ? ev.events : []) put(e); } else out.push(ev);
  };
  for (const ev of list) put(ev);
  return out;
}

/* `events` with the steps of their earliest STEPS_LEFT events back in place, as many of those as it takes to bring
   back `rows` rows (all, when they make fewer): { events, back, rows }, `back` the indices in `events` of the events
   put back and `rows` how many rows they make; null when `events` leave none out. */
function stepsBack(events, rows = OLDER_ROWS, engine) {
  const list = Array.isArray(events) ? events : [];
  if (!list.some((ev) => ev && ev.type === STEPS_LEFT)) return null;
  const out = [];
  const back = new Set();
  let n = 0;
  for (const ev of list) {
    if (ev && ev.type === STEPS_LEFT && n < rows) {
      const these = expand(Array.isArray(ev.events) ? ev.events : []);
      for (const e of these) { back.add(out.length); out.push(e); }
      n += rowsOf(these, engine);
    } else out.push(ev);
  }
  return { events: out, back, rows: n };
}

/* The index of each turnStart in `events`. */
function turnStarts(events) {
  const at = [];
  events.forEach((ev, i) => { if (ev && ev.type === 'turnStart') at.push(i); });
  return at;
}

/* { older, latest }: `latest` the last turns of `events` that make at most `rows` rows (the last turn however many it
   makes) and `older` what comes before them, the events before the first turn among them; null when every turn fits. */
function cut(events, rows, engine) {
  const list = Array.isArray(events) ? events : [];
  const starts = turnStarts(list);
  if (starts.length < 2) return null;
  const per = turnKinds(list, engine);
  let from = starts.length - 1;
  let n = per[from].rows;
  while (from > 0) {
    const more = per[from - 1].rows;
    if (n + more > rows) break;
    n += more;
    from--;
  }
  if (from === 0) return null;
  return { older: list.slice(0, starts[from]), latest: list.slice(starts[from]) };
}

/* The same cut of a conversation drawn from its latest turns, by its prompts and replies alone: null while they make
   at most `line` rows, else the latest turns whose prompts and replies make at most OVER_ROWS fewer (the last turn
   however many). */
function latestCut(events, line = SHOWN_ROWS, engine) {
  const list = Array.isArray(events) ? events : [];
  const all = vm.rowKinds(list, engine, true);
  if (all.prompts <= line) return null;
  const starts = turnStarts(list);
  if (starts.length < 2) return null;
  const per = all.turns;
  let from = starts.length - 1;
  let n = per[from].prompts;
  while (from > 0) {
    const more = per[from - 1].prompts;
    if (n + more > line - OVER_ROWS) break;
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

/* { shown, older } of a cut `c`: `shown` begins with { type: 'earlierHistory', before } (`before` the count of the
   events in `older`) and the cost `older` holds, as an engine's replay of its latest turns does
   (chat/src/host/history.js withEarlier), followed by the latest turns. */
function shownOf(c) {
  const cost = costOf(c.older);
  const at = c.latest[0] && typeof c.latest[0].at === 'number' ? { at: c.latest[0].at } : {};
  const shown = [{ type: 'earlierHistory', before: c.older.length }, ...(cost > 0 ? [{ type: 'usage', costUsd: cost, ...at }] : []), ...c.latest];
  return { shown, older: c.older };
}

/* The events a page of older turns shows of `events`: the latest turns that make at most `rows` rows (cut); null when
   every turn fits. */
function page(events, rows = OLDER_ROWS, engine) {
  const c = cut(events, rows, engine);
  return c ? shownOf(c) : null;
}

/* The events a conversation drawn from its latest turns shows of `events` (latestCut); null when every turn fits. */
function latestPage(events, line = SHOWN_ROWS, engine) {
  const c = latestCut(events, line, engine);
  return c ? shownOf(c) : null;
}

/*
 * What an engine's history(opts) gives of `events`, its conversation's whole replay, as src/engines/contract.js has
 * it: without `opts.before`, its latest turns (latestPage), after an earlierHistory event whose `before` is how many
 * events come before them, or all of them when they fit; with it, the latest turns of the events before that place
 * that make at most OLDER_ROWS rows, the rows counted on a page of `engine`. Nothing for a place the events do not have.
 */
function historyPage(events, opts, engine) {
  const list = Array.isArray(events) ? events : [];
  const before = opts ? opts.before : undefined;
  if (before === undefined) {
    const p = latestPage(list, SHOWN_ROWS, engine);
    return p ? p.shown : list;
  }
  if (!Number.isInteger(before) || before < 0 || before > list.length) return [];
  const head = list.slice(0, before);
  const p = page(head, OLDER_ROWS, engine);
  return p ? p.shown : head;
}

module.exports = {
  SHOWN_ROWS, STEP_ROWS, OLDER_ROWS, OVER_ROWS, STEPS_LEFT,
  rowsOf, kindsOf, turnKinds, stepLine, expand, stepsBack, turnStarts, cut, latestCut, page, latestPage, costOf, historyPage,
};
