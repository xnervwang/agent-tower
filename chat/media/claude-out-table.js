// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A folder's listing as PowerShell prints it (Get-ChildItem, dir, ls), in a command's box on a Claude Code or OpenCode
 * page as the Claude Code panel's new look draws it (media/chat.js showOutput; claude-out-table.css):
 *
 *   rowOf()  a line of the listing parted into its columns: the mode, the time it was last written, the length, the
 *            name and the spaces after it.
 *   table()  the listing's lines, and how wide its columns are: all of them (NAME_AT and the longest name, NAME_MOST
 *            at most), the time's, the length's; null for an output that is no such listing.
 *   paint()  draws the lines the box shows as their columns, which a narrow box leaves out one by one, the time's
 *            first, the names then following the lengths, then the modes; a line naming the folder wraps after a
 *            part of its path, its rows after the first set in under its words; two blank lines in a row are half a
 *            row each.
 *
 * rowOf() and table() work on text alone, so the tests can require this file; the pages load it as
 * window.ClaudeOutTable before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeOutTable = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* Where a line's name starts; the room between the time and the length; the most characters of a name counted. */
  const NAME_AT = 49;
  const GAP = 7;
  const NAME_MOST = 60;
  /* The columns before a name: the mode, the time it was last written, the length. */
  const COLUMNS = /^(.{7})( .{26})(.{15}) \S/;
  const MODE = /^(?:[dl-][a-z-]{3,5}|Mode) +$/;
  const WRITTEN = /^ +(?:\d[\d ./-]{4,12} +\d?\d[:.]\d\d[\w .\u00a0\u202f]{0,6}|LastWriteTime|-+)$/;
  const LENGTH = /^ +(?:\d*|Length|-+)$/;
  /* The rest of a name too long for its line, on a line of its own; a line that starts as a listed file or folder. */
  const NAME_ONLY = /^ {50}\S/;
  const LISTED = /^[dl-][a-z-]{4,5} {2}/;
  /* The line naming the folder listed; a part of its path after which it may wrap, in its first BREAKS_IN characters. */
  const FOLDER = /^ {4}\S[^:\\]{0,30}: (?:[A-Za-z]:|\\)\\.{0,160}$/;
  const BREAK = /((?:^|\S{3})[\\/])(?=[^\s\\/]{3})/;
  const BREAKS_IN = 300;
  /* Characters as wide as two. */
  const WIDE = /[\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\uff00-\uff60]/g;

  /* `line` as a line of the listing: { mode, written, length, name, rest }, or undefined for a line of no column. */
  function rowOf(line) {
    const [, mode = '', written = '', length = ''] = COLUMNS.exec(line) || [];
    const name = line.slice(NAME_AT).trimEnd();
    return NAME_ONLY.test(line) || (MODE.test(mode) && WRITTEN.test(written) && LENGTH.test(length))
      ? { mode, written, length, name, rest: line.slice(NAME_AT + name.length) } : undefined;
  }

  /* `lines` as a listing: { rows, all, written, lengths }, a row for each line (rowOf) and the widths of the columns in
     characters, or null when no row has a time or a line that starts as a listed one is no row. */
  function table(lines) {
    const rows = lines.map(rowOf);
    const listed = rows.filter(Boolean);
    if (!listed.some((r) => /\d/.test(r.written)) || lines.some((l, i) => LISTED.test(l) && !rows[i])) return null;
    const lengths = Math.max(...listed.map((r) => r.length.trimStart().length));
    return {
      rows,
      all: NAME_AT + Math.min(Math.max(...listed.map((r) => r.name.replace(WIDE, '..').length)), NAME_MOST),
      written: NAME_AT - GAP - lengths,
      lengths,
    };
  }

  const MARKS = ['out-listed', 'out-folder', 'out-half'];

  /* Draws the lines in `pre` (span.out-line, in order) as a listing's columns when they are one and `on`; else, or for
     lines that are no listing, puts back the lines as the page drew them. */
  function paint(pre, on) {
    if (!pre) return;
    const spans = [...pre.children].filter((c) => c.classList.contains('out-line'));
    for (const span of spans) {
      if (!MARKS.some((m) => span.classList.contains(m))) continue;
      span.textContent = span.textContent;
      for (const m of MARKS) span.classList.remove(m);
    }
    const lines = spans.map((s) => s.textContent.replace(/\n$/, ''));
    const t = on && spans.length ? table(lines) : null;
    pre.classList.toggle('out-table', !!t);
    for (const [k, v] of [['--all', t && t.all], ['--written', t && t.written], ['--lengths', t && t.lengths]]) {
      if (t) pre.style.setProperty(k, `${v}ch`);
      else pre.style.removeProperty(k);
    }
    if (!t) return;
    const doc = pre.ownerDocument;
    const part = (cls, text) => { const s = doc.createElement('span'); s.className = cls; s.textContent = text; return s; };
    const blank = (i) => i < lines.length - 1 && lines[i] === '';
    spans.forEach((span, i) => {
      const end = span.textContent.endsWith('\n') ? '\n' : '';
      const r = t.rows[i];
      if (r) {
        const timed = r.written + r.length;
        span.classList.add('out-listed');
        span.replaceChildren(r.mode, part('out-written', timed.slice(0, t.written)), part('out-length', timed.slice(t.written)), r.name,
          ...(r.rest ? [part('out-pad', r.rest)] : []), end);
      } else if (FOLDER.test(lines[i])) {
        span.classList.add('out-folder');
        const parts = lines[i].slice(0, BREAKS_IN).split(BREAK).flatMap((s, k) => (k % 2 === 1 ? [s, doc.createElement('wbr')] : [s]));
        span.replaceChildren(...parts.filter((p) => p !== ''), lines[i].slice(BREAKS_IN), end);
      } else if (blank(i) && blank(i - 1) !== blank(i + 1)) span.classList.add('out-half');
    });
  }

  return { rowOf, table, paint, NAME_AT, NAME_MOST };
}));
