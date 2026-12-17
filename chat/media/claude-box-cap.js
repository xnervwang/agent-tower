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
 * - A card with no change in a box but a box of its input's fields (claude-input-box.js) holds that box the same way,
 *   its lines its one-row fields and each line of a field of rows of its own: the row under it once a line reaches under
 *   it, and when its last field is a string of lines of its own, "End of text" at the row's right with the end of that
 *   string under the button, as a command's row has its end (claude-command-cap.js endLines).
 *
 * The long lines of a file's change on Claude Code's card (lines; media/chat.js calls it for each file card it fills,
 * after the change is drawn): a removed line of more than CUT_OVER characters that has a line across from it is cut to
 * CUT_TO of them as a call's row cuts its long lines (claude-line-cut.js cutTo), with "… N more characters" after it,
 * and a note over the box says "Long lines are cut here." with Open in editor, which opens the call's own change as
 * text (proposedText), as the panel's new look in VS Code does. While no line is cut yet, the change has at
 * most LONG lines and all of them, wrapped at the width the panel reckons for the view, fit in a box of FIT.box of the
 * chat's lines and in the card's room (fits), none is cut and the box holds up to FIT.box lines (`data-preview`), as
 * the panel's new look does; that is worked out again as the window's size changes. Every line of the change is laid
 * out as a call's row lays out its lines (claude-line-cut.js dress): the rows it wraps onto 2 columns past its indent,
 * the indent the lines share taking no room.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./claude-command-cap.js'), require('./claude-line-cut.js'), require('./claude-card-diff.js'));
  } else root.ClaudeBoxCap = factory(root.ClaudeCommandCap, root.ClaudeLineCut, root.ClaudeCardDiff);
}(typeof self !== 'undefined' ? self : this, (C, LC, CD) => {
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

  /* ---------- a file's long lines on the card ---------- */

  /* A removed line longer than CUT_OVER characters, with a line across from it, is cut to CUT_TO of them. */
  const CUT_OVER = 200;
  const CUT_TO = 120;
  /*
   * When the lines all fit, as the panel reckons it: wrapped at the characters a row of the code holds in the view's
   * width less `side`, the column's width (1280px, its widest) less `column`, `widest` at most, each line that is added
   * or removed taking its wrapped rows and any other row one, every row 1.5 of the code's size high, `pad` more, they fit
   * in the box of `box` of the chat's lines or 40% of the view when that is less and `spare` lines more, and in the
   * larger of `share` of the view and `least` lines less the card's `other` lines; the view `tall` lines high at least.
   * The code's size is the size the user chose for it, else `code` of the chat's.
   */
  const FIT = Object.freeze({ box: 20, spare: 1.85, share: 0.7, least: 36, other: 19, tall: 600 / 13, pad: 14, side: 60, column: 1280 - 28,
    widest: 932, room: 98, em: 0.6, code: 0.85 });
  /* Characters of the scripts that take two columns. */
  const WIDE_CHARS = /[\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\uff00-\uff60]/g;
  const isLine = (r) => !!r && (r.k === '+' || r.k === '-' || r.k === ' ');
  const textOf = (r) => String(r && r.t != null ? r.t : '');
  const pairsOf = (rows) => (CD && typeof CD.partners === 'function' ? CD.partners(rows) : new Map());
  /* Whether row `i` of `rows` (pairs `pair`, partners') is a removed line long enough to be cut. */
  const cuttable = (rows, pair, i) => !!rows[i] && rows[i].k === '-' && pair.has(i) && textOf(rows[i]).length > CUT_OVER;

  /* `rows` ({ k, t }) with each removed line longer than CUT_OVER characters that has a line across from it cut to
     CUT_TO as claude-line-cut.js cutTo cuts against that line: { rows, shortened }, `rows` a copy with those lines copied
     and their `cut` set, or `rows` itself when none is cut. */
  function cutRemoved(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const pair = pairsOf(list);
    const cut = new Map();
    list.forEach((r, i) => {
      if (!cuttable(list, pair, i) || !LC) return;
      const copy = { ...r };
      LC.cutTo([copy], () => list[pair.get(i)], CUT_TO);
      if (copy.cut) cut.set(i, copy);
    });
    if (!cut.size) return { rows: list, shortened: false };
    return { rows: list.map((r, i) => cut.get(i) || r), shortened: true };
  }

  /* Whether the lines `rows` all fit on the card uncut, in a view of measures `m` ({ width, height, chat, code }: the
     view's size, the chat's font size and the size chosen for the code, 0 for none), as the panel works it out (FIT):
     only for a change that has a line cutRemoved would cut, no line cut yet and LONG lines at most. */
  function fits(rows, m) {
    const list = Array.isArray(rows) ? rows : [];
    const pair = pairsOf(list);
    if (!list.some((r, i) => cuttable(list, pair, i)) || list.some((r) => r && r.cut) || list.filter(isLine).length > LONG) return false;
    const chat = m && m.chat > 0 ? m.chat : 13;
    const code = m && m.code > 0 ? m.code : chat * FIT.code;
    const width = Math.min((m && m.width) - FIT.side, FIT.column, FIT.widest);
    const per = Math.max((width - FIT.room) / (code * FIT.em), 1);
    const rowsOf = (r) => (isLine(r) && r.k !== ' ' ? Math.ceil((textOf(r).replace(WIDE_CHARS, '..').length || 1) / per) : 1);
    const wrapped = list.reduce((n, r) => n + rowsOf(r), 0);
    const view = (m && m.height) || 0;
    const room = Math.min(Math.min(view * 0.4, FIT.box * chat) + FIT.spare * chat, Math.max(view * FIT.share, FIT.least * chat) - FIT.other * chat);
    return view >= FIT.tall * chat && wrapped * 1.5 * code + FIT.pad <= room;
  }

  /* How the card shows change `change`'s lines in a view of measures `m` (fits'): { rows, shortened, fit }, `fit` whether
     they all fit uncut, else `rows` those of cutRemoved. */
  function cardLines(change, m) {
    const rows = change && Array.isArray(change.rows) ? change.rows : [];
    const fit = fits(rows, m);
    return fit ? { rows, shortened: false, fit } : { ...cutRemoved(rows), fit };
  }

  /* ---------- the page ---------- */

  const held = new WeakMap();
  const overflows = (e) => e.scrollHeight - e.clientHeight > 1;
  const winOf = (s) => s.doc.defaultView;
  const chatSize = (s) => parseFloat(winOf(s).getComputedStyle(s.doc.body).getPropertyValue('--vscode-chat-font-size')) || 13;
  /* The box of a request's fields (claude-input-box.js): its lines are its one-row fields and each line of a field of
     rows of its own, in its own line height. */
  const INPUT_LINES = ':scope > .cc-inputs-list > .cc-input-row, :scope > .cc-inputs-list > .cc-input-rows .cc-input-line';
  const END_WORDS = 'End of text';
  const lineOf = (s) => (s.inputs ? parseFloat(winOf(s).getComputedStyle(s.box).lineHeight) || chatSize(s) * 0.9 * BOX_LINE : chatSize(s) * BOX_FONT * BOX_LINE);
  const linesOf = (s) => Array.from(s.box.querySelectorAll(s.inputs ? INPUT_LINES : ':scope > .diff-rows > [data-line]'));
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
    const cs = s.inputs ? winOf(s).getComputedStyle(s.box) : null;
    const pad = cs ? [parseFloat(cs.paddingTop) || 0, parseFloat(cs.paddingBottom) || 0] : [0, 0];
    const st = C.rowState({ box, area, lines, line, edge: s.box.clientTop, pad,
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
    if (s.inputs) drawEnd(s);
  }
  /* A box of fields whose last is a value of lines of its own: "End of text" at the row's right and under it the end
     of that value, cut as a command's end is (claude-command-cap.js endLines), in that row's look (claude-command-cap.css
     .cmd-end). */
  function drawEnd(s) {
    const text = typeof s.endText === 'string' ? s.endText : null;
    s.label.hidden = text === null;
    const width = text === null ? 0 : C.endWidth(s.box.offsetWidth, parseFloat(winOf(s).getComputedStyle(s.box).fontSize) || 13);
    const key = `${width}\n${text}`;
    if (s.endKey === key) return;
    s.endKey = key;
    for (const e of s.ends) e.remove();
    const pieces = text === null ? [] : C.endLines(text, width);
    s.ends = pieces.map((p, i) => {
      const line = s.doc.createElement('div');
      line.className = 'cmd-end';
      line.setAttribute('aria-hidden', 'true');
      const words = s.doc.createElement('span');
      if (pieces.length === 3 && i === 1) words.className = 'cmd-end-count';
      const cut = p.startsWith(C.END_CUT);
      words.append(...(cut ? [C.END_CUT] : []), ...C.endWords(cut ? p.slice(C.END_CUT.length) : p).map((r) => {
        if (!r.word) return r.text;
        const w = s.doc.createElement('span');
        w.className = 'cmd-word';
        w.textContent = r.text;
        return w;
      }));
      line.append(words);
      return line;
    });
    s.fadeEl.before(...s.ends);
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

  function holdBox(s, box, inputs) {
    const el = (tag, cls) => { const e = s.doc.createElement(tag); e.className = cls; return e; };
    s.box = box;
    s.inputs = !!inputs;
    s.list = null;
    s.shown = false;
    s.state = null;
    s.shape = '';
    s.row = el('div', s.inputs ? 'box-row cc-inputs-row' : 'box-row');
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
    s.ends = [];
    s.endKey = '';
    if (s.inputs) {
      s.label = el('span', 'cmd-end-label');
      s.label.setAttribute('aria-hidden', 'true');
      s.label.textContent = END_WORDS;
      s.label.hidden = true;
      s.fadeEl.before(s.label);
    }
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
    s.inputs = false;
    s.ends = [];
    s.endKey = '';
  }
  function start(card, doc) {
    const s = { card, doc, box: null, list: null, view: null, shape: '', wordsKey: '', shown: false, long: false, state: null, frame: 0, anew: false, watch: null, rows: null,
      inputs: false, ends: [], endKey: '', endText: null, label: null };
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
  /* The last value of the box of request card `card`'s fields, when it is a string on rows of its own
     (claude-input-box.js endOf), whose end the row under the box shows after "End of text"; undefined for none. Given
     before the card is painted. */
  const ends = new WeakMap();
  function endOf(card, text) {
    if (!card) return;
    if (typeof text === 'string') ends.set(card, text);
    else ends.delete(card);
  }
  /*
   * Holds request card `card` (a page's document `doc`) while it waits for its answer: its view, and the change in its
   * box when it shows one, else the box of its fields (claude-input-box.js) with the same row under it once its lines
   * are over, the end of its last value (endOf) after "End of text". An answered card lets go of both.
   */
  function paint(card, doc) {
    if (!card || !doc) return;
    let s = held.get(card);
    if (card.classList.contains('settled')) { if (s) stop(s); dropLines(card); return; }
    if (!s) s = start(card, doc);
    const box = card.querySelector(':scope > .perm-diff');
    const list = box && !box.hidden ? box.querySelector(':scope > .diff-rows') : null;
    const fields = list ? null : card.querySelector(':scope > .perm-detail.cc-inputs:not([hidden])');
    const fieldList = fields ? fields.querySelector(':scope > .cc-inputs-list') : null;
    const shown = list ? box : fieldList ? fields : null;
    if (shown !== s.box) { releaseBox(s); if (shown) holdBox(s, shown, !list); }
    s.endText = s.inputs && ends.has(card) ? ends.get(card) : null;
    const words = Array.from(card.querySelectorAll('.perm-box-text, :scope > .perm-detail'), (e) => e.textContent).join('\n');
    if (words !== s.wordsKey) { s.wordsKey = words; s.shape = ''; }
    const lines = s.inputs ? fieldList : list;
    if (s.box && lines !== s.list) {
      s.list = lines;
      s.long = !s.inputs && markLines(list) > LONG;
      s.box.toggleAttribute('data-long', s.long);
      s.box.scrollTop = 0;
      soon(s, true);
    } else soon(s);
  }

  /* ---------- a file's long lines on the card, on the page ---------- */

  const lined = new WeakMap();
  /* Each line's text as the change drew it, before it was dressed, by its span. */
  const asDrawn = new WeakMap();
  const NOTE_WORDS = 'Long lines are cut here. ';
  const OPEN_WORDS = 'Open in editor';
  /* The title of the text it opens, as the panel's. */
  const PROPOSED = 'Proposed change';
  /* Lines of `text` each after `sign` and a space. */
  const signed = (sign, text) => `${sign} ${text.replaceAll('\n', `\n${sign} `)}`;
  /* A tool's input `input` (an object, or its JSON) as an object; null for none. */
  function inputOf(input) {
    if (input && typeof input === 'object') return input;
    if (typeof input !== 'string' || !input) return null;
    try { const o = JSON.parse(input); return o && typeof o === 'object' ? o : null; } catch (_) { return null; }
  }
  /* The text Open in editor opens for a request card whose call's input is `input`, as the panel builds it: an edit's
     old text, each line after "- ", over its new text, each line after "+ "; a write's text; '' for any other. */
  function proposedText(input) {
    const i = inputOf(input);
    if (!i) return '';
    if (typeof i.old_string === 'string' && typeof i.new_string === 'string') return `${signed('-', i.old_string)}\n${signed('+', i.new_string)}`;
    return typeof i.content === 'string' ? i.content : '';
  }
  function measuresOf(doc) {
    const win = doc.defaultView;
    const body = doc.body ? win.getComputedStyle(doc.body) : null;
    const px = (name) => (body ? parseFloat(body.getPropertyValue(name)) || 0 : 0);
    return { width: win.innerWidth, height: win.innerHeight, chat: px('--vscode-chat-font-size') || 13, code: px('--cc-chosen-code-size') };
  }
  /* Gives span `span` back its text as the change drew it, keeping a copy of that the first time. */
  function undress(span) {
    const was = asDrawn.get(span);
    if (!was) { asDrawn.set(span, span.cloneNode(true)); return; }
    const copy = was.cloneNode(true);
    span.replaceChildren(...Array.from(copy.childNodes));
    span.className = was.className;
    const style = was.getAttribute('style');
    if (style === null) span.removeAttribute('style'); else span.setAttribute('style', style);
  }
  /* Lays out each line of the drawn change as its call row does, its long lines cut where they are (cardLines). */
  function dressLines(st) {
    const out = cardLines(st.change, measuresOf(st.doc));
    const kids = Array.from(st.list.children);
    /* Each row drawn is a row of the change, in its order (media/chat.js drawChange). */
    const drawn = !!LC && kids.length === out.rows.length;
    st.fit = out.fit;
    st.shortened = drawn && out.shortened;
    if (drawn) {
      const shared = LC.sharedIndent(out.rows);
      const whole = st.list.classList.contains('whole-file');
      kids.forEach((row, i) => {
        const span = isLine(out.rows[i]) ? row.querySelector(':scope > .diff-text') : null;
        if (!span) return;
        undress(span);
        LC.dress(st.doc, span, out.rows[i], shared, whole);
      });
    }
    if (st.fit) st.box.setAttribute('data-preview', 'long lines');
    else st.box.removeAttribute('data-preview');
  }
  /* The note over the box while a line is cut: its words and, while the change can be opened, Open in editor. */
  function paintNote(st) {
    if (!st.shortened) { if (st.note) st.note.hidden = true; return; }
    if (!st.note) {
      st.note = st.doc.createElement('div');
      st.note.className = 'cc-file-note cc-cut-note';
      st.noteOpen = st.doc.createElement('button');
      st.noteOpen.type = 'button';
      st.noteOpen.className = 'cc-file-version cc-cut-open';
      st.noteOpen.textContent = OPEN_WORDS;
      st.noteOpen.addEventListener('click', (e) => {
        e.stopPropagation();
        const run = st.open ? st.open() : null;
        if (run) run();
      });
      st.note.append(st.doc.createTextNode(NOTE_WORDS), st.noteOpen);
    }
    if (st.note.nextElementSibling !== st.box) st.box.before(st.note);
    st.note.hidden = false;
    st.noteOpen.hidden = !(st.open && st.open());
  }
  function dropLines(card) {
    const st = lined.get(card);
    if (!st) return;
    st.doc.defaultView.removeEventListener('resize', st.onResize);
    if (st.note) st.note.remove();
    if (st.box) st.box.removeAttribute('data-preview');
    lined.delete(card);
  }
  /*
   * The long lines of change `change` on file request card `card` (a page's document `o.doc`), once the change is drawn
   * in the card's box: each line laid out and, unless all of them fit, the long removed lines cut, with the note over
   * the box; `o.open()` gives what opens the change, or null while it cannot be opened. Called with no change,
   * or for a card whose box shows none, the card lets go of them. Worked out again for a new drawing of the change and
   * as the window's size changes.
   */
  function lines(card, change, o = {}) {
    if (!card) return;
    const box = card.querySelector(':scope > .perm-diff');
    const list = change && box && !box.hidden ? box.querySelector(':scope > .diff-rows') : null;
    let st = lined.get(card);
    if (!list) { dropLines(card); return; }
    if (!st) {
      const doc = o.doc || card.ownerDocument;
      st = { card, doc, box: null, list: null, change: null, fit: false, shortened: false, note: null, noteOpen: null, open: null };
      st.onResize = () => {
        if (!st.card.isConnected) { dropLines(st.card); return; }
        if (cardLines(st.change, measuresOf(st.doc)).fit === st.fit) return;
        dressLines(st);
        paintNote(st);
      };
      doc.defaultView.addEventListener('resize', st.onResize);
      lined.set(card, st);
    }
    st.open = typeof o.open === 'function' ? o.open : null;
    const fit = cardLines(change, measuresOf(st.doc)).fit;
    if (list !== st.list || change !== st.change || box !== st.box || fit !== st.fit) {
      st.box = box;
      st.list = list;
      st.change = change;
      dressLines(st);
    }
    paintNote(st);
  }

  return { LONG, BOX_FONT, BOX_LINE, CUT_OVER, CUT_TO, FIT, OPEN_WORDS, PROPOSED, lineKind, markLines, offsetIn, cutRemoved, fits, cardLines, endOf, paint, lines, proposedText };
}));
