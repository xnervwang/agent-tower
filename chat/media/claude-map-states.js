// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A few states of a Claude Code conversation drawn as the Claude Code panel draws them:
 *
 * - idleTip(map): the pill's hover once nothing of the map runs: "No agents are working", or "N agents, none working"
 *   for more than one subagent, then "Click to open the agent map".
 * - meDot(me, entries, subs): the dot of the conversation's own row in the map: a ring while a subagent it started runs
 *   (`subs`), its turn running or not, and while only other work it started runs (`entries`, the map's rows); working
 *   while its turn runs alone (waiting on you included); else stopped.
 * - finished(e): whether a subagent ended by finishing, neither failed nor stopped, which the map marks in the success
 *   green (dot-done).
 * - failedEarlier(map, tip, failures): the pill's hover `tip` after "N agents failed earlier · " for the subagents of
 *   the map that failed, while none of them runs and none failed since your last message (`failures`), as the panel's
 *   hover counts them; `tip` alone otherwise.
 *
 * The page loads this file as window.ClaudeMapStates before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeMapStates = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const CLICK = 'Click to open the agent map';

  function idleTip(map) {
    const subs = map && Array.isArray(map.subagents) ? map.subagents.filter((x) => x && typeof x === 'object').length : 0;
    return `${subs > 1 ? `${subs} agents, none working` : 'No agents are working'} · ${CLICK}`;
  }

  const runs = (e) => !!e && typeof e === 'object' && e.ended !== true && e.dot !== 'stopped';
  function meDot(me, entries, subs) {
    const d = me && typeof me === 'object' ? me.dot : '';
    if (d === 'working' && (Array.isArray(subs) ? subs : []).some(runs)) return 'background';
    if (d === 'working' || d === 'waiting') return 'working';
    return (Array.isArray(entries) ? entries : []).some(runs) ? 'background' : 'stopped';
  }

  const finished = (e) => !!e && typeof e === 'object' && e.ended === true && e.status !== 'failed' && e.status !== 'stopped';

  function failedEarlier(map, tip, failures = 0) {
    const subs = map && Array.isArray(map.subagents) ? map.subagents.filter((x) => x && typeof x === 'object') : [];
    const failed = failures > 0 || subs.some(runs) ? 0 : subs.filter((x) => x.status === 'failed').length;
    return failed ? `${failed} ${failed === 1 ? 'agent' : 'agents'} failed earlier · ${tip}` : String(tip || '');
  }

  return { idleTip, meDot, finished, failedEarlier };
});
