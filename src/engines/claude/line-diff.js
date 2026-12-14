// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The lines added and removed between two texts, as a line diff counts them: the lines of the old text that are not
 * in a longest common subsequence of the two are removed, those of the new text added. CRLF and LF line ends count as
 * the same, and a last line without a line end is a line.
 *
 * The common lines at the start and at the end are set aside first; what is left is compared with Myers' O(ND)
 * algorithm, which finds the number of edits D, so that the common subsequence is (N + M - D) / 2 lines long. When D
 * would pass MAX_EDITS, the counts are those of the lines each text has more of than the other, which is what a diff
 * of the two as unordered lists counts, at most the real ones: `exact` is then false.
 */
const MAX_EDITS = 4000;

/* The lines of `text`, with line ends left out; '' has none. */
function linesOf(text) {
  const t = String(text || '');
  if (!t) return [];
  const lines = t.split(/\r?\n/);
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/* { added, removed, exact } between `before` and `after`; a missing text (null) has no lines. */
function countLines(before, after, { maxEdits = MAX_EDITS } = {}) {
  const a = linesOf(before);
  const b = linesOf(after);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length, endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const n = endA - start, m = endB - start;
  if (!n || !m) return { added: m, removed: n, exact: true };
  /* Lines as numbers, so that each comparison is one. */
  const ids = new Map();
  const id = (l) => { let k = ids.get(l); if (k === undefined) { k = ids.size; ids.set(l, k); } return k; };
  const x = Int32Array.from(a.slice(start, endA), id);
  const y = Int32Array.from(b.slice(start, endB), id);
  const d = editsBetween(x, y, maxEdits);
  if (d >= 0) {
    const common = (n + m - d) / 2;
    return { added: m - common, removed: n - common, exact: true };
  }
  const count = new Map();
  for (const k of x) count.set(k, (count.get(k) || 0) + 1);
  let added = 0;
  for (const k of y) { const c = count.get(k) || 0; if (c > 0) count.set(k, c - 1); else added++; }
  let removed = 0;
  for (const c of count.values()) removed += c;
  return { added, removed, exact: false };
}

/* The number of insertions and deletions that turn `x` into `y` (Myers), or -1 when it is more than `max`. */
function editsBetween(x, y, max) {
  const n = x.length, m = y.length;
  const limit = Math.min(max, n + m);
  const off = limit + 1;
  const v = new Int32Array(2 * limit + 3);
  for (let d = 0; d <= limit; d++) {
    for (let k = -d; k <= d; k += 2) {
      let i = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      let j = i - k;
      while (i < n && j < m && x[i] === y[j]) { i++; j++; }
      v[off + k] = i;
      if (i >= n && j >= m) return d;
    }
  }
  return -1;
}

module.exports = { countLines, linesOf, MAX_EDITS };
