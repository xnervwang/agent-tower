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


/*
 * The edit script that turns `before` into `after`, line by line: [{ op, line }] with op ' ' for a line both have, '-'
 * for one only `before` has and '+' for one only `after` has, `line` keeping its line end. Unlike countLines, a line
 * ends with what it ends with: a CRLF line is not its LF line, and a last line without a line end is not that line
 * with one, as git sees them. The common lines at the start and at the end are set aside, and the rest is a shortest
 * script (Myers) when it takes at most `maxEdits` edits; past that, every line between them is removed and added,
 * which is a script still, if not the shortest.
 */
const MAX_SCRIPT_EDITS = 2000;
function editScript(before, after, { maxEdits = MAX_SCRIPT_EDITS } = {}) {
  const a = linesWithEnds(before);
  const b = linesWithEnds(after);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length, endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const ops = [];
  for (let i = 0; i < start; i++) ops.push({ op: ' ', line: a[i] });
  const ids = new Map();
  const id = (l) => { let k = ids.get(l); if (k === undefined) { k = ids.size; ids.set(l, k); } return k; };
  const x = Int32Array.from(a.slice(start, endA), id);
  const y = Int32Array.from(b.slice(start, endB), id);
  const middle = x.length && y.length ? scriptBetween(x, y, maxEdits) : null;
  if (middle) {
    for (const [op, i, j] of middle) ops.push(op === ' ' ? { op, line: a[start + i] } : op === '-' ? { op, line: a[start + i] } : { op, line: b[start + j] });
  } else {
    for (let i = start; i < endA; i++) ops.push({ op: '-', line: a[i] });
    for (let j = start; j < endB; j++) ops.push({ op: '+', line: b[j] });
  }
  for (let i = endA; i < a.length; i++) ops.push({ op: ' ', line: a[i] });
  return ops;
}

/* The lines of `text`, each with its line end; '' has none. */
function linesWithEnds(text) {
  const t = String(text || '');
  const out = [];
  let i = 0;
  while (i < t.length) {
    const j = t.indexOf('\n', i);
    if (j < 0) { out.push(t.slice(i)); break; }
    out.push(t.slice(i, j + 1));
    i = j + 1;
  }
  return out;
}

/*
 * A shortest edit script from `x` to `y` (Myers, keeping each round's furthest reaches to walk back through): [op, i, j]
 * with i the line of x and j that of y it is at; null when it takes more than `max` edits. The rounds kept come to
 * (D + 1)^2 numbers for D edits.
 */
function scriptBetween(x, y, max) {
  const n = x.length, m = y.length;
  const limit = Math.min(max, n + m);
  const off = limit + 1;
  const v = new Int32Array(2 * limit + 3);
  const rounds = [];
  let edits = -1;
  for (let d = 0; d <= limit && edits < 0; d++) {
    for (let k = -d; k <= d; k += 2) {
      let i = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      let j = i - k;
      while (i < n && j < m && x[i] === y[j]) { i++; j++; }
      v[off + k] = i;
      if (i >= n && j >= m) { edits = d; break; }
    }
    rounds.push(v.slice(off - d, off + d + 1));
  }
  if (edits < 0) return null;
  const out = [];
  let i = n, j = m;
  for (let d = edits; d > 0; d--) {
    const prev = rounds[d - 1];
    const reach = (k) => prev[k + d - 1];
    const k = i - j;
    const down = k === -d || (k !== d && reach(k - 1) < reach(k + 1));
    const pk = down ? k + 1 : k - 1;
    const pi = reach(pk), pj = pi - pk;
    const from = down ? pi : pi + 1;
    while (i > from) { i--; j--; out.push([' ', i, j]); }
    out.push(down ? ['+', pi, pj] : ['-', pi, pj]);
    i = pi; j = pj;
  }
  while (i > 0) { i--; j--; out.push([' ', i, j]); }
  return out.reverse();
}

/*
 * The hunks of a unified diff of an edit script (editScript), with `context` lines around each change and two changes
 * at most 2 * context lines apart in one hunk: { hunks, added, removed }, `hunks` the lines from the first '@@' on, a
 * line without a line end followed by '\ No newline at end of file' as git writes it; '' when nothing changed.
 */
function hunksOf(ops, { context = 3 } = {}) {
  const changes = [];
  let added = 0, removed = 0;
  ops.forEach((o, k) => { if (o.op !== ' ') { changes.push(k); if (o.op === '+') added++; else removed++; } });
  if (!changes.length) return { hunks: '', added, removed };
  const groups = [];
  let first = changes[0], last = changes[0];
  for (const c of changes.slice(1)) {
    if (c - last - 1 <= 2 * context) last = c;
    else { groups.push([first, last]); first = last = c; }
  }
  groups.push([first, last]);
  const oldAt = new Int32Array(ops.length + 1), newAt = new Int32Array(ops.length + 1);
  ops.forEach((o, k) => { oldAt[k + 1] = oldAt[k] + (o.op !== '+' ? 1 : 0); newAt[k + 1] = newAt[k] + (o.op !== '-' ? 1 : 0); });
  const range = (at, count) => { const s = count ? at + 1 : at; return count === 1 ? `${s}` : `${s},${count}`; };
  const lines = [];
  for (const [s, e] of groups) {
    const from = Math.max(0, s - context), to = Math.min(ops.length - 1, e + context);
    lines.push(`@@ -${range(oldAt[from], oldAt[to + 1] - oldAt[from])} +${range(newAt[from], newAt[to + 1] - newAt[from])} @@`);
    for (let k = from; k <= to; k++) {
      const t = ops[k].line;
      const ended = t.endsWith('\n');
      lines.push(ops[k].op + (ended ? t.slice(0, -1) : t));
      if (!ended) lines.push('\\ No newline at end of file');
    }
  }
  return { hunks: `${lines.join('\n')}\n`, added, removed };
}

module.exports = { countLines, linesOf, MAX_EDITS, editScript, linesWithEnds, hunksOf, MAX_SCRIPT_EDITS };
