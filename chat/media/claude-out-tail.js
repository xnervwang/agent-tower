// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long output of a command that does not only list what it found (claude-out-lines.js listsOnly), on a Claude Code
 * page, as the Claude Code panel's new look folds it (claude-out-tail.css):
 *
 * - Its lines are its text without the blank lines it starts with and the spaces it ends with. Its last TAIL lines are
 *   its tail, from where that starts on past any blank line; the HEAD lines before them, the blank lines at their end
 *   left to the middle, are its head; the lines between, when there are any, fold behind a row between head and tail
 *   ("N more lines", a line across, Open in editor at the right; foldOf). An output whose tail would start in its
 *   first LEAST lines, or whose head would reach its tail, is not folded.
 * - Folded, the head's and the tail's lines keep one row each, cut short at the box's edge; the last line wraps, two
 *   rows at most, unless the last two lines are laid out in columns (claude-out-lines.js wrapsFrom).
 * - The row's button shows STEP lines of the middle, from its top, then 3 STEP, 7 STEP... in all, a line counted in the
 *   rows it takes at the box's width (a line far longer than the box's width counts as part of a row: shownOf); once
 *   no more than LEAST are left it shows them all. Unfolded, every line wraps; Show less at the box's top right and
 *   beside the count (under the lines once all show) folds the output again.
 * - An output that is not folded, once its Show more is pressed (chat.js), has Show less and Open in editor under it.
 *
 * Its functions but show and clear have no DOM, so the tests can require it. The page loads it as
 * window.ClaudeOutTail after claude-out-lines.js, whose shapes of a line it uses.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./claude-out-lines.js'));
  else root.ClaudeOutTail = factory(root.ClaudeOutLines);
}(typeof self !== 'undefined' ? self : this, (OL) => {
  /* The lines of the tail and of the head; an output whose tail would start within LEAST lines is not folded, and
     once no more than LEAST of the middle are left the button shows them all. */
  const TAIL = 5;
  const HEAD = 3;
  const LEAST = 3;
  /* The lines the button shows the first time, then 3 STEP, 7 STEP... in all. */
  const STEP = 40;
  /* A character's width in ems, and the columns a box's width is taken to hold fewer than it measures. */
  const CHAR_EM = 0.6;
  const SPARE_COLUMNS = 2;
  /* A line longer than WIDE_ROWS rows of the box counts among those that share the rows a press shows, SHARERS of
     them at most. */
  const WIDE_ROWS = 10;
  const SHARERS = 4;
  const SHOW_LESS = 'Show less';

  /* The lines of output `text` as the panel takes them: without the blank lines it starts with and the spaces it ends
     with. */
  const linesOf = (text) => String(text || '').replace(/^(?:[ \t]*\n)+/, '').trimEnd().split('\n');
  const blank = (l) => l != null && l.trim() === '';

  /* Where the last `count` lines of `lines` start, past any blank line there; 0 when that is within LEAST lines. */
  function lastFrom(lines, count) {
    let at = Math.max(0, lines.length - count);
    if (at <= LEAST) return 0;
    while (blank(lines[at])) at++;
    return at;
  }

  /*
   * How output `text` folds: { lines, head, tail } with lines head to tail (not in it) the middle that folds, or null
   * when none does.
   */
  function foldOf(text) {
    const lines = linesOf(text);
    let tail = lastFrom(lines, TAIL);
    if (tail <= LEAST) tail = 0;
    const head = tail - lastFrom(lines.slice(0, tail).reverse(), HEAD);
    return head > 0 && tail > head ? { lines, head, tail } : null;
  }

  /* The columns a line of a box whose text is `width` pixels wide holds at text `fontSize` pixels high. */
  function columnsOf(width, fontSize) {
    const x = width / ((fontSize || 13) * CHAR_EM) - SPARE_COLUMNS;
    return x > 1 ? Math.floor(x) : STEP;
  }
  /* How many of all `lines` share the rows a press shows, at `columns` a row. */
  function sharersOf(lines, columns) {
    return Math.min(lines.filter((l) => l.length > WIDE_ROWS * columns).length || 1, SHARERS);
  }
  /* The rows `presses` pressings of the button show in all. */
  const rowsOf = (presses) => STEP * (2 ** presses - 1);
  /* How many of the middle's lines `middle`, from its top, `presses` pressings show at `columns` a row, `sharers` of
     all the lines sharing; all of them once no more than LEAST are left. */
  function shownOf(middle, presses, columns, sharers) {
    let n = 0;
    for (let rows = presses > 0 ? rowsOf(presses) : 0; rows > 0 && n < middle.length; n++) {
      rows -= Math.min(Math.ceil(middle[n].length / columns) || 1, rowsOf(1) / sharers);
    }
    return n > 0 && middle.length - n <= LEAST ? middle.length : n;
  }

  /* The index of the first line of `lines` that wraps while the output is folded: the last line's, or none
     (lines.length) when the last two are laid out in columns (claude-out-lines.js wrapsFrom). */
  function wrapsFromOf(lines) {
    const from = OL.wrapsFrom('', lines, false);
    return from === 0 ? lines.length - 1 : from;
  }

  /* ---------- the page ---------- */

  const make = (doc, tag, cls, text) => {
    const e = doc.createElement(tag);
    e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  /* Box `pre` filled with `lines`, one block each: kept on a row, or from line `wrapsFrom` on (index into all the
     output's lines, `at` that of the first of these) wrapping, cut to two rows after kept lines when `clamp`, and a
     line longer than `most` rows of `columns` cut to `most` rows (out-rows, --rows). A line break after each but the
     last, so that a copy has the lines. */
  function fill(pre, lines, at, wrapsFrom, clamp, most = 0, columns = STEP) {
    const doc = pre.ownerDocument;
    pre.replaceChildren(...lines.map((line, i) => {
      const wraps = at + i >= wrapsFrom;
      const capped = wraps && !clamp && most > 0 && line.length > most * columns;
      const span = make(doc, 'span', wraps ? `out-line out-wraps${clamp ? ' out-clamp' : ''}${capped ? ' out-rows' : ''}` : 'out-line');
      const hang = wraps ? OL.hang(line) : 2;
      if (hang !== 2) span.style.setProperty('--hang', `${hang}ch`);
      if (capped) span.style.setProperty('--rows', String(most));
      span.textContent = i < lines.length - 1 ? `${line}\n` : line;
      return span;
    }));
  }
  /* The parts of the box of `entry` this module adds: the tail's own box after the row under the head, Show less at
     the top right, and Show less beside the count. `redraw` draws the output again. */
  function partsOf(entry, redraw) {
    if (entry.outTailParts) { entry.outTailParts.redraw = redraw; return entry.outTailParts; }
    const doc = entry.outPre.ownerDocument;
    const parts = { redraw };
    parts.tail = make(doc, 'pre', 'out-tail');
    parts.tail.hidden = true;
    entry.outMore.parentElement.after(parts.tail);
    const less = (cls) => {
      const b = make(doc, 'button', cls, SHOW_LESS);
      b.type = 'button';
      b.hidden = true;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const keyboard = e.detail === 0;
        entry.outPresses = 0;
        entry.outAll = false;
        parts.redraw();
        if (keyboard && !entry.outMore.hidden) entry.outMore.focus({ preventScroll: true });
      });
      return b;
    };
    parts.top = less('out-less out-less-top');
    parts.beside = less('out-less out-less-beside');
    entry.outMore.after(parts.beside);
    entry.outTailParts = parts;
    return parts;
  }
  /* The box of `entry` back to its own layout: no tail box, no Show less, its foot not the row between head and tail. */
  function clear(entry) {
    const parts = entry.outTailParts;
    if (!parts) return;
    parts.tail.hidden = true;
    parts.tail.replaceChildren();
    parts.top.hidden = true;
    parts.top.remove();
    parts.beside.hidden = true;
    entry.outMore.parentElement.classList.remove('out-fold', 'out-folded');
    entry.outPre.classList.remove('out-head');
    entry.outBox.classList.remove('out-tailed', 'out-unfolded');
    entry.outTailKey = '';
  }

  /*
   * Draws `text`, the output of `command` (one that does not only list), in the box of `entry` (its outPre, outBox,
   * outMore and outOpen), as the panel folds it, `redraw` drawing it again: folded behind the row between its head and
   * tail, or as much of its middle as the presses of that row's button show (`entry.outPresses`); true when it folds,
   * else false with nothing drawn, for the page to draw it as a whole, after which footOf gives its foot.
   */
  function show(entry, text, command, redraw) {
    const fold = foldOf(text);
    if (!fold) { clear(entry); return false; }
    const parts = partsOf(entry, redraw);
    const { lines, head, tail } = fold;
    const presses = entry.outPresses > 0 ? entry.outPresses : 0;
    const middle = lines.slice(head, tail);
    const cs = entry.outPre.ownerDocument.defaultView.getComputedStyle(entry.outPre);
    const inner = entry.outPre.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    if (presses && !entry.outColumns) entry.outColumns = columnsOf(inner, parseFloat(cs.fontSize));
    const columns = entry.outColumns || STEP;
    const shown = presses ? shownOf(middle, presses, columns, sharersOf(lines, columns)) : 0;
    const left = middle.length - shown;
    const foot = entry.outMore.parentElement;
    /* Drawn again only when what it shows changes. */
    const key = `${presses}\u0000${columns}\u0000${text}`;
    if (entry.outTailKey === key && entry.outBox.classList.contains('out-tailed')) return true;
    entry.outTailKey = key;
    OL.clear(entry);
    entry.outShown = null;
    entry.outBox.classList.add('out-lined', 'out-tailed');
    if (!presses) {
      /* Folded: the head kept, the row, the tail kept and its last line wrapping. */
      fill(entry.outPre, lines.slice(0, head), 0, Infinity, false);
      fill(parts.tail, lines.slice(tail), tail, wrapsFromOf(lines), true);
    } else {
      /* Unfolded: every line wrapping, one longer than the rows shown cut to them, Show less at the top right. */
      const most = Math.ceil(rowsOf(presses) / sharersOf(lines, columns));
      fill(entry.outPre, lines.slice(0, left ? head + shown : lines.length), 0, 0, false, most, columns);
      fill(parts.tail, left ? lines.slice(tail) : [], 0, 0, false, most, columns);
      entry.outPre.prepend(parts.top);
    }
    parts.top.hidden = !presses;
    parts.tail.hidden = !!presses && !left;
    foot.classList.toggle('out-fold', !!left || !presses);
    foot.classList.toggle('out-folded', !presses);
    entry.outPre.classList.toggle('out-head', !!left || !presses);
    entry.outMore.hidden = !(left || !presses);
    const count = presses ? left : middle.length;
    if (!entry.outMore.hidden) {
      const words = `${count.toLocaleString('en-US')} more ${count === 1 ? 'line' : 'lines'}`;
      if (entry.outMore.textContent !== words) entry.outMore.textContent = words;
      entry.outMore.title = '';
    }
    parts.beside.hidden = !presses;
    entry.outOpen.hidden = false;
    return true;
  }
  /* Presses the button of a folded output of `entry`: true when it is one this module draws, whose presses it counts. */
  function press(entry) {
    if (!entry.outTailParts || !entry.outBox.classList.contains('out-tailed')) return false;
    entry.outPresses = (entry.outPresses > 0 ? entry.outPresses : 0) + 1;
    if (entry.outPresses === 1) entry.outColumns = 0;
    return true;
  }
  /* Under an output drawn whole once its Show more was pressed (`entry.outAll`): Show less and Open in editor; true
     when it set them. */
  function footOf(entry, redraw) {
    if (!entry.outAll) return false;
    const parts = partsOf(entry, redraw);
    entry.outBox.classList.add('out-unfolded');
    entry.outMore.hidden = true;
    parts.beside.hidden = false;
    entry.outOpen.hidden = false;
    return true;
  }

  return { TAIL, HEAD, LEAST, STEP, CHAR_EM, SPARE_COLUMNS, WIDE_ROWS, SHARERS, SHOW_LESS, linesOf, lastFrom, foldOf, columnsOf, sharersOf, rowsOf, shownOf, wrapsFromOf, show, clear, press, footOf };
}));
