// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a forked Codex conversation goes on from the one it was forked from, as Codex's panel marks it: after the
 * history the fork took over, a row "Continued from chat" that names the source and leads back to it.
 *
 * Codex records the source of a fork as the thread's forkedFromId, and the turns a fork takes over keep the ids they
 * have in the source (Codex 0.177 measured), while the fork's own turns are new. So the turns of the fork whose ids the
 * source also has are the history it took over, and the row goes before the first of its own turns, or at the end when
 * it has none yet. A source that cannot be read leaves the turns that started before the fork was made as the ones
 * taken over. The source's rollout also gives the model and effort of the turns taken over (sourcePath).
 *
 *   forkOf(s, thread)        Promise of { sourceId, title, sourcePath, turnIds } for a Thread with forkedFromId, read on
 *                            app-server handle `s`: the source's title and rollout, and the ids of its turns (null
 *                            when the source could not be read); null for a thread that is not a fork
 *   markFork(events, thread, fork, part)   the replay `events` of `thread` with the row added:
 *                            { type: 'other', kind: 'forkedFrom', id: 'forkedFrom:<source id>', title: 'Continued from
 *                            chat', text: the source's title, detail: { sourceId, sourceTitle }, status: 'done', at: 0 }
 *                            (a row with no time of its own). With `part` { own, latest } the events replay some of
 *                            the fork's turns (a page read from its end, history-read.js): `own` is the fork's first
 *                            own turn of all, from firstOwnOf(), and the row goes before it when the page has it, or
 *                            at the end of the newest page (`latest`) when the fork has none; any other page has none.
 *   firstOwnOf(s, thread, fork)   Promise of the id of the fork's first own turn among all its turns ('' when every
 *                            turn is taken over), read without their items
 */

const TITLE = 'Continued from chat';
const PAGE = 200;
const PAGES = 50;

const secondsOf = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

async function forkOf(s, thread) {
  const sourceId = thread && thread.forkedFromId ? String(thread.forkedFromId) : '';
  if (!sourceId || !s || typeof s.request !== 'function') return null;
  let title = '';
  let sourcePath = '';
  try {
    const r = await s.request('thread/read', { threadId: sourceId, includeTurns: false });
    const t = (r && r.thread) || {};
    title = String(t.name || t.preview || '').split('\n')[0].trim();
    sourcePath = typeof t.path === 'string' ? t.path : '';
  } catch (_) {
    return { sourceId, title: '', sourcePath: '', turnIds: null };
  }
  let turnIds = new Set();
  try {
    let cursor = null;
    for (let i = 0; i < PAGES; i++) {
      const r = await s.request('thread/turns/list', { threadId: sourceId, itemsView: 'notLoaded', sortDirection: 'asc', limit: PAGE, ...(cursor ? { cursor } : {}) });
      for (const t of (r && Array.isArray(r.data) ? r.data : [])) if (t && t.id) turnIds.add(String(t.id));
      cursor = r && r.nextCursor;
      if (!cursor) break;
    }
  } catch (_) { turnIds = null; }
  return { sourceId, title, sourcePath, turnIds };
}

/* The id of the first turn of `thread` that is its own rather than taken over from the source, or '' when every turn
   is taken over. */
function firstOwnTurn(thread, fork) {
  const turns = thread && Array.isArray(thread.turns) ? thread.turns : [];
  const made = secondsOf(thread && thread.createdAt);
  for (const t of turns) {
    const id = String((t && t.id) || '');
    const takenOver = fork.turnIds ? fork.turnIds.has(id) : (made > 0 && secondsOf(t && t.startedAt) > 0 && secondsOf(t.startedAt) < made);
    if (!takenOver) return id;
  }
  return '';
}

/* The id of the first own turn of the fork `thread` among all its turns, listed oldest first without their items. */
async function firstOwnOf(s, thread, fork) {
  const id = String((thread && thread.id) || '');
  if (!fork || !id || !s || typeof s.request !== 'function') return '';
  let cursor = null;
  for (let i = 0; i < PAGES; i++) {
    const r = await s.request('thread/turns/list', { threadId: id, itemsView: 'notLoaded', sortDirection: 'asc', limit: PAGE, ...(cursor ? { cursor } : {}) });
    const own = firstOwnTurn({ ...thread, turns: r && Array.isArray(r.data) ? r.data : [] }, fork);
    if (own) return own;
    cursor = r && r.nextCursor;
    if (!cursor) break;
  }
  return '';
}

function markFork(events, thread, fork, part = null) {
  if (!fork) return events;
  const own = part ? String(part.own || '') : firstOwnTurn(thread, fork);
  const at = own ? events.findIndex((e) => e.type === 'turnStart' && e.turnId === own) : -1;
  if (part && (own ? at < 0 : !part.latest)) return events;
  const row = { type: 'other', kind: 'forkedFrom', id: `forkedFrom:${fork.sourceId}`, title: TITLE, ...(fork.title ? { text: fork.title } : {}),
    detail: { sourceId: fork.sourceId, sourceTitle: fork.title }, status: 'done', at: 0 };
  const out = events.slice();
  if (at >= 0) out.splice(at, 0, row);
  else out.push(row);
  return out;
}

module.exports = { forkOf, firstOwnOf, markFork, TITLE };
