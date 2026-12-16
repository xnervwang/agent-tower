// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A write of a whole file on a Claude Code or OpenCode page, as the Claude Code panel's new look draws a new file in a
 * call's row and in its request card: the file's text with the number of each line, no fill on its lines and no plus
 * sign before them (claude-whole-file.css). The page draws a change with it in drawChange (media/chat.js); the tests
 * require this file; the page loads it as window.ClaudeWholeFile before chat.js.
 *
 * A write's change is a whole file's text when it is of kind 'write' and all its lines are added: the lines of the
 * call's input, or of its request's texts when there was no file before it (src/ui/view-model.js changeOf,
 * changeOfTexts). They are the file's from its first line, and the numbers the request's texts give them are those.
 * A Claude Code Write's row shows that text until the call's result gives the lines it changed, over a file that was
 * there too, as the panel's row draws a Write's text before its result.
 * So is a change with `whole` set and all its lines unchanged: the text a Claude Code Write wrote over a file that may
 * hold secrets, shown in place of the lines it changed once its result comes (src/engines/claude/edit-patch.js).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeWholeFile = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The fewest columns the numbers take, as in the panel. */
  const MIN_DIGITS = 2;

  /* `change` drawn as a whole file: { change, digits }, `change` a copy with each line numbered as it stands in the file
     and `digits` the columns the widest of those numbers takes, at least MIN_DIGITS. null for any other change. */
  function wholeFile(change) {
    const rows = change && Array.isArray(change.rows) ? change.rows : [];
    const kind = change && change.whole === true ? ' ' : change && change.kind === 'write' ? '+' : '';
    if (!kind || !rows.length || !rows.every((r) => r && r.k === kind)) return null;
    const numbered = rows.map((r, i) => (Number.isInteger(r.n) && r.n > 0 ? r : { ...r, n: i + 1 }));
    const widest = numbered.reduce((m, r) => Math.max(m, r.n), 0);
    return { change: { ...change, rows: numbered }, digits: Math.max(MIN_DIGITS, String(widest).length) };
  }

  /* What the row of a write whose change is a whole file's text says at its right while its call has no result, as the
     panel's row of a Write's text counts its lines: "1 line", "1,234 lines". '' for any other change. */
  function linesWord(change) {
    if (!wholeFile(change)) return '';
    const n = Number.isInteger(change.added) && change.added > 0 ? change.added : change.rows.length;
    return `${n.toLocaleString('en-US')} line${n === 1 ? '' : 's'}`;
  }

  return { wholeFile, linesWord, MIN_DIGITS };
}));
