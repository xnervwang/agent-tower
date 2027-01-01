// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A page of thread/turns/list as Codex 0.177 gives it, for the stand-in app-server (test/fake-codex-app-server.js) and
 * the extra modules of it that keep conversations (conv.js, longhist.js, jumps.js); the Codex engine reads it in
 * src/engines/codex/history-read.js. Not a module of the stand-in's own: nothing loads it through FAKE_CODEX_EXTRA.
 *
 * turnsPage(entries, params, opts) answers the request's params from `entries`, the thread's turns oldest first, each
 * { turn, at }, `at` its place in the rollout, larger for a later turn: the newest first unless sortDirection is 'asc',
 * as Codex's own default is descending; at most `limit` turns (all without one); with `cursor`, only the turns before
 * its place (newest first) or after it, a place past the newest turn giving the newest again, as after a rewind; each
 * turn with its items only for itemsView 'full', and none for 'summary', Codex's default, or 'notLoaded', `itemsView`
 * saying which. `nextCursor` names the place of the page's last turn while there are more beyond it, else null. The
 * cursor is JSON naming the place (rolloutOrdinal) as Codex 0.177's is, unless opts gives `cursorOf(at)` and
 * `placeOf(cursor)` of its own; opts.threadId is the thread the cursor names.
 * byIndex(turns) gives the entries of turns kept in order, each placed by its index.
 */
const jsonCursor = (threadId, at) => JSON.stringify({ requestedThreadId: threadId, rolloutOrdinal: at, includeAnchor: false, scope: { kind: 'turns' } });
function jsonPlace(cursor) {
  try {
    const o = JSON.parse(cursor);
    return o && Number.isInteger(o.rolloutOrdinal) ? o.rolloutOrdinal : null;
  } catch (_) {
    return null;
  }
}

function turnsPage(entries, params = {}, opts = {}) {
  const cursorOf = typeof opts.cursorOf === 'function' ? opts.cursorOf : (at) => jsonCursor(opts.threadId || '', at);
  const placeOf = typeof opts.placeOf === 'function' ? opts.placeOf : jsonPlace;
  const all = Array.isArray(entries) ? entries : [];
  let at = params.cursor ? placeOf(params.cursor) : null;
  if (!Number.isInteger(at) || (all.length && at > all[all.length - 1].at)) at = null;
  const desc = params.sortDirection !== 'asc';
  const list = desc ? all.filter((x) => at === null || x.at < at).reverse() : all.filter((x) => at === null || x.at > at);
  const limit = Number(params.limit) > 0 ? Number(params.limit) : list.length;
  const page = list.slice(0, limit);
  const view = params.itemsView === 'full' || params.itemsView === 'notLoaded' ? params.itemsView : 'summary';
  return {
    data: page.map((x) => ({ ...x.turn, items: view === 'full' ? x.turn.items : [], itemsView: view })),
    nextCursor: list.length > page.length ? cursorOf(page[page.length - 1].at) : null,
  };
}

const byIndex = (turns) => (Array.isArray(turns) ? turns : []).map((turn, i) => ({ turn, at: (i + 1) * 10 }));

module.exports = { turnsPage, byIndex, jsonCursor };
