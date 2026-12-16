// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a change's count says on a Claude Code or OpenCode page, as the Claude Code panel's new look writes it on a
 * call's row and on its request card: the words before the numbers, and the numbers. The page writes a row's count
 * with it in changeLabel and a request card's in its file line (media/chat.js); the tests require this file; the page
 * loads it as window.ClaudeCountLead before chat.js.
 *
 * - A file's whole text shown with what the call changed in it (`whole` and `lines` set, src/ui/view-model.js
 *   changeOfPatch): "3 lines · " before both numbers, a nought written too ("+2 −0"); "3 lines" alone when the change
 *   has no counts (`uncounted`).
 * - A change whose lines were too many to compare in full (`rough`): "Up to " before its numbers, which are the most it
 *   may add and remove.
 * - Any other: its numbers alone.
 * A screen reader hears the same words before the numbers (spokenOf).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeCountLead = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const grouped = (n) => (Number.isFinite(n) && n > 0 ? n : 0).toLocaleString('en-US');
  const linesOf = (n) => `${grouped(n)} ${n === 1 ? 'line' : 'lines'}`;

  /* `change`'s count: { lead, parts }, `lead` the words before its numbers ('' for none) and `parts` the numbers, as
     `countParts` (the request card's, [{ k: 'add' | 'del', t }]) gives them, but for a whole text's. */
  function labelOf(change, countParts) {
    const c = change && typeof change === 'object' ? change : {};
    const whole = c.whole === true && Number.isInteger(c.lines) && c.lines > 0;
    const most = c.rough === true ? 'Up to ' : '';
    if (whole && c.uncounted === true) return { lead: linesOf(c.lines), parts: [] };
    /* A middle dot (U+00B7) between the lines and the numbers. */
    if (whole) return { lead: `${linesOf(c.lines)} · ${most}`, parts: [{ k: 'add', t: `+${grouped(c.added)}` }, { k: 'del', t: `−${grouped(c.removed)}` }] };
    return { lead: most, parts: typeof countParts === 'function' ? countParts(c) : [] };
  }

  /* What a screen reader says for `change`'s count, as the panel's new look names it: a whole text's "3 lines, 1 line
     added, 2 removed"; a rough change's "Up to 8,000 lines added, up to 8,000 removed"; any other as `countLabel` (the
     request card's) says it. */
  function spokenOf(change, countLabel) {
    const c = change && typeof change === 'object' ? change : {};
    const whole = c.whole === true && Number.isInteger(c.lines) && c.lines > 0;
    if (!whole && c.rough !== true) return typeof countLabel === 'function' ? countLabel(c) : '';
    const most = c.rough === true ? 'up to ' : '';
    const said = `${most}${linesOf(c.added)} added, ${most}${grouped(c.removed)} removed`;
    return whole ? `${linesOf(c.lines)}, ${said}` : `${said[0].toUpperCase()}${said.slice(1)}`;
  }

  return { labelOf, spokenOf };
}));
