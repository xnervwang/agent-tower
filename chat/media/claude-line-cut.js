// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long line of an edit's or a write's change on its call row, on a Claude Code or an OpenCode page, as the Claude Code
 * panel's new look draws it there (claude-line-cut.css):
 *
 * - Each line of a change (capped), added, removed or not, it or the line across from it of the whole change holding
 *   more than LIMIT characters, or the page given only its first characters (its `gone` counting the rest), is first
 *   cut to LIMIT characters the same way, as the panel cuts each line when it builds a change; the row keeps that cut
 *   once its button is pressed, and so does a box the page does not fold, such as a request card's.
 * - Until the row's button under its lines is pressed, a line added or removed (any line of a whole file) that it or
 *   the line across from it holds more than LONG lines of characters is cut to KEEP lines of them: from AROUND
 *   characters before the first one it does not share with the line across from it, moved on to after a space, to
 *   where the two end alike or to a space before the cut. What is cut off its start shows as "… ", what is cut off its
 *   end as "… N more characters", with ", with changes" when that part is not the same as the end of the line across,
 *   and ", including hidden characters" when it holds characters that do not show. The row then says "Show more" under
 *   its lines when no line is left out (claude-diff-fold.js footWords).
 * - The indent all the lines drawn share takes no room (sharedIndent, span.diff-indent): the tabs and then spaces each
 *   line starts with, of the lines that are not blank and not cut off their start. A line keeps the rest of its indent
 *   and the rows it wraps onto start 2 columns past it, counted to HANG columns at most, a tab as two (indentOf, as
 *   `--hang`). A line whose own indent is HANG columns or less, all spaces or all tabs, with no changed word in it,
 *   that holds a word of LONG_WORD characters or more in its first WORD_REACH, has that indent drawn as room instead
 *   (.diff-padded), so that the long word starts its first row; an unchanged line of an edit never does, nor does any
 *   line while the page is laid out for a screen reader.
 *
 * claude-diff-fold.js cuts a row's change with capped and then cut before it counts the lines it takes, and a box it
 * does not fold with capped alone; media/chat.js drawChange draws each line of what is shown and dress then cuts the
 * text it was painted with, takes off the indent (not on a box it does not fold) and adds the words. The tests require
 * this file; the page loads it as window.ClaudeLineCut after claude-card-diff.js, whose partners it uses, and before
 * claude-diff-fold.js.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./claude-card-diff.js'));
  else root.ClaudeLineCut = factory(root.ClaudeCardDiff);
}(typeof self !== 'undefined' ? self : this, (CD) => {
  /* The most characters a line of a change keeps before its box cuts it. */
  const LIMIT = 500;
  /* A line longer than LONG lines of characters is cut to KEEP of them. */
  const LONG = 5;
  const KEEP = LONG - 2;
  /* The characters kept before the first one a line does not share with the line across from it. */
  const AROUND = 60;
  /* How far a cut looks for a space to move to. */
  const WORD = 16;
  /* The most columns of indent the rows a line wraps onto keep. */
  const HANG = 8;
  /* A line of spaces and tabs only, which neither sets the indent the lines share nor loses it. */
  const BLANK = /^[ \t]*\r?$/;
  /* The characters of a word long enough to have a line's indent drawn as room, and how far into a line one counts. */
  const LONG_WORD = 20;
  const WORD_REACH = 500;
  const LONG_RUN = new RegExp(`\\S{${LONG_WORD},}`);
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

  /*
   * `rows` ({ k, t, gone?, ... }) with each line cut to LIMIT characters that it or the line across from it among all of
   * them holds more of, any line of them, or that the page was given only the start of (`gone`, which its cut then
   * counts): { rows, shortened }, as cut gives them.
   */
  function capped(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const pair = CD && typeof CD.partners === 'function' ? CD.partners(list) : new Map();
    const gone = (r) => (Number.isSafeInteger(r && r.gone) && r.gone > 0 ? r.gone : 0);
    const long = new Map();
    list.forEach((r, i) => {
      if (!isLine(r)) return;
      const j = pair.get(i);
      if (!gone(r) && !(j != null && gone(list[j])) && Math.max(textOf(r).length, j == null ? 0 : textOf(list[j]).length) <= LIMIT) return;
      long.set(i, gone(r) ? { ...r, cut: [0, gone(r), undefined] } : { ...r });
    });
    if (!long.size) return { rows: list, shortened: false };
    const of = new Map([...long].map(([i, r]) => [r, long.get(pair.get(i))]));
    cutTo([...long.values()], (r) => of.get(r), LIMIT);
    return { rows: list.map((r, i) => long.get(i) || r), shortened: true };
  }

  /* The words after a line cut `cut` ([start, end, holds]) off its end: "… N more characters" and what that part holds. */
  function endWords(c) {
    const n = c && c[1] > 0 ? c[1] : 0;
    return n ? `… ${n.toLocaleString('en-US')} more ${n === 1 ? 'character' : 'characters'}${SUFFIX[c[2]] || ''}` : '';
  }

  /* The tabs and then spaces line `text` starts with. */
  const leadOf = (text) => /^\t* */.exec(String(text || ''))[0];

  /* The columns indent `lead` (tabs and then spaces) takes, a tab two. */
  const colsOf = (lead) => lead.replaceAll('\t', '  ').length;
  /* The columns of indent the rows a line wraps onto keep before the 2 past it, for its indent `lead`: its columns and
     one more for an odd count of spaces after tabs, HANG at most. */
  function hangOfLead(lead) {
    const cols = colsOf(lead);
    return Math.min(cols + (lead.includes('\t') ? cols % 2 : 0), HANG);
  }
  /* The same for line `text` by all its indent. */
  function hangOf(text) {
    return hangOfLead(leadOf(text));
  }

  /* The indent the lines of `rows` share: the longest start of the tabs and then spaces of each that all of them have,
     of those that are not blank and not cut off their start; '' when none is left. */
  function sharedIndent(rows) {
    let shared;
    for (const r of Array.isArray(rows) ? rows : []) {
      if (!isLine(r) || (r.cut && r.cut[0] > 0)) continue;
      const text = textOf(r);
      if (BLANK.test(text)) continue;
      if (shared === undefined) shared = leadOf(text);
      while (!text.startsWith(shared)) shared = shared.slice(0, -1);
    }
    return shared || '';
  }

  /*
   * How line `row` of lines that share indent `shared` is drawn: { skip, hang, padded }, `skip` its first characters
   * that take no room, `hang` its `--hang`, `padded` whether its own indent is drawn as room. `whole`: the line is one of
   * a whole file; `changedAt`: where its first changed word starts, as drawn; `spoken`: the page is laid out for a
   * screen reader, where no indent is drawn as room.
   */
  function indentOf(row, shared = '', { whole = false, changedAt = Infinity, spoken = false } = {}) {
    const text = textOf(row);
    const fromStart = !!(row && row.cut && row.cut[0] > 0);
    const s = fromStart || BLANK.test(text) ? 0 : String(shared || '').length;
    const own = leadOf(text).slice(s);
    const padded = !spoken && !(row && row.k === ' ' && !whole) && !fromStart && colsOf(own) <= HANG && /^(?: *|\t*)$/.test(own)
      && LONG_RUN.test(text.slice(0, WORD_REACH)) && !(changedAt < s + own.length);
    return { skip: s + (padded ? own.length : 0), hang: hangOfLead(own), padded };
  }

  /* Where the first changed word (.cc-word, claude-card-diff.js paintText) under node `node` starts in its text;
     Infinity for none. */
  function changedAtOf(node) {
    let at = 0;
    const walk = (n) => {
      for (const c of Array.from(n.childNodes || [])) {
        if (c.nodeType === 3) { at += String(c.nodeValue || '').length; continue; }
        if (c.nodeType !== 1) continue;
        if (c.classList && c.classList.contains('cc-word')) return at;
        const found = walk(c);
        if (found !== undefined) return found;
      }
      return undefined;
    };
    const found = walk(node);
    return found === undefined ? Infinity : found;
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
   * Dresses `span`, the text of line `row` of what a row shows (cut's), with document `doc`, the lines shown sharing
   * indent `shared` (sharedIndent), `whole` whether they are a whole file's: for a line cut, its text, which may have
   * been painted from the whole line, cut to what is left; its `--hang`; the characters of its indent that take no room
   * in span.diff-indent before the rest, and .diff-padded where its own indent is drawn as room (indentOf, none while
   * the page's body says it is laid out for a screen reader); for a line cut, "… " before it for what was cut off its
   * start (span.diff-cut) and the end words after it (span.diff-cut.diff-cut-end). `bare`: only the cut and its words,
   * for a box that draws its lines' indent as it is.
   */
  function dress(doc, span, row, shared = '', whole = false, bare = false) {
    if (!span || !row) return;
    const text = textOf(row);
    const c = row.cut;
    if (c && String(span.textContent).length > text.length) clip(span, c[0], c[0] + text.length);
    const mark = (cls, words) => {
      const e = doc.createElement('span');
      e.className = cls;
      e.textContent = words;
      return e;
    };
    if (bare) {
      if (c && c[0] > 0) span.insertBefore(mark('diff-cut', '… '), span.firstChild);
      if (c && c[1] > 0) span.appendChild(mark('diff-cut diff-cut-end', endWords(c)));
      return;
    }
    const spoken = !!(doc.body && doc.body.classList && doc.body.classList.contains('vscode-using-screen-reader'));
    const { skip, hang, padded } = indentOf(row, shared, { whole, changedAt: changedAtOf(span), spoken });
    span.style.setProperty('--hang', String(hang));
    if (skip > 0) {
      clip(span, skip, text.length);
      span.insertBefore(mark('diff-indent', text.slice(0, skip)), span.firstChild);
    }
    if (padded) span.className = `${span.className} diff-padded`.trim();
    if (!c) return;
    if (c[0] > 0) span.insertBefore(mark('diff-cut', '… '), span.firstChild);
    if (c[1] > 0) span.appendChild(mark('diff-cut diff-cut-end', endWords(c)));
  }

  /* What paints the lines `rows` a row shows (media/chat.js drawChange's painter): `painter`'s colours, if any, then each
     line dressed, the indent they share taken once from them; `whole` whether they are a whole file's; `bare` dresses
     only the cut lines, with their words (dress). */
  function painterOf(doc, rows, painter, whole = false, bare = false) {
    return (given) => {
      const paint = painter ? painter(given) : null;
      const shared = bare ? '' : sharedIndent(rows);
      return (i, span) => {
        if (paint) paint(i, span);
        dress(doc, span, rows[i], shared, whole, bare);
      };
    };
  }

  return { LIMIT, LONG, KEEP, AROUND, WORD, HANG, LONG_WORD, WORD_REACH, capped, cut, cutTo, endWords, hangOf, sharedIndent, indentOf, changedAtOf, clip, dress, painterOf };
}));
