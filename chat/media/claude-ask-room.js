// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The room of a Claude Code question's card while it waits over the message box, as the Claude Code panel's new look
 * gives its card one, for the chat page (media/chat.js calls paint for the card each time it fills it; the look is
 * media/claude-ask-room.css). The tests require this file; the page loads it as window.ClaudeAskRoom after
 * claude-command-cap.js, whose view of a request card it uses, and before chat.js.
 *
 * - The card is given its view (`--view`, viewFor), as the panel works out its card's: the height of the column the
 *   card stands in (the log and the bar under it, which holds the card), and the strip over it, at most the page's, less
 *   the blocks of that bar but the card itself. Neither depends on the card's own height. From the view and the steps of it
 *   the card is under (`data-view-under`, tiersOf) the style sheet works out the card's room and the questions' room;
 *   the questions scroll in their own box while the row of headers and the main button stay where they are.
 * - A question with words besides its title (hasText) is marked `data-question-text`: its box is not held to the
 *   list's cap.
 * - The box is marked while there is more of it above (`q-more-above`) or below (`q-more-below`) what shows.
 * - Under a view of 330px a card at least 868px wide has its answers' words beside their names (`data-notes-beside`),
 *   takes its room with what the chat's lines leave unused (`data-takes-room`), and with more than one question keeps
 *   its questions' box at one height (`data-holds-height`), besideMarks.
 * - Under a view of 330px a box that scrolls takes the place of the card's hint (`data-no-hint`, quietHint), which the
 *   card leaves out while that makes the box taller.
 * - The page's body is marked while it holds a card (`cc-ask-held`, HOLDS), for the sheet to keep the page itself from
 *   scrolling: as the window shrinks, the log keeps the bar's old height as its bottom padding until the page lays the
 *   bar out again, and a scroll bar the page showed for that frame would change the width of all it holds.
 * - While answers of the question shown are cut by the box, a row under it says how many are below ("2 more options ↓"),
 *   or once none is below, how many are above ("1 more option ↑"); its button scrolls the box on to the next answer cut
 *   at its foot, or back to its top (stepOf). The row is hidden from a screen reader and a press on it keeps the focus.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./claude-command-cap.js'));
  else root.ClaudeAskRoom = factory(root.ClaudeCommandCap);
}(typeof self !== 'undefined' ? self : this, (C) => {
  /* The heights of the view under which the panel's card takes less room, highest first. */
  const TIERS = Object.freeze([600, 480, 400, 360, 330, 300]);
  /* A paragraph longer than this many characters is no title. */
  const TITLE_MOST = 240;
  /* What the box keeps above an answer it scrolls to, as its scroll padding. */
  const EDGE = 16;
  /* The least change of the view that lays the card out again. */
  const VIEW_STEP = 1.5;
  /* The card's mark while its hint is left out for its questions' box. */
  const NO_HINT = 'data-no-hint';
  /* The card's marks on a low view when it is wide (besideMarks): the view under which and the width from which. */
  const BESIDE = 'data-notes-beside';
  const TAKES = 'data-takes-room';
  const HOLDS_HEIGHT = 'data-holds-height';
  const BESIDE_VIEW = 330;
  const WIDE = 868;
  /* The answers' words, and the answers. */
  const LABELS = '.q-option > span:not(.q-num):not(.q-hint)';
  const ANSWERS = '.q-option';

  /* The steps of view `view` it is under, as the panel lists them in its card's data-view-under: each step it is under,
     and below 600, each it would be under with its text `scale` times 13px. */
  function tiersOf(view, scale = 1) {
    return TIERS.filter((t) => view < t || (t > 300 && t < 600 && view < Math.min(t * scale, 600)));
  }
  /* Whether question `words` has words besides its title, as the panel parts it: paragraphs between blank lines, the
     title the one paragraph there is, or the first that ends with a question mark, and none once that is over
     TITLE_MOST characters long. */
  function hasText(words) {
    const parts = String(words || '').trim().split(/\n\s*\n/);
    return parts.length > 1 || parts[0].length > TITLE_MOST;
  }
  /* What the row under the box says of a box whose inside starts at `top` and is `height` high, its answers' words at
     `labels` (each { top, bottom }), with the row `row` high while it shows: null for no row, while the words fit the
     box with the row's height to spare; else how many are above and below what shows. */
  function moreOf(top, height, scrollTop, labels, row) {
    const last = labels.length ? labels[labels.length - 1].bottom : top;
    const tall = last - top + scrollTop;
    if (!(tall > height + (row === undefined ? 1 : row - 1))) return null;
    return { above: labels.filter((r) => r.top < top - 1).length, below: labels.filter((r) => r.bottom > top + height + 1).length };
  }
  /* The row's words for state `st`, with the way it points: '' with nothing above or below. */
  function wordsOf(st) {
    const n = st.below > 0 ? st.below : st.above;
    return { n, words: n > 0 ? `${n} more option${n === 1 ? '' : 's'}` : '', down: st.below > 0 };
  }
  /* The scroll its button gives a box `height` high scrolled to `scrollTop`, its inside at `top`, its answers at
     `answers` (each { top, bottom }), with `below` of them under what shows: on to the first answer cut at its foot,
     EDGE under the box's top, or by the box's height less twice EDGE when that answer is that near; back to the top
     with none below. */
  function stepOf(top, height, scrollTop, answers, below) {
    if (!(below > 0)) return 0;
    const cut = answers.find((r) => r.bottom > top + height + 1);
    const by = (cut ? cut.top : top) - top - EDGE;
    return scrollTop + (by > EDGE ? by : height - 2 * EDGE);
  }

  /* The view of card `card` on page `doc`: the log's and the bar's under it heights and the strip over them, at most the
     page's, less the blocks of the bar and the button to the latest message (claude-command-cap.js viewOf, underOf,
     jumpOf), the card's own room in the bar, margins and all, and the figure over it not among them. */
  function viewFor(card, doc) {
    const win = doc.defaultView;
    const log = doc.getElementById('log');
    const bar = doc.getElementById('bottom');
    const page = Math.max(win.innerHeight, (doc.body && doc.body.offsetHeight) || 0);
    const jump = C.asksOnly(log) ? 0 : C.jumpOf(doc.getElementById('toBottom'), win);
    const cs = win.getComputedStyle(card);
    const own = card.isConnected ? (card.offsetHeight || 0) + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0) : 0;
    /* Nor the figure on the card's top edge, right before it (claude-perch.js), which the panel leaves out too. */
    const perch = card.previousElementSibling;
    const lift = perch && perch.classList && perch.classList.contains('cc-perch') ? perch.offsetHeight || 0 : 0;
    const column = (log ? log.clientHeight : win.innerHeight) + (bar ? bar.offsetHeight || 0 : 0);
    return C.viewOf(column, page, Math.max(0, C.underOf(bar, win) + jump - own - lift));
  }

  const held = new WeakMap();
  /* The page's body is marked while it holds a card (HOLDS, claude-ask-room.css), with the number of cards it holds. */
  const HOLDS = 'cc-ask-held';
  const holding = new WeakMap();
  function hold(doc, by) {
    const n = Math.max(0, (holding.get(doc) || 0) + by);
    holding.set(doc, n);
    if (doc.body && doc.body.classList) doc.body.classList.toggle(HOLDS, n > 0);
  }
  const rectOf = (e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; };
  function shownField(s) {
    for (const f of s.form.querySelectorAll('.q-field')) if (!f.hidden) return f;
    return null;
  }
  /* The box's marks for more of it above and below what shows. */
  function paintEdges(s) {
    const { scrollTop, scrollHeight, clientHeight } = s.form;
    s.form.classList.toggle('q-more-above', scrollTop > 0);
    s.form.classList.toggle('q-more-below', scrollTop + clientHeight < scrollHeight - 1);
  }
  function makeRow(s) {
    const doc = s.doc;
    const row = doc.createElement('div');
    row.className = 'q-more-options';
    row.setAttribute('aria-hidden', 'true');
    row.dataset.moreOptions = '';
    row.addEventListener('mousedown', (e) => { if (e.button === 0) e.preventDefault(); });
    row.addEventListener('click', (e) => {
      if (!e.target.closest || !e.target.closest('.q-more-step')) return;
      const box = s.form;
      const top = box.getBoundingClientRect().top + box.clientTop;
      const field = shownField(s);
      const answers = field ? Array.from(field.querySelectorAll(ANSWERS), rectOf) : [];
      box.scrollTop = stepOf(top, box.clientHeight, box.scrollTop, answers, s.state ? s.state.below : 0);
    });
    return row;
  }
  /* The row under the box for state `st` (moreOf), made the first time it is wanted and taken away while it is not. */
  function paintRow(s, st) {
    if (!st) {
      if (s.row && s.row.parentNode) { s.row.remove(); soon(s); }
      s.card.removeAttribute('data-more-row');
      s.state = null;
      return;
    }
    const first = !s.row || !s.row.parentNode;
    if (!s.row) s.row = makeRow(s);
    /* The row coming or going changes the box's height by its own: the box is measured again once it has. */
    if (first) { s.form.after(s.row); s.card.setAttribute('data-more-row', ''); soon(s); }
    const said = wordsOf(st);
    const key = `${said.n} ${said.down}`;
    if (key !== s.said) {
      s.said = key;
      s.row.replaceChildren();
      if (said.n > 0) {
        const step = s.doc.createElement('span');
        step.className = 'q-more-step';
        step.append(said.words);
        const mark = s.doc.createElement('span');
        mark.className = `codicon codicon-${said.down ? 'arrow-down' : 'arrow-up'}`;
        step.append(mark);
        s.row.append(step);
      }
    }
    s.state = st;
    /* The row coming takes its height from the box: a box scrolled down keeps what showed at its foot, as the
       panel's does. */
    if (first && s.form.scrollTop > 0) s.form.scrollTop += s.row.offsetHeight;
  }
  function paintMore(s) {
    const box = s.form;
    if (!box.clientHeight) return;
    const top = box.getBoundingClientRect().top + box.clientTop;
    const field = shownField(s);
    const labels = field ? Array.from(field.querySelectorAll(LABELS), rectOf) : [];
    paintRow(s, moreOf(top, box.clientHeight, box.scrollTop, labels, s.row && s.row.parentNode ? s.row.offsetHeight : undefined));
  }
  function measure(s) {
    s.frame = 0;
    const card = s.card;
    if (s.stopped) return;
    if (!card.isConnected) { stop(s); return; }
    const win = s.doc.defaultView;
    const view = viewFor(card, s.doc);
    /* The blocks' heights are whole pixels and the card's is not: the view the card's own new height gives can differ by
       a pixel, which is not a new view. */
    if (s.view === null || Math.abs(view - s.view) >= VIEW_STEP) { s.view = view; card.style.setProperty('--view', `${view}px`); }
    const scale = (parseFloat(win.getComputedStyle(card).fontSize) || 13) / 13;
    const tiers = tiersOf(view, scale);
    const under = tiers.join(' ');
    if (card.getAttribute('data-view-under') !== under) card.setAttribute('data-view-under', under);
    const field = shownField(s);
    const legend = field && field.querySelector('legend');
    card.toggleAttribute('data-question-text', !!legend && hasText(legend.textContent));
    besideMarks(s, view);
    quietHint(s, tiers);
    paintEdges(s);
    paintMore(s);
  }
  /* Under a view of 330px on a card at least WIDE wide, as the panel's: the answers' words beside their names
     (BESIDE), the card taking its room with the room the chat's lines leave unused (TAKES), and with more than one
     question the questions' box holding its height from one question to the next (HOLDS_HEIGHT). */
  function besideMarks(s, view) {
    const { card } = s;
    const tabs = card.querySelectorAll('.q-card-head .q-tab').length;
    const beside = tabs > 0 && view < BESIDE_VIEW && card.offsetWidth >= WIDE;
    card.toggleAttribute(BESIDE, beside);
    card.toggleAttribute(TAKES, beside);
    card.toggleAttribute(HOLDS_HEIGHT, beside && tabs > 1);
  }
  /* Under 330 a box that scrolls takes the hint's place, as the panel's does: the card leaves its hint out (NO_HINT)
     while that makes the box taller, and keeps it otherwise. */
  function quietHint(s, tiers) {
    const { card, form } = s;
    card.removeAttribute(NO_HINT);
    if (!tiers.includes(330) || !(form.scrollHeight > form.clientHeight + 1)) return;
    const was = form.clientHeight;
    card.setAttribute(NO_HINT, '');
    if (!(form.clientHeight > was)) card.removeAttribute(NO_HINT);
  }
  function soon(s) {
    if (s.frame) return;
    const win = s.doc.defaultView;
    s.frame = win.requestAnimationFrame ? win.requestAnimationFrame(() => measure(s)) : win.setTimeout(() => measure(s), 0);
  }
  function start(card, form, doc) {
    const s = { card, form, doc, view: null, row: null, state: null, said: '', frame: 0, watch: null, rows: null };
    const win = doc.defaultView;
    /* What can change the card's room or what its box shows is told by events rather than by watching sizes, which
       other watchers of the page change as they are told of a change: the card folded or opened (its class), another
       question shown (a question's hidden), words typed in the card or the message box, the window's size, and the log
       gaining or losing a row. */
    const M = win.MutationObserver;
    if (typeof M === 'function') {
      s.watch = new M(() => soon(s));
      s.watch.observe(card, { attributes: true, attributeFilter: ['class'] });
      s.watch.observe(form, { attributes: true, attributeFilter: ['hidden'], subtree: true, childList: true });
    }
    s.onResize = () => soon(s);
    if (typeof win.addEventListener === 'function') win.addEventListener('resize', s.onResize);
    if (typeof doc.addEventListener === 'function') doc.addEventListener('input', s.onResize, true);
    s.rows = C.watchRows(doc, () => soon(s));
    s.onScroll = () => { paintEdges(s); paintMore(s); };
    form.addEventListener('scroll', s.onScroll, { passive: true });
    held.set(card, s);
    hold(doc, 1);
    return s;
  }
  function stop(s) {
    s.stopped = true;
    if (s.watch) s.watch.disconnect();
    if (s.rows) s.rows.disconnect();
    const win = s.doc.defaultView;
    if (typeof win.removeEventListener === 'function') win.removeEventListener('resize', s.onResize);
    if (typeof s.doc.removeEventListener === 'function') s.doc.removeEventListener('input', s.onResize, true);
    s.form.removeEventListener('scroll', s.onScroll);
    if (s.row) s.row.remove();
    s.form.classList.remove('q-more-above', 'q-more-below');
    s.card.style.removeProperty('--view');
    for (const a of ['data-view-under', 'data-question-text', 'data-more-row', NO_HINT, BESIDE, TAKES, HOLDS_HEIGHT]) s.card.removeAttribute(a);
    held.delete(s.card);
    hold(s.doc, -1);
  }
  /*
   * Holds question card `card` (a page's document `doc`, the card's form `form`) while it waits over the message box;
   * an answered card, or one back in the log, lets go.
   */
  function paint(card, form, doc) {
    if (!card || !form || !doc) return;
    let s = held.get(card);
    if (card.classList.contains('settled') || !card.classList.contains('docked')) { if (s) stop(s); return; }
    if (!s) s = start(card, form, doc);
    soon(s);
  }
  return { TIERS, TITLE_MOST, EDGE, HOLDS, NO_HINT, BESIDE, TAKES, HOLDS_HEIGHT, BESIDE_VIEW, WIDE, tiersOf, hasText, moreOf, wordsOf, stepOf, viewFor, besideMarks, quietHint, paint };
}));
