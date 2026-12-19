// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The number of background commands and sub-agents a conversation runs, from its session manager snapshot
 * (src/host/session-manager.js). The session list's rows carry it as `backgroundCount` (docs/protocol.md, Session), for
 * the notice shown when a temporary conversation closes: deleting the conversation stops that work.
 */
/* How many background commands and sub-agents snapshot `s` runs: the commands of its `background` (a detached one too),
   the sub-agents run in the background, and the commands that left OpenCode (`detached`). A claude --bg session or a
   claude -p worker it started is a conversation of its own and is not counted, nor is a sub-agent of the turn, which
   that turn's stop ends. */
function backgroundCount(s) {
  if (!s || typeof s !== 'object') return 0;
  const n = (Array.isArray(s.background) ? s.background : []).filter((b) => b && b.kind !== 'worker' && b.kind !== 'session'
    && !(b.kind === 'subagent' && b.backgrounded === false)).length + (Number(s.detached) > 0 ? Math.floor(Number(s.detached)) : 0);
  return Math.min(n, 99);
}

module.exports = { backgroundCount };
