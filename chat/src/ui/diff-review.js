// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Reviewing a proposed change one change at a time, as Claude Code's own diff lets the user: the changes between the
 * file as it is (`before`) and the text the diff's right side shows now (`text`), each of which can be accepted, which
 * keeps it, or rejected, which puts the file's own lines back in its place. Pure: no vscode.
 *
 * Both texts are taken with LF line ends. A change is { key, startLine, lineCount, removed, added, before }: where it
 * starts in `text` (0-based) and how many of its lines it has there, the lines of `before` it stands in place of and
 * the ones it puts there, and where those lines start in `before`. Its key stays the same while other changes are
 * rejected, which leaves `before` as it is.
 *
 * Once some of a change is rejected, an allow tells Claude Code to make the change the right side shows instead of the
 * one it asked for (src/engines/contract.js respondPermission's input): Write's content, or Edit's and MultiEdit's text
 * to replace as the whole file before and the whole file after, as Claude Code's own diff passes an edited proposal.
 */
const { lineOps } = require('./view-model');

/* More changes than this are not offered one at a time, as Claude Code's own diff has it. */
const MOST_CHANGES = 100;

const lf = (s) => String(s == null ? '' : s).replace(/\r\n?/g, '\n');
const linesOf = (s) => lf(s).split('\n');

/* The changes that turn `before` into `text`, in order. */
function changesOf(before, text) {
  const rows = lineOps(linesOf(before), linesOf(text));
  const out = [];
  let o = 0, n = 0, cur = null;
  const close = () => {
    if (!cur) return;
    cur.key = `${cur.before}:${cur.removed.length}:${cur.added.join('\n')}`;
    out.push(cur);
    cur = null;
  };
  for (const r of rows) {
    if (r.k === ' ') { close(); o++; n++; continue; }
    if (!cur) cur = { key: '', startLine: n, lineCount: 0, removed: [], added: [], before: o };
    if (r.k === '-') { cur.removed.push(r.t); o++; } else { cur.added.push(r.t); cur.lineCount++; n++; }
  }
  close();
  return out;
}

/* `text` with change `c` rejected: its lines back as they are in `before`. */
function rejected(text, c) {
  const lines = linesOf(text);
  lines.splice(c.startLine, c.lineCount, ...c.removed);
  return lines.join('\n');
}

const lineWord = (n) => `${n} line${n === 1 ? '' : 's'}`;
/* What a change's bar says, as Claude Code's own says it. */
function labelOf(c) {
  const n = c.lineCount || c.removed.length;
  if (c.removed.length === 0) return `${lineWord(n)} added`;
  if (c.lineCount === 0) return `${lineWord(n)} removed`;
  return c.lineCount === c.removed.length ? `${lineWord(n)} changed` : `${lineWord(n)} in place of ${c.removed.length}`;
}

/* The line of `text` a change's bar goes under: its last line, or for lines only removed, the line before them. */
const barLineOf = (c) => (c.lineCount === 0 ? Math.max(0, c.startLine - 1) : c.startLine + c.lineCount - 1);

/* The lines a change's mark covers: { from, to }, both 0-based and inclusive. */
const marksOf = (c) => ({ from: c.startLine, to: c.lineCount === 0 ? c.startLine : c.startLine + c.lineCount - 1 });

/* The change at line `line` of the right side: one whose lines hold it, else one of lines only removed whose bar is
   under it. */
function changeAt(changes, line) {
  return changes.find((c) => c.lineCount > 0 && line >= c.startLine && line < c.startLine + c.lineCount)
    || changes.find((c) => c.lineCount === 0 && barLineOf(c) === line) || null;
}

/* The input that makes Claude Code's `tool` turn `before` into `text`; null for a tool whose file change is not shown. */
function inputOf(tool, before, text) {
  const was = lf(before), now = lf(text);
  if (tool === 'Write') return { content: now };
  if (tool === 'Edit') return { old_string: was, new_string: now };
  if (tool === 'MultiEdit') return { edits: [{ old_string: was, new_string: now }] };
  return null;
}

/*
 * One proposed change under review: { before, proposal, text, accepted } and what to do with it. accept(key) keeps a
 * change and rejectChange(key) puts the file's own lines back; both return false for a key not among the changes left.
 * left() lists the changes neither accepted nor rejected, null when there are more than MOST_CHANGES. edited() says
 * whether the right side differs from what Claude Code asked for, and input(tool) is then what an allow passes.
 */
function createReview(before, after) {
  const r = { before: lf(before), proposal: lf(after), text: lf(after), accepted: new Set() };
  const all = () => changesOf(r.before, r.text);
  r.changes = all;
  r.left = () => {
    const list = all();
    return list.length > MOST_CHANGES ? null : list.filter((c) => !r.accepted.has(c.key));
  };
  r.accept = (key) => {
    const c = (r.left() || []).find((x) => x.key === key);
    if (!c) return false;
    r.accepted.add(key);
    return true;
  };
  r.rejectChange = (key) => {
    const c = (r.left() || []).find((x) => x.key === key);
    if (!c) return false;
    r.text = rejected(r.text, c);
    return true;
  };
  r.edited = () => r.text !== r.proposal;
  r.input = (tool) => (r.edited() ? inputOf(tool, r.before, r.text) : null);
  /* What the status bar says once every change is decided, '' before. */
  r.done = () => {
    const left = r.left();
    if (!left || left.length) return '';
    return all().length ? 'All reviewed. To apply, choose Yes in the chat or Accept Proposed Changes.' : 'All rejected. To finish, choose No in the chat or Reject Proposed Changes.';
  };
  return r;
}

module.exports = { changesOf, rejected, labelOf, barLineOf, marksOf, changeAt, inputOf, createReview, MOST_CHANGES };
