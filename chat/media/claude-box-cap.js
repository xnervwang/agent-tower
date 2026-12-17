// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A file's change on a Claude Code or OpenCode request card, held in its box as the Claude Code panel's new look holds
 * one, and the view of every request card (media/chat.js calls paint for each request card it fills, after
 * claude-command-cap.js has held its command; the look is media/claude-box-cap.css). The tests require this file; the
 * page loads it as window.ClaudeBoxCap after claude-command-cap.js and before chat.js.
 *
 * - A card with no command is given its view (`--view`) by the function claude-command-cap.js gives one with a command
 *   its view by (viewFor), so that the card's room and the caps of its boxes are worked out from it, again as the log
 *   gains or loses a row (watchRows), and the steps its view is under (claude-command-cap.js paintUnder).
 * - The change's box is at most 40% of the view, or 13.5 of the chat's lines when that is less (11 for a change of more
 *   than LONG lines, `data-long`), and 1.85 lines more while its lines fit; once they do not (`data-full`), the box
 *   scrolls without the 1.85 lines, and a row under it says how many lines are below or above it, its button paging the
 *   box down and back to its top and Down and Up on it scrolling by a line (claude-command-cap.js rowState, rowWords,
 *   pageStep, lineStep). The row stays until the card is laid out again.
 * - The box takes the focus once it has its row or the change is long, and Down and Up there scroll it by a line too.
 * - The card's other words (an address, a query, a host, its detail) are at most 40% of the view and 1.85 lines more,
 *   and once they are over that, held to the 40% (`data-full`) and scrolling.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./claude-command-cap.js'));
  else root.ClaudeBoxCap = factory(root.ClaudeCommandCap);
}(typeof self !== 'undefined' ? self : this, (C) => {
  /* A change of more lines than this is long: its box holds fewer of them. */
  const LONG = 9;
  /* The box's own line, which its steps are reckoned in: 1.5 of .99 of the chat's size, as the panel's box has it. */
  const BOX_FONT = 0.99;
  const BOX_LINE = 1.5;
  const KINDS = { 'd-add': 'add', 'd-del': 'del', 'd-ctx': 'same' };

  /* What row `row` of a change is to the box ('add', 'del', 'same'), '' for a row that is not one of its lines. */
  function lineKind(row) {
    for (const [cls, kind] of Object.entries(KINDS)) if (row.classList.contains(cls)) return kind;
    return '';
  }
  /* Marks the lines of rows `list` (the change's .diff-rows) with data-line and gives how many there are. */
  function markLines(list) {
    let n = 0;
    for (const row of list ? list.children : []) {
      const kind = lineKind(row);
      if (kind) { row.dataset.line = kind; n++; } else delete row.dataset.line;
    }
    return n;
  }
  /* How far into its line point `y` is, of lines `lines` (elements), and that line's height: [offset, line], from the
     line's top inside its padding, as the panel reckons it for an element. */
  function offsetIn(lines, y, win) {
    const at = lines[C.firstAt(lines, y, 'bottom')];
    if (!at) return [0, 0];
    const cs = win.getComputedStyle(at);
    const line = parseFloat(cs.lineHeight) || 0;
    const top = at.getBoundingClientRect().top + (parseFloat(cs.paddingTop) || 0);
    return [line > 0 ? Math.max(0, y - top) % line : 0, line];
  }
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  /* ---------- the page ---------- */

  const held = new WeakMap();
  const overflows = (e) => e.scrollHeight - e.clientHeight > 1;
  const winOf = (s) => s.doc.defaultView;
  const chatSize = (s) => parseFloat(winOf(s).getComputedStyle(s.doc.body).getPropertyValue('--vscode-chat-font-size')) || 13;
  const lineOf = (s) => chatSize(s) * BOX_FONT * BOX_LINE;
  const linesOf = (s) => Array.from(s.box.querySelectorAll(':scope > .diff-rows > [data-line]'));
  function areaOf(s) {
    const r = s.card.getBoundingClientRect();
    const top = r.top + s.card.clientTop;
    return { top, bottom: top + s.card.clientHeight };
  }
  function measures(s) {
    const box = s.box.getBoundingClientRect();
    const area = areaOf(s);
    const lines = linesOf(s);
    const line = lineOf(s);
    const st = C.rowState({ box, area, lines, line, edge: s.box.clientTop, pad: [0, 0],
      scroll: { top: s.box.scrollTop, height: s.box.scrollHeight, client: s.box.clientHeight } });
    /* A line cut at the top is reckoned in its own line height, from inside its padding. */
    const top = Math.max(box.top, area.top);
    const bottom = Math.min(box.bottom, area.bottom);
    const [into, whole] = st.above > 0 && top === box.top && bottom - top > 1.5 * line ? offsetIn(lines, top + s.box.clientTop, winOf(s)) : [0, 0];
    return { ...st, left: Math.round(whole - into), fade: clamp(Math.round((into / (whole || 1) - 0.2) * 100) / 10, 0, 1) };
  }
  const viewNow = (s) => C.viewFor(s.doc, s.card);
  const hasCommand = (s) => !!s.card.querySelector(':scope > .perm-what.mono:not([hidden])');
  /* The card's other words: each held to the 40% once its words are over the 40% and 1.85 lines. */
  function holdWords(s) {
    for (const e of s.card.querySelectorAll('.perm-box-text, :scope > .perm-detail')) {
      e.removeAttribute('data-full');
      if (overflows(e)) e.setAttribute('data-full', '');
    }
  }
  /* The box takes the focus while it has its row or its change is long. */
  function paintFocus(s) {
    if (s.shown || s.long) s.box.tabIndex = 0;
    else s.box.removeAttribute('tabindex');
  }
  function unheld(s) {
    s.box.removeAttribute('data-full');
    s.shown = false;
    s.state = null;
    s.row.hidden = true;
  }
  function paintRow(s, st) {
    const w = C.rowWords(st);
    s.row.hidden = false;
    s.row.toggleAttribute('data-below', st.below > 0);
    s.row.style.setProperty('--in-view', `${st.inView}px`);
    if (s.words.textContent !== w.words) s.words.textContent = w.words;
    if (w.label) s.more.setAttribute('aria-label', w.label); else s.more.removeAttribute('aria-label');
    if (w.disabled) s.more.setAttribute('aria-disabled', 'true'); else s.more.removeAttribute('aria-disabled');
    s.arrow.className = w.arrow ? `box-more-arrow codicon codicon-arrow-${w.arrow}` : 'box-more-arrow';
    s.arrow.hidden = !w.arrow;
    s.fadeEl.hidden = !(st.left > 0 || st.fade > 0);
    s.fadeEl.style.setProperty('--left', `${st.left}px`);
    s.fadeEl.style.opacity = String(st.fade);
  }
  /* Holds the box once its lines are over, and shows the row once a line reaches under the box. */
  function update(s) {
    if (!s.box || !s.box.isConnected) return;
    if (overflows(s.box)) s.box.setAttribute('data-full', '');
    const st = measures(s);
    if (!s.shown && st.below === 0) { s.row.hidden = true; paintFocus(s); return; }
    s.shown = true;
    s.state = st;
    paintRow(s, st);
    paintFocus(s);
  }
  /* Lays the card out for its view: for a new change, and once the view, the card's width or its text size changes while
     the box and the card are at their tops, the row away unless the focus is on the card. */
  function measure(s, anew) {
    if (!s.card.isConnected) { s.anew = s.anew || anew; return; }
    const view = viewNow(s);
    if (!hasCommand(s) && view !== s.view) { s.view = view; s.card.style.setProperty('--view', `${view}px`); }
    const shape = `${view} ${s.card.offsetWidth} ${chatSize(s)}`;
    const moved = shape !== s.shape;
    s.shape = shape;
    if (anew || moved) {
      if (!hasCommand(s)) C.paintUnder(s.card, view, s.doc);
      holdWords(s);
    }
    if (!s.box) { C.markLast(s.card); return; }
    if (anew || moved) {
      const still = s.box.scrollTop === 0 && s.card.scrollTop === 0;
      if (anew || (still && !s.card.contains(s.doc.activeElement))) unheld(s);
    }
    update(s);
    C.markLast(s.card);
  }
  function soon(s, anew) {
    s.anew = s.anew || !!anew;
    if (s.frame) return;
    const win = winOf(s);
    const run = () => { s.frame = 0; const a = s.anew; s.anew = false; measure(s, a); };
    s.frame = win.requestAnimationFrame ? win.requestAnimationFrame(run) : win.setTimeout(run, 0);
  }

  /* Scrolls the box by `by`, or the card while the row covers the box's end. */
  function scrollBy(s, by) {
    const covered = s.row.hidden ? 0 : s.box.getBoundingClientRect().bottom - s.row.getBoundingClientRect().top;
    if (covered > 2) s.card.scrollTop += Math.min(by, covered);
    else s.box.scrollTop += by;
  }
  function pageDown(s) {
    const line = lineOf(s);
    const lines = linesOf(s);
    const top = Math.max(s.box.getBoundingClientRect().top, areaOf(s).top);
    const over = s.row.getBoundingClientRect().top - top;
    scrollBy(s, C.pageStep(over, line, (step) => offsetIn(lines, top + s.box.clientTop + step, winOf(s))[0]));
  }
  /* Down or Up: the rest of the line the row cuts, or of the line over the box's top, a line at most. */
  function lineKey(s, down) {
    const was = s.box.scrollTop + s.card.scrollTop;
    const line = lineOf(s);
    const lines = linesOf(s);
    const b = s.box.getBoundingClientRect();
    const top = Math.max(b.top, areaOf(s).top);
    const bottom = Math.min(b.bottom, s.row.hidden ? b.bottom : s.row.getBoundingClientRect().top);
    if (down) {
      const cut = lines[C.firstAt(lines, bottom + 1, 'bottom')];
      scrollBy(s, C.lineStep(cut ? cut.getBoundingClientRect().bottom - bottom : null, line));
    } else {
      const over = lines[C.firstAt(lines, top - 1, 'top') - 1];
      const by = C.lineStep(over ? top - over.getBoundingClientRect().top : null, line);
      if (s.box.scrollTop > 0) s.box.scrollTop -= by;
      else s.card.scrollTop -= by;
    }
    return s.box.scrollTop + s.card.scrollTop !== was;
  }
  const arrowKey = (e) => !(e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) && (e.key === 'ArrowDown' || e.key === 'ArrowUp');

  function holdBox(s, box) {
    const el = (tag, cls) => { const e = s.doc.createElement(tag); e.className = cls; return e; };
    s.box = box;
    s.list = null;
    s.shown = false;
    s.state = null;
    s.shape = '';
    s.row = el('div', 'box-row');
    s.more = el('button', 'box-more');
    s.words = el('span', 'box-more-words');
    s.arrow = el('span', 'box-more-arrow');
    s.fadeEl = el('span', 'box-top-fade');
    s.more.type = 'button';
    s.more.dataset.moreLines = '';
    s.arrow.setAttribute('aria-hidden', 'true');
    s.fadeEl.hidden = true;
    s.more.append(s.words, s.arrow);
    s.row.append(s.more, s.fadeEl);
    s.row.hidden = true;
    box.after(s.row);
    s.more.addEventListener('click', () => {
      const st = s.state;
      if (!st || !C.rowWords(st).arrow) return;
      if (st.below > 0) pageDown(s);
      else { s.box.scrollTop = 0; s.card.scrollTop = 0; }
      update(s);
    });
    s.more.addEventListener('keydown', (e) => {
      if (arrowKey(e) && s.state && lineKey(s, e.key === 'ArrowDown')) { e.preventDefault(); update(s); }
    });
    s.onKey = (e) => {
      if (e.target !== s.box || !s.shown || !arrowKey(e)) return;
      if (lineKey(s, e.key === 'ArrowDown')) { e.preventDefault(); update(s); }
    };
    s.onScroll = () => soon(s);
    box.addEventListener('keydown', s.onKey);
    box.addEventListener('scroll', s.onScroll, { passive: true });
    if (s.watch) { s.watch.observe(box); s.watch.observe(s.row); }
  }
  function releaseWords(s) {
    for (const e of s.card.querySelectorAll('.perm-box-text[data-full], :scope > .perm-detail[data-full]')) e.removeAttribute('data-full');
  }
  function releaseBox(s) {
    const box = s.box;
    if (!box) return;
    box.removeEventListener('keydown', s.onKey);
    box.removeEventListener('scroll', s.onScroll);
    if (s.watch) { s.watch.unobserve(box); s.watch.unobserve(s.row); }
    box.removeAttribute('data-full');
    box.removeAttribute('data-long');
    box.removeAttribute('tabindex');
    s.row.remove();
    s.box = null;
    s.list = null;
  }
  function start(card, doc) {
    const s = { card, doc, box: null, list: null, view: null, shape: '', wordsKey: '', shown: false, long: false, state: null, frame: 0, anew: false, watch: null, rows: null };
    const win = doc.defaultView;
    if (typeof win.ResizeObserver === 'function') {
      s.watch = new win.ResizeObserver(() => soon(s));
      for (const e of [card, doc.getElementById('log'), doc.getElementById('bottom')]) if (e) s.watch.observe(e);
    }
    /* The log gaining or losing a row can change the view (claude-command-cap.js asksOnly). */
    s.rows = C.watchRows(doc, () => soon(s));
    s.onCardScroll = () => soon(s);
    card.addEventListener('scroll', s.onCardScroll, { passive: true });
    held.set(card, s);
    return s;
  }
  function stop(s) {
    releaseBox(s);
    releaseWords(s);
    if (s.watch) s.watch.disconnect();
    if (s.rows) s.rows.disconnect();
    s.card.removeEventListener('scroll', s.onCardScroll);
    if (s.view !== null) s.card.style.removeProperty('--view');
    C.clearUnder(s.card);
    held.delete(s.card);
  }
  /*
   * Holds request card `card` (a page's document `doc`) while it waits for its answer: its view, and the change in its
   * box when it shows one. An answered card lets go of both.
   */
  function paint(card, doc) {
    if (!card || !doc) return;
    let s = held.get(card);
    if (card.classList.contains('settled')) { if (s) stop(s); return; }
    if (!s) s = start(card, doc);
    const box = card.querySelector(':scope > .perm-diff');
    const list = box && !box.hidden ? box.querySelector(':scope > .diff-rows') : null;
    const shown = list ? box : null;
    if (shown !== s.box) { releaseBox(s); if (shown) holdBox(s, shown); }
    const words = Array.from(card.querySelectorAll('.perm-box-text, :scope > .perm-detail'), (e) => e.textContent).join('\n');
    if (words !== s.wordsKey) { s.wordsKey = words; s.shape = ''; }
    if (s.box && list !== s.list) {
      s.list = list;
      s.long = markLines(list) > LONG;
      s.box.toggleAttribute('data-long', s.long);
      s.box.scrollTop = 0;
      soon(s, true);
    } else soon(s);
  }

  return { LONG, BOX_FONT, BOX_LINE, lineKind, markLines, offsetIn, paint };
}));
