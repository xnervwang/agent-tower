// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a call ended and the arrow after it, on a Claude Code or OpenCode page, as the Claude Code panel's new look draws
 * the row of an edit or a write that did not end done (media/chat.js, media/claude-ended-fold.css). The tests require
 * this file; the page loads it as window.ClaudeEndedFold before chat.js.
 *
 * - Such a row's words at its end are a pill (Declined, Stopped, Interrupted: claude-row-look.css; Failed, for an edit,
 *   a write or a notebook cell's edit that failed of its own: claude-edit-failure.css). Where the row's box is the lines
 *   of its change, the pill and an arrow after it are one button that folds that box: named by the words and "diff"
 *   ("Declined, diff", "Failed, diff"), expanded while the box shows, reached with Tab, Enter or Space folding the box
 *   as a click on the row does. The arrow is the new look's caret, pointing right, down while the box shows.
 * - A change's count at a row's end ("+1 −1"), a whole text's count of its lines where it has no figures (a notebook
 *   cell's source, "1 line", or a write's whole file, "3 lines": claude-count-lead.js), and a write's count of its lines
 *   while the write runs with no request waiting or while its request waits with its card folded ("2 lines"), are the
 *   same button with the same caret after them, as the panel draws its count: named by what a screen reader says for
 *   the count and "diff" ("1 line added, 1 removed, diff", "1 line, diff"), the count no image of its own then
 *   (counts). Pointed at, its words and its caret are in the text's colour, its words underlined
 *   (claude-ended-fold.css).
 * - Command at the end of a shell command's row while its permission request waits is the same button too, named
 *   Command and expanded while the row shows the command, as the panel draws its button that shows the command
 *   (commands).
 * - A Grep's or a Glob's count of the files it found ("6 files"), where it folds the list of them under the row, is the
 *   same button with the same caret, named by its words alone (media/claude-search-count.js foldOf).
 * - The row's own arrow (.chev) is not drawn then: the one in the button takes its place, so that the row has one.
 * - Nor is the row's head a button of its own then, as the panel's head is none: it leaves the tab order and says
 *   nothing of being open, so that Tab goes from the element before the row to the button and on to the change's box,
 *   and the button alone says whether the row is open (headOf). The button alone opens and shuts the row too: a click
 *   of the pointer anywhere else on the head does nothing, and the pointer over the head is the page's own rather than
 *   the hand, which only the button keeps (ignores, claude-ended-fold.css). A click no pointer made (Enter or Space on
 *   the button, which the page passes on to the head, or a find that opens the row) still opens and shuts it.
 * - A press on the button starts no selection off its words (on the caret or the room round them that takes the
 *   pointer), nor as the second of a double click, which folds the box twice, as the panel's buttons there; its words
 *   are selected as any of the row's. Command's words take no part in a selection (claude-ended-fold.css).
 * - Any other row's state is left as chat.js paints it; what this file gave a state it takes back once the state no
 *   longer folds a change, and only that.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeEndedFold = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ON = 'ended-fold';
  /* The class of such a button whose words are not how the call ended (a count, Command), as well as ON. */
  const COUNT = 'count-fold';
  /* The words of a shell command's row while its permission request waits (chat.js). */
  const COMMAND = 'Command';
  /* The class of such a button named by its words alone (commands), as well as ON and COUNT. */
  const NAMED = 'named-fold';
  const CARET = 'ended-caret';
  /* The class of the head of a row whose state is such a button (headOf). */
  const HEAD = 'state-folds';

  /* Whether the row of call `item` ends in a pill that folds its change: its state's words `words` are how the call
     ended where it did not end done (`declined`, the call's P.outcomeOf, on a call that did not end done, or a call
     stopped while it ran, state 'aborted'), or say that it failed of its own (`failed`, claude-edit-failure.js
     failedWord), and the row's box is change `change`, which has lines to show. */
  function folds(o = {}) {
    const it = o.item && typeof o.item === 'object' ? o.item : {};
    if (!o.words) return false;
    const change = o.change && typeof o.change === 'object' ? o.change : null;
    if (!change || !Array.isArray(change.rows) || change.rows.length === 0) return false;
    /* A failed row shows its change's lines where they add or remove one, or are a whole text shown as it is, such as a
       notebook cell's source; a failed edit whose change adds and removes no line shows none, so nothing folds then
       (claude-edit-failure.js paint). */
    const shown = change.rows.some((r) => r && (r.k === '+' || r.k === '-')) || change.whole === true;
    const failed = !!o.failed && it.state === 'error' && shown;
    return (!!o.declined && it.state !== 'done') || it.state === 'aborted' || failed;
  }

  /* Whether the row's state is a count that folds the row's change `change`, which has lines to show: the state shows the
     change's count as chat.js changeLabel writes it (`counted`: its figures, or a whole text's count of its lines alone),
     or a write's count of its lines (`lines`, claude-whole-file.js linesWord) while the call's request waits with its
     card folded (`freed`, claude-row-waits.js), which is when such a row opens on its change. */
  function counts(o = {}) {
    const change = o.change && typeof o.change === 'object' ? o.change : null;
    if (!change || !Array.isArray(change.rows) || change.rows.length === 0) return false;
    return !!o.counted || (!!o.lines && (!!o.freed || !o.waiting));
  }

  /* The button's name where the row's state `words` are Command on a shell command's row while its request waits
     (`shut`, chat.js), which the panel names by that word alone; false for any other state. */
  function commands(o = {}) {
    return o.words === COMMAND && !!o.shut ? COMMAND : false;
  }

  /* What a screen reader calls that button, as the panel names it: the words and what they fold. */
  function label(words) {
    return `${String(words || '').trim()}, diff`;
  }

  /* The caret's line in its 16-unit box: from (6,4) to (10,8) and back to (6,12), a chevron pointing right, in the
     relative form the page's other chevrons are written in (codex-chrome.js, host/chat-sidebar.js). */
  const CARET_LINE = 'M6 4l4 4-4 4';

  /* The new look's caret, pointing right. */
  function caret(doc) {
    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', CARET);
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const line = doc.createElementNS(SVG_NS, 'path');
    line.setAttribute('d', CARET_LINE);
    svg.append(line);
    return svg;
  }

  /* The row's own arrow, after `state` in its head. */
  function rowArrow(state) {
    const head = state && state.parentNode;
    return head && head.children ? [...head.children].find((c) => c.classList && c.classList.contains('chev')) || null : null;
  }
  /* The caret in `state`, null for none. */
  const caretIn = (state) => [...(state.children || [])].find((c) => c.getAttribute && c.getAttribute('class') === CARET) || null;
  /* Whether `state` shows a count: a change's figures or a whole text's count of its lines (chat.js changeLabel, the
     words before figures or in place of them a span.n-lead), or a write's count of its lines. */
  const isCount = (state) => state.classList.contains('write-lines')
    || [...(state.children || [])].some((c) => c.classList && ['n-add', 'n-del', 'n-lead'].some((k) => c.classList.contains(k)));
  /* What a screen reader says for the words of `state`: a change's figures by the name chat.js countRole gives them as
     an image each time it writes them; any other words as they read. */
  const spoken = (state) => (state.getAttribute('role') === 'img' && state.getAttribute('aria-label')) || state.textContent;

  /* State `state`, a row's .tool-state whose words chat.js has just written (and named, where they are a count): the
     button with the caret after them while `on` (folds or counts: true; commands: the button's name; a count that folds
     something else than a change, such as a search's list of files: { name }, the button's name, its words taking part
     in a selection as a count's do), expanded while `open`; else what an earlier paint gave it taken back. `doc` makes
     the caret, the state's own document by default. */
  function paint(state, on, open, doc = state && state.ownerDocument) {
    if (!state || !state.classList) return;
    const was = state.classList.contains(ON);
    const arrow = rowArrow(state);
    if (on) {
      const own = typeof on === 'string';
      const given = !own && typeof on === 'object' && typeof on.name === 'string' && on.name ? on.name : '';
      const name = own ? on : given || label(spoken(state));
      state.classList.add(ON);
      state.classList.toggle(COUNT, own || !!given || isCount(state));
      state.classList.toggle(NAMED, own);
      holdSelection(state);
      if (state.getAttribute('role') !== 'button') state.setAttribute('role', 'button');
      if (state.getAttribute('tabindex') !== '0') state.setAttribute('tabindex', '0');
      if (state.getAttribute('aria-label') !== name) state.setAttribute('aria-label', name);
      state.dataset.foldName = name;
      expand(state, open);
      if (!caretIn(state)) state.append(caret(doc));
      if (arrow) arrow.hidden = true;
      return;
    }
    if (!was) return;
    state.classList.remove(ON, COUNT, NAMED);
    if (state.getAttribute('role') === 'button') state.removeAttribute('role');
    if (!state.dataset.opens) state.removeAttribute('tabindex');
    if (state.getAttribute('aria-label') === state.dataset.foldName) state.removeAttribute('aria-label');
    delete state.dataset.foldName;
    state.removeAttribute('aria-expanded');
    for (let c = caretIn(state); c; c = caretIn(state)) c.remove();
    /* The row's arrow back where its head still opens the row: a row its request holds has none, and its head is no
       button then (claude-row-waits.js, which paints the row before this). */
    const head = state.parentNode;
    if (arrow && head && head.getAttribute && head.getAttribute('role') === 'button') arrow.hidden = false;
  }

  /* Whether press `e` on state `state`, while it is such a button, would start a selection the panel's button does not:
     off the state's own box, where the caret and the room that takes the pointer are, or the second of a double
     click; on Command, any press. */
  function startsNoSelection(state, e) {
    if (!state.classList.contains(ON)) return false;
    if (e.detail > 1 || state.classList.contains(NAMED)) return true;
    const b = state.getBoundingClientRect();
    return e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom;
  }
  /* Keeps a press on state `state` from starting a selection where startsNoSelection says so, the focus going to the
     button all the same; once for each state. */
  function holdSelection(state) {
    if (state.efHolds || typeof state.addEventListener !== 'function') return;
    state.efHolds = true;
    state.addEventListener('mousedown', (e) => {
      if (!startsNoSelection(state, e)) return;
      e.preventDefault();
      if (state.getAttribute('tabindex') === '0' && typeof state.focus === 'function') state.focus({ preventScroll: true });
    });
  }

  /* Head `head` of a row whose state `state`, in it, is such a button: no button of its own, out of the tab order and
     with no aria-expanded, and marked as such a row's head (HEAD), which claude-ended-fold.css gives the page's own
     pointer. The page calls this after paint and after claude-row-waits.js, which gives every head that is not held
     its button back, so that a head is a button again once its state no longer is one, and loses the mark then.
     Whether it took them; nothing but the mark for any other state. */
  function headOf(head, state) {
    if (!head || typeof head.removeAttribute !== 'function') return false;
    const on = !!state && !!state.classList && state.classList.contains(ON) && state.parentNode === head;
    if (head.classList) head.classList.toggle(HEAD, on);
    if (!on) return false;
    head.removeAttribute('role');
    head.removeAttribute('tabindex');
    head.removeAttribute('aria-expanded');
    return true;
  }

  /* Whether click `e` on the head of a row whose state is `state` opens and shuts nothing: while the state is such a
     button, a click the pointer made (its detail, the count of clicks, above 0) on anything but the button, its words,
     its caret or the room round them that takes the pointer, as the panel's head, which no click opens. A click no
     pointer made, detail 0, is not one of them. */
  function ignores(state, e) {
    if (!state || !state.classList || !state.classList.contains(ON) || !e || !(e.detail > 0)) return false;
    return !(e.target && typeof state.contains === 'function' && state.contains(e.target));
  }

  /* That button's state of being open, `open`, once the row is opened or folded; nothing for any other state. */
  function expand(state, open) {
    if (!state || !state.classList || !state.classList.contains(ON)) return;
    const v = open ? 'true' : 'false';
    if (state.getAttribute('aria-expanded') !== v) state.setAttribute('aria-expanded', v);
  }

  return { folds, counts, commands, label, caret, paint, headOf, ignores, expand, startsNoSelection, ON, COUNT, NAMED, COMMAND, CARET, HEAD, CARET_LINE };
}));
