// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation's whole history, read without loading it. Codex 0.177 marks thread/read with includeTurns deprecated
 * ("Full-history hydration is deprecated for paginated threads") and says to read the thread's metadata alone and page
 * its turns with thread/turns/list. So the thread comes from thread/read without its turns, and the turns, oldest first
 * and with every item, from thread/turns/list; an app-server that has no thread/turns/list, or that fails to page one
 * conversation's turns, is read the old way.
 *
 * A conversation opened in a page is read from its end, as Codex's panel reads it: readLatest() gives its newest
 * LATEST_TURNS turns (thread/turns/list newest first), and when there are turns before them, `earlier` { before, cursor }:
 * `cursor` is the one thread/turns/list gave for the turns before them, and `before` the place in the rollout it names
 * (Codex 0.177's cursor is JSON with a rolloutOrdinal, counted from the rollout's start, so it stays where it is as the
 * conversation goes on). readBefore() reads the LATEST_TURNS turns before such a cursor in the same way, with the next
 * `earlier`; cursorAt() makes the cursor of a `before` once the one given is no longer at hand (another engine read it),
 * from a cursor of the same thread with that place in it. A conversation of at most LATEST_TURNS turns, or whose cursor
 * names no place, is read whole as before. A review's own turn, which Codex keeps before the turn that asked for it, goes
 * with that turn: a page whose oldest turn asked for one takes it in too.
 *
 * The MCP servers' names that a replay's calls carry are read when a conversation opens (src/engines/codex/items.js); a
 * reading still under way on the app-server is waited for, a few seconds at most, so that the replay names them as the
 * live calls do.
 */
const { waitMcpNames } = require('./items');

/* Turns of a conversation read at a time from its end, as Codex's panel reads five at a time. */
const LATEST_TURNS = 5;
/* A review's own turns taken in at most at a page's start. */
const INNER_MAX = 20;

/* Turns read in one page, and pages read at most: a conversation longer than that is replayed from its start. */
const TURNS_PAGE = 100;
const TURN_PAGES = 200;
const UNKNOWN_METHOD = /unknown (?:method|variant)|method not found/i;
const unknownMethod = (e) => !!e && (e.code === -32601 || UNKNOWN_METHOD.test(String(e.message || '')));
/* The app-servers that answered that they have no thread/turns/list. */
const oldServers = new WeakSet();

/* The answer of thread/read with includeTurns for `id` on app-server `s`, as { thread } with its turns. */
async function readWhole(s, id, opts = {}) {
  const r = await readTurns(s, id, opts);
  await waitMcpNames(s);
  return r;
}

async function readTurns(s, id, { pages = TURN_PAGES } = {}) {
  if (!oldServers.has(s)) {
    try {
      const turns = [];
      let cursor = null;
      for (let i = 0; i < pages; i++) {
        const r = await s.request('thread/turns/list', { threadId: id, itemsView: 'full', sortDirection: 'asc', limit: TURNS_PAGE, ...(cursor ? { cursor } : {}) });
        turns.push(...((r && Array.isArray(r.data)) ? r.data : []));
        cursor = r && r.nextCursor;
        if (!cursor) break;
      }
      const head = await s.request('thread/read', { threadId: id, includeTurns: false });
      return { ...(head || {}), thread: { ...((head && head.thread) || { id }), turns } };
    } catch (e) {
      if (unknownMethod(e)) oldServers.add(s);
    }
  }
  return s.request('thread/read', { threadId: id, includeTurns: true });
}

/* The place in the rollout that thread/turns/list's cursor `cursor` names, or null when it names none. */
function cursorOrdinal(cursor) {
  if (typeof cursor !== 'string' || !cursor) return null;
  let o;
  try { o = JSON.parse(cursor); } catch (_) { return null; }
  return o && typeof o === 'object' && Number.isInteger(o.rolloutOrdinal) && o.rolloutOrdinal >= 0 ? o.rolloutOrdinal : null;
}

/* A turn that runs inside another, which Codex names as its rootTurnId. */
const insideOf = (t) => (t && t.rootTurnId && t.id && String(t.rootTurnId) !== String(t.id) ? String(t.rootTurnId) : '');

/* The LATEST_TURNS turns of `id` before `cursor` (the newest without one), oldest first, with the turns before them that
   run inside one of them, and the cursor of the turns before all those: { turns, next }, `next` null when none is left. */
async function readPage(s, id, cursor) {
  const at = (c) => (c ? { cursor: c } : {});
  const r = await s.request('thread/turns/list', { threadId: id, itemsView: 'full', sortDirection: 'desc', limit: LATEST_TURNS, ...at(cursor) });
  const turns = (r && Array.isArray(r.data) ? r.data : []).slice().reverse();
  const ids = new Set(turns.map((t) => String((t && t.id) || '')));
  let next = (r && r.nextCursor) || null;
  for (let i = 0; next && i < INNER_MAX; i++) {
    const p = await s.request('thread/turns/list', { threadId: id, itemsView: 'notLoaded', sortDirection: 'desc', limit: 1, cursor: next });
    const peek = p && Array.isArray(p.data) ? p.data[0] : null;
    if (!peek || !ids.has(insideOf(peek))) break;
    const f = await s.request('thread/turns/list', { threadId: id, itemsView: 'full', sortDirection: 'desc', limit: 1, cursor: next });
    const t = f && Array.isArray(f.data) ? f.data[0] : null;
    if (!t || String(t.id) !== String(peek.id)) break;
    turns.unshift(t);
    ids.add(String(t.id));
    next = (f && f.nextCursor) || null;
  }
  return { turns, next };
}

/* The page's thread: `head` (thread/read's answer without turns, read when not given) with `turns`, and `earlier` for the
   turns before them, or null. */
async function pageOf(s, id, page, head) {
  const h = head || await s.request('thread/read', { threadId: id, includeTurns: false });
  await waitMcpNames(s);
  const before = cursorOrdinal(page.next);
  return { ...(h || {}), thread: { ...((h && h.thread) || { id }), turns: page.turns }, earlier: page.next && before !== null ? { before, cursor: page.next } : null };
}

/* The newest turns of `id` as readWhole()'s answer, with `earlier` when there are turns before them; the whole history,
   `earlier` null, when there are none or their place cannot be told. */
async function readLatest(s, id) {
  if (!oldServers.has(s)) {
    try {
      const page = await readPage(s, id, null);
      if (page.next && cursorOrdinal(page.next) !== null) return await pageOf(s, id, page, null);
    } catch (e) {
      if (unknownMethod(e)) oldServers.add(s);
    }
  }
  const whole = await readWhole(s, id);
  return { ...(whole || {}), earlier: null };
}

/* The LATEST_TURNS turns of `id` before `cursor`, as readLatest() gives the newest; `head` is the thread's metadata
   (thread/read without turns) when the caller has it. */
async function readBefore(s, id, cursor, head = null) {
  return pageOf(s, id, await readPage(s, id, cursor), head);
}

/* The cursor of thread/turns/list for the turns of `id` before rollout place `before`: one the app-server gives for the
   thread, with that place in it; null when it gives none (one turn at most) or one that names no place. */
async function cursorAt(s, id, before) {
  if (!Number.isInteger(before) || before < 0) return null;
  const r = await s.request('thread/turns/list', { threadId: id, itemsView: 'notLoaded', sortDirection: 'desc', limit: 1 });
  const c = r && r.nextCursor;
  if (cursorOrdinal(c) === null) return null;
  return JSON.stringify({ ...JSON.parse(c), rolloutOrdinal: before });
}

module.exports = { readWhole, readLatest, readBefore, cursorAt, cursorOrdinal, TURNS_PAGE, LATEST_TURNS };
