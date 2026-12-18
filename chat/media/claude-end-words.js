// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Words at the end of a call's row on a Claude Code page that the Claude Code panel's new look writes by what the
 * program says of the call, where media/chat.js would otherwise write others:
 *
 * - A call declined where the program did not say why it did not run (`unrecorded`: src/engines/claude/mapper.js
 *   resultOutcome, as in a transcript an older program wrote): the panel reads its result as an error it has no word
 *   for (declinedWord). An Edit's, a Write's and a NotebookEdit's row says Not applied, in the pill of a declined call,
 *   before the arrow that folds its change; an MCP call's says Failed, as one that failed; a question's and a plan's
 *   rows keep their own words; any other call's row says nothing, its dot that of a call that failed. A call the
 *   program says was declined says Declined, as the panel's does.
 * - A Bash call that failed says its exit code, "Exit code 2", only where its result's first line names it, as the
 *   panel reads it (leadCode); one that ended in an error of its own otherwise says Failed (shellFailed), the line
 *   that names the code, if any, left in its output.
 *
 * The page loads it as window.ClaudeEndWords before chat.js; the tests require it.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeEndWords = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The calls drawn as a change of their own, whose declined row the panel says Not applied for. */
  const CHANGE_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit']);
  /* The calls whose rows say how they ended in rows of their own: a question and a plan. */
  const OWN_ROWS = new Set(['AskUserQuestion', 'ExitPlanMode']);
  const NOT_APPLIED = 'Not applied';
  const FAILED = 'Failed';
  const DECLINED = 'Declined';
  /* How the program starts the result of a command that ended with a code other than nought. */
  const LEAD_CODE = /^Exit code (-?\d{1,6})(?=\n|$)/;

  /* What the row of call `item` says at its end for how the user's answer ended it, `label` the page's word for that
     (chat.js outcomeOf): Declined only where the program said why the call did not run. */
  function declinedWord(item, label) {
    const it = item && typeof item === 'object' ? item : {};
    if (label !== DECLINED || it.unrecorded !== true) return label;
    const name = String(it.name || '');
    if (CHANGE_TOOLS.has(name)) return NOT_APPLIED;
    if (name.startsWith('mcp__')) return FAILED;
    return OWN_ROWS.has(name) ? label : '';
  }

  /* The exit code other than nought that the result `text` of Bash call `name` names on its first line, as the
     program writes it there; null for none, and for any other call. */
  function leadCode(name, text) {
    if (name !== 'Bash') return null;
    const m = LEAD_CODE.exec(String(text || ''));
    return m && Number(m[1]) !== 0 ? Number(m[1]) : null;
  }

  /* Failed for Bash call `item` whose row says no exit code (`code`, null for none), where it ended in an error of
     its own (`ownError`, claude-edit-failure.js); '' for any other. */
  function shellFailed(item, code, ownError) {
    const it = item && typeof item === 'object' ? item : {};
    if (it.name !== 'Bash' || code != null || typeof ownError !== 'function') return '';
    return ownError(it) ? FAILED : '';
  }

  return { declinedWord, leadCode, shellFailed, CHANGE_TOOLS, OWN_ROWS, NOT_APPLIED, FAILED };
}));
