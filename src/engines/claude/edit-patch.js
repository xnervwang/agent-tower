// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The lines an Edit, MultiEdit or Write call changed, numbered as they stand in the file, from the program's own account
 * of the call (tool_use_result while it runs, toolUseResult in a transcript). Its structuredPatch is a list of hunks, each
 * giving the line it starts at in the file before and after the edit (oldStart, newStart) and its lines, marked ' ',
 * '-' or '+' as in a unified diff.
 *
 * patchOf() gives what a toolResult carries as `display.patch`: { path, rows, added, removed }, `rows` the hunks' lines
 * in order, { k: ' ', t, o, n } for an unchanged one, { k: '-', t, o } for one removed and { k: '+', t, n } for one
 * added, `o` and `n` being 1-based line numbers in the file before and after, with { k: '@', t: '' } between two hunks.
 * `added` and `removed` count all the lines added and removed. At most MAX_ROWS rows are given, and `more` then counts
 * the lines left out; a line longer than MAX_LINE characters is cut. null for any other tool's call; for a Write that
 * made the file (an account whose `type` is 'create'), whatever hunks the account gives: Claude Code's panel draws such
 * a call as the whole file it made, and its row has that from the call's input; and for an account with no hunks: a
 * declined edit, or a transcript written by a program that kept none.
 * Those of a Write that replaced a file are the lines it changed, as Claude Code's panel shows them on its row and opens
 * them in its diff. A Write's also gives `written`, the text the account says it wrote (`content`), which leaves out a
 * change rejected in its diff that the call's input still has; not given for one longer than MAX_WRITTEN characters.
 */
const EDIT_TOOLS = new Set(['Edit', 'MultiEdit', 'Write']);
const MAX_ROWS = 2000;
const MAX_LINE = 1000;
const MAX_WRITTEN = 20000;

/* A hunk's rows, or [] for one without both of its starting lines. */
function hunkRows(h) {
  if (!h || typeof h !== 'object' || !Array.isArray(h.lines) || !Number.isInteger(h.oldStart) || !Number.isInteger(h.newStart)) return [];
  const rows = [];
  let o = h.oldStart;
  let n = h.newStart;
  for (const line of h.lines) {
    if (typeof line !== 'string' || !line) continue;
    const k = line[0];
    const t = line.length > MAX_LINE + 1 ? `${line.slice(1, MAX_LINE + 1)}…` : line.slice(1);
    /* "\ No newline at end of file" says something of the line before it and is no line of the file. */
    if (k === ' ') rows.push({ k, t, o: o++, n: n++ });
    else if (k === '-') rows.push({ k, t, o: o++ });
    else if (k === '+') rows.push({ k, t, n: n++ });
  }
  return rows;
}

function patchOf(tool, meta) {
  if (!EDIT_TOOLS.has(String(tool || '')) || !meta || typeof meta !== 'object' || !Array.isArray(meta.structuredPatch)) return null;
  if (meta.type === 'create') return null;
  const all = [];
  for (const h of meta.structuredPatch) {
    const rows = hunkRows(h);
    if (!rows.length) continue;
    if (all.length) all.push({ k: '@', t: '' });
    all.push(...rows);
  }
  if (!all.length) return null;
  let added = 0;
  let removed = 0;
  for (const r of all) { if (r.k === '+') added++; else if (r.k === '-') removed++; }
  const out = { path: typeof meta.filePath === 'string' ? meta.filePath : '', rows: all.slice(0, MAX_ROWS), added, removed };
  const left = all.slice(MAX_ROWS).filter((r) => r.k !== '@').length;
  if (left) out.more = left;
  if (tool === 'Write' && typeof meta.content === 'string' && meta.content.length <= MAX_WRITTEN) out.written = meta.content;
  return out;
}

module.exports = { patchOf, EDIT_TOOLS, MAX_ROWS, MAX_WRITTEN };
