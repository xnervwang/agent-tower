// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A call that waits at its permission prompt runs, and writes its request, only once the user allows it, which can be
 * long after the agent reported the call. src/host/messages.js and src/host/supervise.js confirm a request by a call
 * seen around the time the request was written; this follows a conversation's permission events for them. A call that
 * a permission request names is kept while it waits, however old (`waiting`), and is dated again when it is allowed:
 * from then on it counts as just made. One that is denied goes.
 *
 * follow({ now, get, set }) returns take(ev), true when `ev` is a permission event, which it then uses up. get() and
 * set(list) read and write the conversation's calls, each { toolId, at, ... }; the calls get() returns are changed in
 * place. A subagent's permission is not the conversation's.
 *
 * No editor API here: the conversation host loads this file too.
 */

/* Permission requests remembered at once, the newest: one a turn never settles is let go. */
const ASKING_KEPT = 64;

function follow({ now, get, set }) {
  /* requestId -> the id of the call that asked */
  const asking = new Map();
  return (ev) => {
    if (ev.type === 'permission') {
      if (ev.subagent || !ev.toolId) return true;
      const tool = String(ev.toolId);
      asking.set(String(ev.requestId), tool);
      if (asking.size > ASKING_KEPT) asking.delete(asking.keys().next().value);
      for (const c of get()) if (c.toolId === tool) c.waiting = true;
      return true;
    }
    if (ev.type !== 'permissionSettled') return false;
    const tool = asking.get(String(ev.requestId));
    asking.delete(String(ev.requestId));
    if (!tool) return true;
    if (ev.decision === 'deny') { set(get().filter((c) => c.toolId !== tool)); return true; }
    for (const c of get()) if (c.toolId === tool) { c.at = now(); c.waiting = false; }
    return true;
  };
}

module.exports = { follow, ASKING_KEPT };
