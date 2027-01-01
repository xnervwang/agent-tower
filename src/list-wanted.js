// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A listing of the conversations may name the engines whose rows it wants (listSessions opts.engines, as a source of
 * the session list asks for its own engine's). wanted(router) has each engine of `router` (src/engines/index.js
 * createBackend) answer such a listing that does not name it with no rows, without asking it, and ask a named one
 * without the field: an engine that starts its program to list (OpenCode's acp, Codex's app-server) then starts it
 * only for a listing of its own conversations, and one that shares listings asked with the same options shares them
 * as before. A listing that names no engines reaches every engine as it is. Returns `router`.
 *
 * The router's answer to a listing names, as LISTED, the engines whose own list it holds: those it asked that answered
 * without failing and not NOT_ASKED. listedOf(rows) reads that, null for an answer that does not say (one of a backend
 * other than the router), and carryListed(from, to) keeps it on a list made from another, as a copy of the rows.
 */
const { ENGINE_IDS: ENGINES } = require('./engines/registry');
const MARK = Symbol('listWanted');
/* Set on an answer that did not come from asking the engine's program, so that its listing neither worked nor failed
   (src/engines/index.js keeps the failure it last logged for it): the empty answer of an engine a listing did not name,
   and the rows an engine kept from an earlier listing that it gives while its program is not running. */
const NOT_ASKED = Symbol('notAsked');
/* `rows` (a new empty list when none is given), marked NOT_ASKED. */
const notAsked = (rows = []) => { Object.defineProperty(rows, NOT_ASKED, { value: true }); return rows; };
const LISTED = Symbol('listed');
/* `rows`, marked as holding the whole list of each of `engines`. */
const markListed = (rows, engines) => { Object.defineProperty(rows, LISTED, { value: Object.freeze([...engines]) }); return rows; };
const listedOf = (rows) => (rows && Array.isArray(rows[LISTED]) ? rows[LISTED] : null);
const carryListed = (from, to) => { const l = listedOf(from); return l && Array.isArray(to) && to !== from ? markListed(to, l) : to; };

function wanted(router, ids = ENGINES) {
  if (!router || typeof router.engine !== 'function') return router;
  for (const id of ids) {
    let e = null;
    try { e = router.engine(id); } catch (_) { e = null; }
    if (!e || typeof e.listSessions !== 'function' || e.listSessions[MARK]) continue;
    const list = e.listSessions;
    const only = function listSessions(opts, ...more) {
      if (!opts || typeof opts !== 'object' || !Array.isArray(opts.engines)) return list.call(this, opts, ...more);
      if (!opts.engines.includes(id)) return Promise.resolve(notAsked());
      const { engines, ...rest } = opts;
      return list.call(this, rest, ...more);
    };
    only[MARK] = true;
    try { e.listSessions = only; } catch (_) { /* a frozen engine lists every time */ }
  }
  return router;
}

module.exports = { wanted, ENGINES, NOT_ASKED, notAsked, LISTED, markListed, listedOf, carryListed };
