// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Splits work into shards of about equal expected time: the parts of test/check.js, the steps of the chat window test
 * (test/vscode/chat/lib/shards.js). An item is { id, seconds, order, needs }: its expected time, its place in the run
 * order, and the ids of the items it needs, which run in its shard before it. Items go in from the one that costs most
 * with what it needs to the one that costs least, each into the shard where it ends soonest, the first such shard on a
 * tie; an item already in a shard, put there with an item that needs it, is not put in again. So an item needed by
 * items of two shards runs, and counts, in both. Each shard keeps the run order, and the shards are ordered by their
 * first items, the empty ones last; the same items always give the same shards.
 */

/* The ids `id` needs, followed through, in `byId`. */
function needed(id, byId, seen = new Set()) {
  for (const d of (byId.get(id) || {}).needs || []) {
    if (seen.has(d) || !byId.has(d)) continue;
    seen.add(d);
    needed(d, byId, seen);
  }
  return seen;
}

/** `items` in `count` shards: [{ ids, seconds }], ids in run order. */
function pack(items, count) {
  const byId = new Map(items.map((x) => [x.id, x]));
  const withNeeds = new Map(items.map((x) => [x.id, [x.id, ...needed(x.id, byId)]]));
  const cost = (ids, have) => ids.reduce((s, id) => s + (have && have.has(id) ? 0 : byId.get(id).seconds), 0);
  const shards = Array.from({ length: Math.max(1, count) }, () => ({ ids: new Set(), seconds: 0 }));
  const placed = new Set();
  const order = [...items].sort((a, b) => cost(withNeeds.get(b.id)) - cost(withNeeds.get(a.id)) || a.order - b.order);
  for (const x of order) {
    if (placed.has(x.id)) continue;
    const ids = withNeeds.get(x.id);
    let best = 0, end = Infinity;
    shards.forEach((s, i) => { const e = s.seconds + cost(ids, s.ids); if (e < end) { best = i; end = e; } });
    for (const id of ids) { shards[best].ids.add(id); placed.add(id); }
    shards[best].seconds = end;
  }
  const orderOf = (id) => byId.get(id).order;
  const out = shards.map((s) => ({ ids: [...s.ids].sort((a, b) => orderOf(a) - orderOf(b)), seconds: s.seconds }));
  const first = (s) => s.ids.map(orderOf);
  return out.map((s, i) => ({ s, i })).sort((a, b) => {
    const x = first(a.s), y = first(b.s);
    if (!x.length || !y.length) return (x.length ? 0 : 1) - (y.length ? 0 : 1) || a.i - b.i;
    for (let k = 0; k < Math.min(x.length, y.length); k++) if (x[k] !== y[k]) return x[k] - y[k];
    return x.length - y.length || a.i - b.i;
  }).map((e) => e.s);
}

const longest = (shards) => shards.reduce((m, s) => Math.max(m, s.seconds), 0);

/** The least count, up to `most`, whose longest shard is expected within `limit` seconds: { count, shards }. When no
    count fits, the least whose longest shard is no longer than with `most` shards, which is as short as it gets. */
function fewest(items, limit, most = items.length) {
  const top = Math.max(1, most);
  let floor = null;
  for (let n = 1; n <= top; n++) {
    const shards = pack(items, n);
    if (longest(shards) <= limit) return { count: n, shards };
  }
  floor = longest(pack(items, top));
  for (let n = 1; n <= top; n++) {
    const shards = pack(items, n);
    if (longest(shards) <= floor) return { count: n, shards };
  }
  return { count: top, shards: pack(items, top) };
}

/** The median of `values`, 0 for none. */
function median(values) {
  const v = [...values].sort((a, b) => a - b);
  if (!v.length) return 0;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** A time in seconds as a run's lines say it: `about 42 s`, or `about 12.5 min` from a minute on. */
function about(seconds) {
  return seconds < 60 ? `about ${Math.round(seconds)} s` : `about ${(Math.round(seconds / 6) / 10).toFixed(1)} min`;
}

module.exports = { pack, fewest, median, longest, about };
