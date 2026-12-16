// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The unchanged lines a call's row shows around what an edit or a write changed, on a Claude Code or an OpenCode page,
 * as the Claude Code panel's new look keeps them on an Edit's or a Write's row, the same as on its request card
 * (media/chat.js, for the row's drawChange). The tests require this file; the page loads it as window.ClaudeRowContext
 * after media/claude-request-card.js and before chat.js.
 *
 * rowContext(change) gives the change with its rows ({ k, t, o?, n?, count? }, as src/ui/view-model.js gives them)
 * thinned as the request card thins its own (claude-request-card.js cardRows): one unchanged line with text kept
 * beside each change, none before the first change or after the last, and a longer run between two changes one
 * { k: '~', count } row. Before that:
 * - The break between two hunks of a change numbered as in the file ({ k: '@' } between rows with line numbers) is
 *   made the lines between them, which the line numbers give, a { k: '~', count } row in the run around it, as the
 *   panel counts them with the unchanged lines beside; two hunks that meet join.
 * - A break with no numbers around it (between the edits of a multi-edit, or a patch's own hunk line) and a row naming a
 *   file ({ k: 'f' }) stay where they are, and the rows between two of them are thinned each by themselves.
 * The unchanged line kept last of a run carries `above`, the text of the nearest line with text above it in the run,
 * which it leaves out, as the panel keeps it for colouring the stretch that line begins (claude-card-diff.js codeOf);
 * none when a count of lines left out comes first. The rows given in are left as they are.
 * A change that adds or removes no line is given back as it is, as is anything that is not a change. The same change
 * gives the same object each time, so that a row redrawn with it sees that its change has not changed.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./claude-request-card.js'));
  else root.ClaudeRowContext = factory(root.ClaudeRequestCard);
}(typeof self !== 'undefined' ? self : this, (RC) => {
  const changed = (r) => !!r && (r.k === '-' || r.k === '+');
  const line = (v) => (Number.isInteger(v) && v > 0 ? v : null);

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

  const unchanged = (r) => r.k === ' ' || r.k === '~';
  const hasText = (r) => r.k === ' ' && String(r.t == null ? '' : r.t).trim() !== '';

  /* The text above the unchanged line last in each run of `rows` that has text: that of the nearest line with text
     before it in the run, by the line; a run where a count of lines left out ({ k: '~' }) comes first has none. */
  function linesAbove(rows) {
    const out = new Map();
    for (let i = 0; i < rows.length;) {
      if (!unchanged(rows[i])) { i++; continue; }
      let j = i;
      while (j < rows.length && unchanged(rows[j])) j++;
      let k = j - 2;
      while (k >= i && rows[k].k !== '~' && !hasText(rows[k])) k--;
      if (hasText(rows[j - 1]) && k >= i && rows[k].k === ' ') out.set(rows[j - 1], String(rows[k].t));
      i = j;
    }
    return out;
  }

  const made = new WeakMap();
  function rowContext(change) {
    if (!change || typeof change !== 'object' || !Array.isArray(change.rows) || !change.rows.some(changed) || !RC) return change;
    if (made.has(change)) return made.get(change);
    const out = [];
    let part = [];
    const close = () => {
      const above = linesAbove(part);
      out.push(...RC.cardRows(part).map((r) => (above.has(r) ? { ...r, above: above.get(r) } : r)));
      part = [];
    };
    for (const r of joinHunks(change.rows.filter(Boolean))) {
      if (r.k === 'f' || r.k === '@') { close(); out.push(r); } else part.push(r);
    }
    close();
    const thinned = { ...change, rows: out };
    made.set(change, thinned);
    return thinned;
  }

  return { rowContext };
}));
