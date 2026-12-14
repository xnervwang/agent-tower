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
 * The MCP servers' names that a replay's calls carry are read when a conversation opens (src/engines/codex/items.js); a
 * reading still under way on the app-server is waited for, a few seconds at most, so that the replay names them as the
 * live calls do.
 */
const { waitMcpNames } = require('./items');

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

module.exports = { readWhole, TURNS_PAGE };
