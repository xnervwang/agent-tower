// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long line of an edit's or a write's change on its call row, on a Claude Code or an OpenCode page, as the Claude Code
 * panel's new look draws it there (claude-line-cut.css):
 *
 * - Until the row's button under its lines is pressed, a line added or removed (any line of a whole file) that it or
 *   the line across from it holds more than LONG lines of characters is cut to KEEP lines of them: from AROUND
 *   characters before the first one it does not share with the line across from it, moved on to after a space, to
 *   where the two end alike or to a space before the cut. What is cut off its start shows as "… ", what is cut off its
 *   end as "… N more characters", with ", with changes" when that part is not the same as the end of the line across,
 *   and ", including hidden characters" when it holds characters that do not show. The row then says "Show more" under
 *   its lines when no line is left out (claude-diff-fold.js footWords).
 * - The rows a line wraps onto start 2 columns past its indent, the indent counted to HANG columns at most, a tab as
 *   two (hangOf, as `--hang`).
 *
 * claude-diff-fold.js cuts a row's change with cut before it counts the lines it takes; media/chat.js drawChange draws
 * each line of what is shown and dress then cuts the text it was painted with and adds the words. The tests require
 * this file; the page loads it as window.ClaudeLineCut after claude-card-diff.js, whose partners it uses, and before
 * claude-diff-fold.js.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./claude-card-diff.js'));
  else root.ClaudeLineCut = factory(root.ClaudeCardDiff);
}(typeof self !== 'undefined' ? self : this, (CD) => {
  /* A line longer than LONG lines of characters is cut to KEEP of them. */
  const LONG = 5;
  const KEEP = LONG - 2;
  /* The characters kept before the first one a line does not share with the line across from it. */
  const AROUND = 60;
  /* How far a cut looks for a space to move to. */
  const WORD = 16;
  /* The most columns of indent the rows a line wraps onto keep. */
  const HANG = 8;
  /* Characters that do not show: tags, the marks that set the direction of text, those of no width, and the selectors
     of a form of the character before them; and those of them written as escapes in code. */
  const HIDDEN = /[\u{E0000}-\u{E007F}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069\u200B\u200C\u2060\uFEFF\u180B-\u180D\u180F\u{E0100}-\u{E01EF}]|(?<![\p{Extended_Pictographic}\p{Emoji_Presentation}])[\u200D\uFE00-\uFE0F]/u;
  const ESCAPED = /\\u(?:061C|200[EF]|202[A-E]|206[6-9])/;
  const SUFFIX = { changed: ', with changes', hidden: ', including hidden characters', both: ', including hidden characters, with changes' };

  const isLine = (r) => !!r && (r.k === '+' || r.k === '-' || r.k === ' ');
  const textOf = (r) => String(r && r.t != null ? r.t : '');

  /* The first `n` UTF-16 units of `s`, without half a pair at its end. */
  function first(s, n) {
    if (n <= 0) return '';
    if (s.length <= n) return s;
    const t = s.slice(0, n);
    const c = t.charCodeAt(n - 1);
    return c >= 0xd800 && c <= 0xdbff ? t.slice(0, -1) : t;
  }

  /*
   * Cuts each row of `list` (copies, cut in place) to `limit` characters as the panel does, `across(r)` the row across
   * from row r among them, if any. A row's `cut` is then [characters cut off its start, characters cut off its end,
   * what the end cut off holds: 'changed', 'hidden', 'both' or undefined] and its `t` the text left.
   */
  function cutTo(list, across, limit) {
    const texts = list.map((r) => [textOf(r), across(r) ? textOf(across(r)) : undefined]);
    list.forEach((a, i) => {
      const [s, l = ''] = texts[i];
      if (Math.max(s.length, l.length) <= limit) return;
      let c = 0;
      while (c < s.length && s[c] === l[c]) c++;
      let u = Math.max(0, c - AROUND);
      if (u > 0 && (s.codePointAt(u - 1) || 0) > 0xffff) u--;
      if (u > 0) u += s.slice(u, u + WORD).indexOf(' ') + 1;
      const [p, f] = s.length < l.length ? [s, l] : [l, s];
      const m = Math.max(0, f.length - u - limit);
      const alikeEnd = p.length - m - WORD >= c && p.endsWith(f.slice(-m - WORD));
      let g = alikeEnd ? s.length - m : u + limit;
      if (g < s.length && (alikeEnd || !across(a))) {
        const v = s.slice(g - WORD, g).lastIndexOf(' ');
        g -= v === -1 ? 0 : WORD - 1 - v;
      }
      const k = first(s.slice(u), g - u);
      if (k.length >= s.length) return;
      const v = s.slice(u + k.length);
      const sameEnd = l.endsWith(v) && l.length - v.length >= c;
      const [was0 = 0, was1 = 0, was2] = a.cut || [];
      const hidden = ESCAPED.test(k.slice(-5) + v) || HIDDEN.test(v) || was2 === 'hidden' || was2 === 'both';
      const changed = (!!across(a) && !sameEnd) || was2 === 'changed' || was2 === 'both';
      a.cut = [was0 + u, was1 + v.length, hidden ? (changed ? 'both' : 'hidden') : (changed ? 'changed' : undefined)];
      a.t = k;
    });
  }

  /*
   * `rows` ({ k, t, ... }) with each line cut that it or the line across from it holds more than LONG lines of
   * `per` characters, a line added or removed or any line of a whole file (`whole`): { rows, shortened }, `rows` a copy
   * with the cut lines copied, or `rows` itself when none is that long; `shortened` whether any is.
   */
  function cut(rows, { per = 0, whole = false } = {}) {
    const list = Array.isArray(rows) ? rows : [];
    const most = LONG * per;
    const pair = CD && typeof CD.partners === 'function' ? CD.partners(list) : new Map();
    const long = new Map();
    list.forEach((r, i) => {
      if (!isLine(r) || (r.k === ' ' && !whole)) return;
      const j = pair.get(i);
      if (Math.max(textOf(r).length, j == null ? 0 : textOf(list[j]).length) > most) long.set(i, { ...r });
    });
    if (!long.size) return { rows: list, shortened: false };
    const of = new Map([...long].map(([i, r]) => [r, long.get(pair.get(i))]));
    cutTo([...long.values()], (r) => of.get(r), Math.floor(KEEP * per));
    return { rows: list.map((r, i) => long.get(i) || r), shortened: true };
  }

  /* The words after a line cut `cut` ([start, end, holds]) off its end: "… N more characters" and what that part holds. */
  function endWords(c) {
    const n = c && c[1] > 0 ? c[1] : 0;
    return n ? `… ${n.toLocaleString('en-US')} more ${n === 1 ? 'character' : 'characters'}${SUFFIX[c[2]] || ''}` : '';
  }

  /* The columns of indent the rows line `text` wraps onto keep before the 2 past it: its tabs and then spaces, a tab two
     columns, and one more for an odd count of spaces after tabs, HANG at most. */
  function hangOf(text) {
    const lead = /^\t* */.exec(String(text || ''))[0];
    const cols = lead.replaceAll('\t', '  ').length;
    return Math.min(cols + (lead.includes('\t') ? cols % 2 : 0), HANG);
  }

  /* Keeps of the text under node `node` only its characters `from` to `to`, dropping what is left empty. */
  function clip(node, from, to) {
    let at = 0;
    const walk = (n) => {
      for (const c of Array.from(n.childNodes || [])) {
        if (c.nodeType === 3) {
          const s = String(c.nodeValue || '');
          const a = Math.max(0, from - at);
          const b = Math.min(s.length, to - at);
          at += s.length;
          if (b <= a) n.removeChild(c);
          else if (a > 0 || b < s.length) c.nodeValue = s.slice(a, b);
        } else if (c.nodeType === 1) {
          walk(c);
          if (!c.textContent) n.removeChild(c);
        }
      }
    };
    walk(node);
  }

  /*
   * Dresses `span`, the text of line `row` of what a row shows (cut's), with document `doc`: its `--hang`; for a line
   * cut, its text, which may have been painted from the whole line, cut to what is left, "… " before it for what was
   * cut off its start (span.diff-cut) and the end words after it (span.diff-cut.diff-cut-end).
   */
  function dress(doc, span, row) {
    if (!span || !row) return;
    const text = textOf(row);
    span.style.setProperty('--hang', String(hangOf(text)));
    const c = row.cut;
    if (!c) return;
    if (String(span.textContent).length > text.length) clip(span, c[0], c[0] + text.length);
    const mark = (cls, words) => {
      const e = doc.createElement('span');
      e.className = cls;
      e.textContent = words;
      return e;
    };
    if (c[0] > 0) span.insertBefore(mark('diff-cut', '… '), span.firstChild);
    if (c[1] > 0) span.appendChild(mark('diff-cut diff-cut-end', endWords(c)));
  }

  /* What paints the lines `rows` a row shows (media/chat.js drawChange's painter): `painter`'s colours, if any, then each
     line dressed. */
  function painterOf(doc, rows, painter) {
    return (given) => {
      const paint = painter ? painter(given) : null;
      return (i, span) => {
        if (paint) paint(i, span);
        dress(doc, span, rows[i]);
      };
    };
  }

  return { LONG, KEEP, AROUND, WORD, HANG, cut, cutTo, endWords, hangOf, clip, dress, painterOf };
}));
