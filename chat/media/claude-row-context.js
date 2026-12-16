// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The unchanged lines a call's row shows around what an edit or a write changed, on a Claude Code or an OpenCode page,
 * as the Claude Code panel's new look keeps them on an Edit's or a Write's row (media/chat.js, for the row's
 * drawChange). The tests require this file; the page loads it as window.ClaudeRowContext before chat.js.
 *
 * rowContext(change) gives the change with its rows ({ k, t, o?, n?, count? }, as src/ui/view-model.js gives them)
 * thinned:
 * - Of each run of unchanged lines, only the line next to a change is kept on each side of it (CONTEXT), and that one
 *   only when it holds more than spaces. The lines before the first change and after the last are dropped without a
 *   word; between two changes, a run that would hide more than one line is drawn as its kept lines around one
 *   { k: '~', count } row saying how many are left out, while one that would hide one line or none is drawn whole.
 * - A row of unchanged lines already left out ({ k: '~' }) is part of the run it is in, its lines counted with it.
 * - The break between two hunks of a change numbered as in the file ({ k: '@' } between rows with line numbers) is
 *   the lines between them, which the line numbers give, and so part of the run around it; two hunks that meet join.
 *   A break with no numbers around it (between the edits of a multi-edit, or a patch's own hunk line) and a row naming a
 *   file ({ k: 'f' }) stay where they are, the runs on each side of them taken as a change's first and last.
 * A change that adds or removes no line is given back as it is, as is anything that is not a change. The same change
 * gives the same object each time, so that a row redrawn with it sees that its change has not changed.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeRowContext = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The unchanged lines kept on each side of a change. */
  const CONTEXT = 1;

  const changed = (r) => !!r && (r.k === '-' || r.k === '+');
  const quiet = (r) => !!r && (r.k === ' ' || r.k === '~');
  const line = (v) => (Number.isInteger(v) && v > 0 ? v : null);
  /* An unchanged line worth keeping next to a change: one that holds more than spaces. */
  const kept = (r) => !!r && r.k === ' ' && String(r.t == null ? '' : r.t).trim() !== '';

  /* The lines between the rows before index `i` and those after it, by the line numbers on side `side` ('n' the file
     after the change, 'o' before it), or null where either side has none. */
  function gapBy(rows, i, side) {
    let before = null;
    for (let j = i - 1; j >= 0 && before == null; j--) {
      if (!rows[j] || rows[j].k === '@' || rows[j].k === 'f') break;
      before = line(rows[j][side]);
    }
    let after = null;
    for (let j = i + 1; j < rows.length && after == null; j++) {
      if (!rows[j] || rows[j].k === '@' || rows[j].k === 'f') break;
      after = line(rows[j][side]);
    }
    return before != null && after != null ? after - before - 1 : null;
  }

  /* The rows with each break between two numbered hunks made the lines between them: a { k: '~', count } row, or
     nothing for two hunks that meet. */
  function joinHunks(rows) {
    const out = [];
    rows.forEach((r, i) => {
      if (!r || r.k !== '@') { out.push(r); return; }
      const n = gapBy(rows, i, 'n');
      const gap = n != null ? n : gapBy(rows, i, 'o');
      if (gap == null || gap < 0) out.push(r);
      else if (gap > 0) out.push({ k: '~', count: gap });
    });
    return out;
  }

  const hidden = (list) => list.reduce((sum, r) => sum + (r.k === '~' ? Math.max(0, Number(r.count) || 0) : 1), 0);

  const made = new WeakMap();
  function rowContext(change) {
    if (!change || typeof change !== 'object' || !Array.isArray(change.rows) || !change.rows.some(changed)) return change;
    if (made.has(change)) return made.get(change);
    const rows = joinHunks(change.rows);
    const out = [];
    for (let i = 0; i < rows.length;) {
      if (!quiet(rows[i])) { out.push(rows[i++]); continue; }
      let j = i;
      while (j < rows.length && quiet(rows[j])) j++;
      const run = rows.slice(i, j);
      const first = i === 0 || !changed(rows[i - 1]);
      const last = j === rows.length || !changed(rows[j]);
      const head = run.slice(0, CONTEXT).filter(kept);
      const tail = run.slice(-CONTEXT).filter(kept);
      if (first) out.push(...tail);
      else if (last) out.push(...head);
      else {
        const left = hidden(run.slice(head.length, run.length - tail.length));
        if (left > 1) out.push(...head, { k: '~', count: left }, ...tail);
        else out.push(...run);
      }
      i = j;
    }
    const thinned = { ...change, rows: out };
    made.set(change, thinned);
    return thinned;
  }

  return { rowContext, CONTEXT };
}));
