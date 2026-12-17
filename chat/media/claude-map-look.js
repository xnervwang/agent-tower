// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A few parts of the agent map of a Claude Code or OpenCode conversation drawn as the Claude Code panel's new look
 * draws them:
 *
 * - pillParts(words): the pill's words in three parts, the count, the rest and a trailing " failed": the panel leaves
 *   out the rest once its footer is squeezed (composer-fit.js, the 'agents' squeeze), showing its diagram mark, the
 *   dot and the count alone.
 * - pillTip(tip): the pill's hover text, which is the panel's sentence alone, without the pill's own words before it.
 * - rowWord(e, waiting): the second line of a subagent's row where it says how the subagent is doing: Waiting for one
 *   that handed back its report while a command of its own still runs (the map's `parked`), as the panel words it on
 *   the row; '' where the row says what it would say anyway.
 * - callEnd(t, running): how a step of a subagent's tool calls ended, in the panel's words: Done, Failed or Stopped,
 *   or '' while it still runs, or the word the engine gave its end (Not delivered, Withheld, Declined, Interrupted,
 *   Not run, Blocked); callName(name), the name the panel gives a call of one of its own tools, callAlone(name),
 *   whether it names that call alone, and fileName(path), the name a Read's file is linked by.
 *
 * The page loads this file as window.ClaudeMapLook before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeMapLook = api;
})(typeof self !== 'undefined' ? self : this, function () {
  function pillParts(words) {
    const s = String(words || '');
    const at = s.startsWith('0 ') ? 0 : Math.max(0, s.indexOf(' '));
    const end = s.endsWith(' failed') ? s.lastIndexOf(' ') : s.length;
    return { count: s.slice(0, at), rest: s.slice(at, Math.max(at, end)), tail: s.slice(Math.max(at, end)) };
  }

  const pillTip = (tip) => String(tip || '');

  const PARKED = 'Waiting';
  const rowWord = (e, waiting) => (!!e && typeof e === 'object' && !e.ended && !waiting && e.parked === true ? PARKED : '');

  const ENDS = Object.freeze({ done: 'Done', error: 'Failed', aborted: 'Stopped' });
  /* The words the engine may give a step's end (Claude Code's call-end.js). */
  const END_WORDS = Object.freeze(['Done', 'Failed', 'Not delivered', 'Withheld', 'Declined', 'Stopped', 'Interrupted', 'Not run', 'Blocked']);
  function callEnd(t, running) {
    const state = t && typeof t === 'object' ? String(t.state || 'done') : 'done';
    if (state === 'running') return running ? '' : 'Stopped';
    if (END_WORDS.includes(t.end)) return t.end;
    return ENDS[state] || 'Done';
  }
  /* The name the details give the file of a Read: the last part of its path. */
  const fileName = (p) => String(p || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || String(p || '');

  const CALL_NAMES = Object.freeze({ SubagentHandback: 'Send report', ToolSearch: 'Search tools' });
  const callName = (name) => (Object.prototype.hasOwnProperty.call(CALL_NAMES, name) ? CALL_NAMES[name] : String(name || 'tool'));
  /* The calls the panel names alone, with nothing of what they did after the name: the report a subagent sends. */
  const ALONE = Object.freeze(['SubagentHandback']);
  const callAlone = (name) => ALONE.includes(String(name || ''));

  return { pillParts, pillTip, PARKED, rowWord, callEnd, END_WORDS, CALL_NAMES, callName, callAlone, fileName };
});
