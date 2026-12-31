// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The steps of a long conversation's earlier turns that its chat page lets go before it lets whole turns go, as Claude
 * Code's panel does once its steps go over their line (src/host/turn-pages.js stepLine): the earliest calls and
 * thoughts go first, their turns' messages and replies staying.
 *
 * prune(events, opts) works on the events a view is built from (chat/src/ui/chat-panel.js this.events). It builds the
 * view from them onto `opts.base`, one event at a time, so that it knows which events make each row: a call's row is
 * its toolCall and the events of the same call after it (its output, its progress, its result, its end, a skill it
 * loaded); a thought's row the reasoning events that made it or changed it. The rows that may go are those of calls
 * and thoughts that came before the place `opts.until(view)` names, the earliest first, until `opts.need` have gone:
 * not a call another event names (a request asking for it, a command it left running, a subagent's call under it), not
 * one that sets more than its row (a task, a to-do list the view shows, a subagent, a diff or a request), not a row of
 * a subagent's own, not the latest call that set a to-do list, and none that `opts.stays(item)` keeps. Fewer than
 * `opts.least` found, none go.
 *
 * The events of the rows that go are taken out, a STEPS_LEFT event holding them in the place of the first of each run
 * (turn-pages.js expand() puts them back), and the view is built again from what is left. That view must have every
 * other row as it was, field for field but its id and its turn's id, and a row that names another row by its id naming
 * that row's new id; its head (view-model head()) must be the same. When it is not, the row that went just before the
 * first row that differs stays and it is tried again, a few times at most; then none go.
 *
 * Returns null when none go, else { events, state, before, map }: the events left, the view built from them, the view
 * built from `events` as given, and map, where map[p] is the place (1-based, as an item's id gives it) in the new view
 * of the row at place p of the view built from `events`, 0 for one that went. The view's line about the older steps
 * (an item with `olderSteps`) is no row of the conversation's: it is left out of the comparison, and the one the view
 * had maps to the one it has.
 *
 * rowsBuilt(events, base, now) is that first build alone, for the steps a page brings back (chat-panel.js stepsBack);
 * busyFrom(view) the first row of the earliest turn with work still under way, from which nothing goes.
 */
const vm = require('../ui/view-model');
const turnPages = require('./turn-pages');

/* The events a call's row is made of after its toolCall, by the call's id. */
const CALL_EVENTS = new Set(['toolOutput', 'toolProgress', 'toolResult', 'toolEnd', 'toolSkill']);
/* What a call or a thought may not change beyond its row for it to go. */
const BEYOND_ROW = ['tasks', 'children', 'background', 'diffs', 'pending'];
/* How many of the latest rows a thought's later events are looked for in. */
const THOUGHT_REACH = 50;
/* How many times a view that differs is tried again with one row fewer going. */
const TRIES = 4;

const isNote = (it) => !!it && it.olderSteps === true;

/* The strings, short enough to be an id, that `events` name outside a call's own id. */
function namedIds(events) {
  const named = new Set();
  for (const ev of events) {
    if (!ev || typeof ev !== 'object') continue;
    const own = ev.type === 'toolCall' || CALL_EVENTS.has(ev.type);
    for (const k of Object.keys(ev)) {
      if (k === 'type' || (own && k === 'id')) continue;
      const v = ev[k];
      if (typeof v === 'string' && v && v.length <= 200) named.add(v);
    }
  }
  return named;
}

/* The view `events` build onto `base`, with the events of each row: rows[p] = { at, made, beyond } for the item at
   place p (0-based), `at` the indices of its events, `made` how many items the event that made it made, `beyond`
   whether one of its events changed what BEYOND_ROW names. */
function rowsBuilt(events, base, now) {
  const rows = [];
  const callRow = new Map();
  const view = vm.inBatch(base, (s0) => {
    let s = s0;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      const t = ev && ev.type;
      const had = s.items.length;
      const was = BEYOND_ROW.map((k) => s[k]);
      /* A thought's later event may change one of the latest thoughts rather than the last row. */
      const near = t === 'reasoning' ? s.items.slice(Math.max(0, had - THOUGHT_REACH)) : null;
      s = vm.reduce(s, ev, now);
      const beyond = BEYOND_ROW.some((k, j) => s[k] !== was[j]);
      const made = s.items.length - had;
      for (let p = had; p < s.items.length; p++) rows[p] = { at: [i], made, beyond };
      if (t === 'toolCall' && made === 1 && typeof ev.id === 'string' && ev.id) callRow.set(ev.id, had);
      if (made !== 0) continue;
      let p = -1;
      if (CALL_EVENTS.has(t) && callRow.has(ev.id)) p = callRow.get(ev.id);
      else if (near) {
        const from = had - near.length;
        for (let q = near.length - 1; q >= 0; q--) if (s.items[from + q] !== near[q]) { p = from + q; break; }
      }
      if (p >= 0 && rows[p]) { rows[p].at.push(i); if (beyond) rows[p].beyond = true; }
    }
    return s;
  });
  return { view, rows };
}

/* Whether the item `a` of the old view is `b` of the new one, but for its id and its turn's id, `map` giving the new
   place of the old one each id names. */
function sameItem(a, b, map) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (k === 'id' || k === 'turn') continue;
    const x = a[k];
    const y = b[k];
    if (x === y) continue;
    if (typeof x === 'string' && typeof y === 'string' && /^i\d+$/.test(x)) {
      if (`i${map[Number(x.slice(1))] || 0}` === y) continue;
      return false;
    }
    if (x && y && typeof x === 'object' && typeof y === 'object' && JSON.stringify(x) === JSON.stringify(y)) continue;
    return false;
  }
  return true;
}

/* The place in `items` of the latest to-do list a call set. */
function lastTodos(items) {
  for (let p = items.length - 1; p >= 0; p--) if (items[p] && items[p].kind === 'tool' && Array.isArray(items[p].todos)) return p;
  return -1;
}

/* The rows of `view` that may go, the earliest first, each { p, at }. */
function candidates(events, view, rows, opts) {
  const named = namedIds(events);
  const until = Math.max(0, Math.min(view.items.length, opts.until ? opts.until(view) : view.items.length));
  const todos = lastTodos(view.items);
  const hosts = new Set(Object.values(view.children || {}).map((c) => (c && typeof c.host === 'string' ? c.host : '')));
  const stays = typeof opts.stays === 'function' ? opts.stays : () => false;
  const out = [];
  for (let p = 0; p < until; p++) {
    const it = view.items[p];
    const r = rows[p];
    if (!it || !r || r.made !== 1 || r.beyond || (it.kind !== 'tool' && it.kind !== 'reasoning')) continue;
    if (it.subagent || it.hidden === true || hosts.has(it.id) || p === todos || stays(it)) continue;
    const first = events[r.at[0]];
    if (it.kind === 'tool') {
      if (!first || first.type !== 'toolCall' || typeof first.id !== 'string' || !first.id || named.has(first.id) || it.state === 'running') continue;
    } else if (!first || first.type !== 'reasoning') continue;
    out.push({ p, at: r.at });
  }
  return out;
}

/* `events` with those at the indices `drop` takes out, each run of them held by a STEPS_LEFT event in the place of its
   first, together with a STEPS_LEFT event already beside it. */
function leftOut(events, drop) {
  const out = [];
  let held = null;
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const was = ev && ev.type === turnPages.STEPS_LEFT;
    if (!drop.has(i) && !was) { out.push(ev); held = null; continue; }
    const these = was ? (Array.isArray(ev.events) ? ev.events : []) : [ev];
    if (held) { held.events.push(...these); continue; }
    held = { type: turnPages.STEPS_LEFT, events: these.slice() };
    out.push(held);
  }
  return out;
}

function prune(events, opts = {}) {
  const list = Array.isArray(events) ? events : [];
  const need = Number.isInteger(opts.need) ? opts.need : 0;
  if (need <= 0 || !opts.base) return null;
  const now = opts.now;
  const least = Number.isInteger(opts.least) && opts.least > 0 ? opts.least : 1;
  const { view, rows } = rowsBuilt(list, opts.base, now);
  let found = candidates(list, view, rows, opts);
  if (found.length < Math.min(need, least)) return null;
  const head = JSON.stringify(vm.head(view));
  for (let tries = 0; tries < TRIES && found.length; tries++) {
    const going = found.slice(0, need);
    if (going.length < Math.min(need, least)) return null;
    const drop = new Set();
    for (const g of going) for (const i of g.at) drop.add(i);
    const left = leftOut(list, drop);
    const state = vm.reduceAll(left, opts.base, now);
    /* The rows that stay, in order, against the new view's rows but its line about older steps. */
    const gone = new Set(going.map((g) => g.p));
    const map = new Int32Array(view.items.length + 1);
    const kept = [];
    view.items.forEach((it, p) => { if (!gone.has(p) && !isNote(it)) kept.push(p); });
    const fresh = [];
    let note = 0;
    state.items.forEach((it, q) => { if (isNote(it)) note = q + 1; else fresh.push(q); });
    let bad = kept.length === fresh.length ? -1 : Math.min(kept.length, fresh.length);
    if (bad < 0) {
      kept.forEach((p, k) => { map[p + 1] = fresh[k] + 1; });
      view.items.forEach((it, p) => { if (isNote(it)) map[p + 1] = note; });
      for (let k = 0; k < kept.length; k++) {
        if (!sameItem(view.items[kept[k]], state.items[fresh[k]], map)) { bad = k; break; }
      }
    }
    if (bad < 0) {
      if (JSON.stringify(vm.head(state)) !== head) return null;
      return { events: left, state, before: view, map };
    }
    /* The row that went just before the first that differs stays. */
    const at = bad < kept.length ? kept[bad] : view.items.length;
    const blame = going.map((g) => g.p).filter((p) => p < at).pop();
    if (blame === undefined) return null;
    found = found.filter((g) => g.p !== blame);
  }
  return null;
}

/* The place (0-based) in `view` of the first row of the earliest turn that has a request waiting, a call running or a
   subagent working; the count of its items when none has. */
function busyFrom(view) {
  const items = view.items;
  let at = items.length;
  items.forEach((it, i) => {
    if (i >= at) return;
    if (it.state === 'running' || ((it.kind === 'permission' || it.kind === 'question' || it.kind === 'dialog') && !it.decision)) at = i;
  });
  for (const c of Object.values(view.children || {})) {
    const i = c && c.status === 'running' && typeof c.host === 'string' ? Number(c.host.slice(1)) - 1 : -1;
    if (i >= 0 && i < at) at = i;
  }
  if (at >= items.length) return items.length;
  const turn = items[at].turn;
  while (at > 0 && turn != null && items[at - 1] && items[at - 1].turn === turn) at--;
  return at;
}

module.exports = { prune, rowsBuilt, busyFrom, namedIds, CALL_EVENTS };
