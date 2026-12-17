// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A few states of a Claude Code conversation drawn as the Claude Code panel draws them:
 *
 * - commandParts(text, names): a message you sent that runs a slash command the program lists ("/compact"), split into
 *   the command's name and the rest, so that the page draws the name in the panel's command style
 *   (span[data-command-name], claude-map-states.css). null for any other message.
 * - idleTip(map): the pill's hover once nothing of the map runs: "No agents are working", or "N agents, none working"
 *   for more than one subagent, then "Click to open the agent map".
 * - meDot(me, entries, subs): the dot of the conversation's own row in the map: a ring while a subagent it started runs
 *   (`subs`), its turn running or not, and while only other work it started runs (`entries`, the map's rows); working
 *   while its turn runs alone (waiting on you included); else stopped.
 * - finished(e): whether a subagent ended by finishing, neither failed nor stopped, which the map marks in the success
 *   green (dot-done).
 *
 * The page loads this file as window.ClaudeMapStates before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeMapStates = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const CLICK = 'Click to open the agent map';

  /* The command's name runs up to the first white space, as the panel cuts it. */
  function commandParts(text, names) {
    const s = String(text || '');
    if (!s.startsWith('/')) return null;
    const cut = s.search(/\s|$/);
    const name = s.slice(0, cut);
    const bare = name.slice(1);
    if (!bare) return null;
    const known = (Array.isArray(names) ? names : []).some((c) => {
      const n = String(c && typeof c === 'object' ? c.name : c || '').replace(/^\//, '');
      return n === bare;
    });
    return known ? { name, rest: s.slice(cut) } : null;
  }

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

  return { commandParts, idleTip, meDot, finished };
});
