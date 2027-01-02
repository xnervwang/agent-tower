// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long command on a Claude Code or OpenCode request card, held as the Claude Code panel's new look holds one, for the
 * chat page (media/chat.js calls paint for each request card it fills; the look is media/claude-command-cap.css). The
 * tests require this file; the page loads it as window.ClaudeCommandCap before chat.js.
 *
 * - The card is given the height it may take (`--view` on it, viewFor, which media/claude-box-cap.js gives a card
 *   without a command too; chat.js paints every page's request cards with it): the log's, with the strip over the log
 *   the panel lets a card rise into (none on a Codex page, whose card stands in the log and is cut at its top), at most
 *   the page's, less the blocks shown in the bar under the log (underOf), as the panel takes away its message box's stack
 *   and not the room around it, and less the button to the latest message inside its edge (jumpOf), which the panel
 *   lays out among those blocks even while it is hidden, but only in a conversation with something in it: while the log
 *   holds nothing but requests waiting for their answer (asksOnly), the panel has no such button. The view is worked out
 *   again as the log gains or loses a row, or a request card in it is answered (watchRows). The card is at most its
 *   room (`--room`); the command's box is at most 40% of the view and 1.85 lines of the chat's text more, and a
 *   command taller than that is held to the 40% (`data-full`) and scrolls in its box, with a row under the box.
 * - Under 360 a card over its room rises over the log (media/claude-card-rise.js, called as its last block is marked).
 * - The card lists the steps of its view the panel narrows a card under (`data-view-under`, paintUnder): 600, 480, 400,
 *   360, 330 and 300, those between 300 and 600 growing with the card's text up to 600, and 360 too for a card under
 *   400 that is still over; the last block before its answers is marked (`data-last-block`). They are listed anew as the
 *   view, the card's width or its text size changes, before the takes; media/claude-view-under.css narrows the card.
 * - A command at most half the view and 39px tall, each line that chains commands counted as one row (fullOf), is first
 *   given more room (takes): the card's room grows to the view less 118px and the command's share to half, then to the
 *   view less 90px, then the steps of its chains may wrap inside them (`rows`), then the box takes its whole height as
 *   long as a line is left under it.
 * - The row (rowState, rowWords): "N more lines ↓" for the lines that reach below the box, "More ↓" when that is a
 *   single line more than two rows tall, "N more lines ↑" for the lines above once nothing is below, "All lines in
 *   view" with nothing either way; a ↳ before it while the line it cuts goes on; "End of command" at its right, and
 *   under both the end of the command's last line, cut at its start to what fits in about two of the box's lines
 *   (endLines). A line cut at the box's top fades out there.
 * - Its button scrolls the box down by what shows over the row less a line, to the start of a line (pageStep), and
 *   back to its top once nothing is below; Down and Up on it scroll by a line.
 * - A command the user can change in its box (media/claude-command-edit.js): a press on the row but on its button puts
 *   the caret after the command's last word, the box at its end; the row counts at least one line either way and says
 *   "More" once the command was changed, and follows what is typed. Down and Up scroll by a line in a box that takes
 *   the focus but no typing.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./claude-card-rise.js'));
  else root.ClaudeCommandCap = factory(root.ClaudeCardRise);
}(typeof self !== 'undefined' ? self : this, (RISE) => {
  /* How far over the log the panel lets a card reach: the height of the page's head. */
  const OVER_TOP = 35;
  /* A command at most half the view and this many pixels (at the chat's 13px) tall is given more room before it scrolls. */
  const ROOM_SLACK = 39;
  /* The fewest characters the command's end shows, and the characters two lines of it lose to the ↳ of the second. */
  const END_LEAST = 60;
  const END_INDENT = 8;
  /* The width of a character of the editor's font, in ems, as the panel reckons it for the end. */
  const CHAR_EM = 0.61;
  const END_CUT = '\u2026\u2060';

  /* The height a card may take on a page `pageHeight` tall whose log is `logHeight` tall with `under` of it taken by what
     is under the card (underOf, jumpOf), and `over` px over the log it may reach into. */
  function viewOf(logHeight, pageHeight, under, over = OVER_TOP) {
    return Math.max(0, Math.min(logHeight + over, pageHeight) - under);
  }
  /* How far over the log a card on page `doc` may reach: none on a Codex page, whose card stands in the log under the
     page's header and is cut at the log's top. */
  const overOf = (doc) => (doc && doc.body && doc.body.dataset && doc.body.dataset.look === 'codex' ? 0 : OVER_TOP);
  /* How much of the page the bar `bar` under the log takes from a card, as the panel reckons the blocks of its message
     box's stack: the height of each block of the bar that is shown and in its flow, inside its edges; not the bar's own
     room around them (the fade over the log, the space under the message box), nor what floats over it. */
  function underOf(bar, win) {
    if (!bar || !bar.children) return 0;
    let sum = 0;
    for (const e of Array.from(bar.children)) {
      const c = win && typeof win.getComputedStyle === 'function' ? win.getComputedStyle(e) : {};
      if (e.hidden || c.display === 'none' || c.position === 'absolute' || c.position === 'fixed') continue;
      sum += e.clientHeight || 0;
    }
    return sum;
  }
  /* The height inside its edge of a box of computed style `c`, from its style, which a box that is not laid out keeps:
     its height less its edge when the height is its border box's, else its height and padding. */
  function innerOf(c) {
    const px = (v) => parseFloat(v) || 0;
    const height = parseFloat(c.height);
    if (!(height > 0)) return 0;
    return c.boxSizing === 'border-box' ? Math.max(0, height - px(c.borderTopWidth) - px(c.borderBottomWidth)) : height + px(c.paddingTop) + px(c.paddingBottom);
  }
  /* The button to the latest message (`jump`) inside its edge, as the panel takes it from a card's view with the blocks
     of its message box's stack: the panel keeps its button laid out there, 28px high with a 1px edge, while it is
     hidden. The page's button is not laid out while it is hidden, so its height is read from its style. None without a
     button. */
  function jumpOf(jump, win) {
    return jump && win && typeof win.getComputedStyle === 'function' ? innerOf(win.getComputedStyle(jump)) : 0;
  }
  const isAsk = (e) => !!e.classList && (e.classList.contains('permission') || e.classList.contains('question'));
  /* Whether `log` holds requests (permission, question or dialog cards) and nothing else of the conversation: each
     request still waiting for its answer or answered and hidden, and no other row but the working line and the empty
     queue. The panel keeps its requests out of the conversation's messages, so a conversation whose program asks before
     its first message is empty, and stays empty once its card is answered and gone. The figure over a card
     (claude-perch.js) is a log row of its own (data-perch) and does not count. Whether one of them waits is
     asksTop's. */
  function asksOnly(log) {
    if (!log || !log.children) return false;
    let asks = false;
    for (const e of Array.from(log.children)) {
      if (e.id === 'status' || (e.id === 'queued' && !e.firstElementChild && !e.textContent)) continue;
      if (e.dataset && e.dataset.perch !== undefined) continue;
      if (!isAsk(e) || (e.classList.contains('settled') && !e.hidden)) return false;
      asks = true;
    }
    return asks;
  }
  /* The top on the page of the first request in log `log` that waits for its answer, while the log holds nothing else
     (asksOnly); null otherwise. The empty page that stays over such requests ends there. */
  function asksTop(log) {
    if (!asksOnly(log)) return null;
    for (const e of Array.from(log.children)) {
      if (isAsk(e) && !e.classList.contains('settled') && !e.hidden && typeof e.getBoundingClientRect === 'function') return e.getBoundingClientRect().top;
    }
    return null;
  }
  /* What a request card's watch looks at: its class, which says it is answered (`settled`), and whether it is hidden. */
  const CARD_CHANGES = Object.freeze({ attributes: true, attributeFilter: ['class', 'hidden'] });
  /* Calls `fn` as the log of page `doc`, or its queue, gains or loses a row, and as a request card in the log is answered
     or hidden or shown, which changes what asksOnly says without a row coming or going; gives the watch, to
     disconnect, or null. Only the log's own request cards are watched: those it holds at the start, then each one the
     log gains, so that a row coming does not go through the whole log. */
  function watchRows(doc, fn) {
    const M = doc && doc.defaultView && doc.defaultView.MutationObserver;
    if (typeof M !== 'function') return null;
    const log = doc.getElementById('log');
    const card = (e) => { if (e && e.nodeType === 1 && e.parentNode === log && isAsk(e)) watch.observe(e, CARD_CHANGES); };
    const watch = new M((records) => {
      for (const r of records || []) if (r.type === 'childList' && r.target === log) for (const e of Array.from(r.addedNodes || [])) card(e);
      fn();
    });
    for (const id of ['log', 'queued']) { const e = doc.getElementById(id); if (e) watch.observe(e, { childList: true }); }
    if (log && log.children) for (const e of Array.from(log.children)) card(e);
    return watch;
  }
  /* The view of request card `card` on page `doc`, with a command or not, as the panel works it out for a card over its
     message box: the log's height and the strip over it (none on a Codex page, overOf), at most the page's (its body's
     when that is more, as the panel takes its root's), less the blocks of the bar under the log, and the button to the
     latest message unless the log
     holds only requests (asksOnly). A Claude Code card folded to its title or in the message box's place
     (data-card-state, claude-card-states.js) has the whole of it, as the panel takes nothing off there. */
  function viewFor(doc, card) {
    const win = doc.defaultView;
    const log = doc.getElementById('log');
    const page = Math.max(win.innerHeight, (doc.body && doc.body.offsetHeight) || 0);
    const state = card && typeof card.getAttribute === 'function' ? card.getAttribute('data-card-state') : null;
    if (state === 'folded' || state === 'opened') return viewOf(log ? log.clientHeight : win.innerHeight, page, 0, overOf(doc));
    const jump = asksOnly(log) ? 0 : jumpOf(doc.getElementById('toBottom'), win);
    return viewOf(log ? log.clientHeight : win.innerHeight, page, underOf(doc.getElementById('bottom'), win) + jump, overOf(doc));
  }
  /* Whether a command `full` pixels tall is given more room on a card of view `view` whose text is `scale` times 13px. */
  function wantsRoom(full, view, scale = 1) {
    return full <= view / 2 + ROOM_SLACK * scale;
  }

  /* The views under which the panel narrows a request card, each a step of media/claude-view-under.css. */
  const UNDER = [600, 480, 400, 360, 330, 300];
  /* The steps a card of view `view` whose text is `scale` times 13px is under: those over its view, and those between
     300 and 600 that its view is under once they grow with its text, up to 600. */
  function stepsOf(view, scale = 1) {
    return UNDER.filter((v) => view < v || (v > 300 && v < 600 && view < Math.min(v * scale, 600)));
  }
  /* The blocks of a card whose last before its answers loses its margin under the steps (data-last-block). */
  const BLOCKS = ['cmd-row', 'box-row', 'cc-file-line', 'perm-diff', 'perm-what', 'perm-boxes', 'perm-desc'];
  /* Whether element `e` of card `card` takes room on the page. */
  const laidOut = (e) => typeof e.getClientRects === 'function' && e.getClientRects().length > 0;
  /* Marks the last block of card `card` before its answers that takes room (data-last-block), if it is one of BLOCKS,
     and no other; then raises the card or lets it down (claude-card-rise.js), now that it is laid out for its view. */
  function markLast(card) {
    let last = null;
    for (const e of Array.from(card.children)) {
      if (e.classList.contains('perm-actions')) break;
      if (!e.hidden && laidOut(e)) last = e;
    }
    for (const e of Array.from(card.children)) {
      const on = e === last && BLOCKS.some((c) => e.classList.contains(c));
      if (on) e.setAttribute('data-last-block', ''); else e.removeAttribute('data-last-block');
    }
    if (RISE) RISE.paint(card);
  }
  /* Whether card `card` or what holds its words is over: the card, its command's box, its change's box. */
  const cardOver = (card) => [card, ...card.querySelectorAll(':scope > .perm-what.mono:not([hidden]), :scope > .perm-diff:not([hidden])')]
    .some((e) => e.scrollHeight - e.clientHeight > 1);
  /* Lists on request card `card` (page `doc`) the steps its view `view` is under (data-view-under), as the panel lists
     them on a card each time its view, its width or its text size changes; a card under 400 and no lower that is still
     over is under 360 too. */
  function paintUnder(card, view, doc) {
    const scale = parseFloat(doc.defaultView.getComputedStyle(card).fontSize) / 13 || 1;
    const steps = stepsOf(view, scale);
    card.dataset.viewUnder = steps.join(' ');
    if (steps[steps.length - 1] === 400 && cardOver(card)) card.dataset.viewUnder = [...steps, 360].join(' ');
    markLast(card);
  }
  /* Removes from card `card` its view steps, its last-block mark and its rise. */
  function clearUnder(card) {
    card.removeAttribute('data-view-under');
    for (const e of card.querySelectorAll(':scope > [data-last-block]')) e.removeAttribute('data-last-block');
    card.removeAttribute('data-rises');
    if (card.style) for (const p of ['--risen', '--answers']) card.style.removeProperty(p);
  }

  /* How many characters of the command's last line its end shows, in a box `boxWidth` wide with text `fontSize` high. */
  function endWidth(boxWidth, fontSize) {
    const perLine = Math.floor((boxWidth - 18) / (fontSize * CHAR_EM)) - 2;
    if (!(perLine > END_LEAST / 2)) return END_LEAST;
    const lines = Math.ceil((END_LEAST + 1) / perLine);
    return Math.max(END_LEAST, lines * perLine - (lines - 1) * END_INDENT - 1);
  }
  const tail = (text, n) => (n > 0 ? Array.from(text).slice(-n).join('') : '');
  /* A character that would not show, as «U+XXXX». */
  const ODD = /[\p{Cc}\p{Cf}\u2028\u2029]/gu;
  const shown = (text) => text.replace(ODD, (c) => (c === '\t' ? c : `«U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}»`));
  /* The end of line `line` in at most `n` characters: from the start of a word when that leaves at least END_LEAST,
     after END_CUT once it is cut. */
  function endPiece(line, n) {
    const width = /^[ -~]*$/.test(tail(line, n)) ? n : END_LEAST;
    const room = shown(tail(line, width + 1));
    const cut = tail(room, width);
    if (cut === room) return cut;
    const word = /\s$/.test(room.slice(0, room.length - cut.length)) ? cut : cut.replace(/^\S*\s+/, '');
    return `${END_CUT}${Array.from(word).length < END_LEAST ? cut : word}`;
  }
  /* What the row shows of command `command`, at most `n` characters a line: its last line; when comments end it, the
     last line that is not one, how many lines are between, and the last. Lines are taken without the spaces at their
     ends, and empty ones are skipped. */
  function endLines(command, n = END_LEAST) {
    const lines = String(command == null ? '' : command).split('\n')
      .map((l) => l.replace(/^[ \t]+/, '').replace(/(?<![ \t\r])[ \t\r]+$/, ''))
      .filter((l) => l !== '' && l !== '\r');
    const last = lines.length - 1;
    let said = last;
    while (said >= 0 && lines[said].startsWith('#')) said--;
    if (said < 0 || said === last) return [endPiece(lines[last] || '', n)];
    const between = last - said - 1;
    return [endPiece(lines[said], n), ...(between > 0 ? [`… +${between} ${between === 1 ? 'line' : 'lines'}`] : []), endPiece(lines[last], n)];
  }
  /* Piece `text` of the end in runs, { text, word }: a word of 2 to 18 characters with a hyphen in it is a run that does
     not break. */
  function endWords(text) {
    return String(text).split(/((?<!\S)(?=[!-~]{2,18}(?!\S))[!-~]*-[!-~]*)/).map((t, i) => ({ text: t, word: i % 2 === 1 })).filter((r) => r.text);
  }

  /* The first of `lines` (each with getBoundingClientRect) whose `side` is at `y` or below. */
  function firstAt(lines, y, side) {
    let lo = 0, hi = lines.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (lines[mid].getBoundingClientRect()[side] < y) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  /* How far into its line point `y` is, and the line's height `line`: [offset, line]. */
  function offsetAt(lines, y, line) {
    const at = lines[firstAt(lines, y, 'bottom')];
    if (!at) return [0, 0];
    return [Math.max(0, y - at.getBoundingClientRect().top) % line, line];
  }
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  /*
   * What the row says, from measures of the page: `box` the command's box on the page, `area` the part of the card
   * that shows, `lines` the command's lines (each with getBoundingClientRect), `scroll` the box's { top, height, client },
   * `pad` its top and bottom padding, `line` its line height and `edge` its top edge. `above` and `below` count the
   * lines that reach over and under what shows of the box; `uncounted` that the one line there is more than two rows;
   * `goesOn` that the line it cuts at the bottom shows more than three quarters of a row and goes on; `left` and `fade`
   * how much of a line cut at the top shows and how far it is faded. A box the user can type in (`editable`) counts at
   * least one line either way it reaches past what shows, and once typed in (`edited`) its lines are not counted.
   */
  function rowState({ box, area, lines, scroll, pad, line, edge = 0, editable = false, edited = false }) {
    const top = Math.max(box.top, area.top);
    const bottom = Math.min(box.bottom, area.bottom);
    const least = editable ? 1 : 0;
    const above = scroll.top + top - box.top - pad[0] > 2 ? Math.max(least, firstAt(lines, top - 1, 'top')) : 0;
    const under = scroll.height - scroll.top - scroll.client + box.bottom - bottom > pad[1] + 2;
    const cutAt = firstAt(lines, bottom + 1, 'bottom');
    const below = under ? Math.max(least, lines.length - cutAt) : 0;
    const cut = lines[cutAt] ? lines[cutAt].getBoundingClientRect() : null;
    const end = below > 0 ? lines[lines.length - 1] : lines[0];
    const uncounted = edited || ((below || above) === 1 && !!end && end.getBoundingClientRect().height > 2 * line);
    const goesOn = below > 0 && !!cut && cut.height > 1.5 * line && bottom - cut.top > 0.75 * line;
    const [into, whole] = above > 0 && top === box.top && bottom - top > 1.5 * line ? offsetAt(lines, top + edge, line) : [0, 0];
    return { above, below, uncounted, goesOn, inView: Math.round(bottom - top), left: Math.round(whole - into),
      fade: clamp(Math.round((into / (whole || 1) - 0.2) * 100) / 10, 0, 1) };
  }
  /*
   * How the row stands while it is held at the foot of what shows of the card (sticky, over a risen card's answers):
   * `box` the command's box on the page, `floor` one pixel below the row's foot while it is held, `top` where what
   * shows of the card starts, `scroll` how far the card is scrolled, `row` its height, `button` the height its button
   * takes with as much room over it as under it, `line` the box's line height. The row keeps all of itself (`kept`)
   * when that leaves a line and a half of the box over it from the box's top unscrolled, else its button's part, else
   * none, the rest sinking under the floor (`sunk`). `bottom` is where what shows of the box ends; `covers` that the
   * row is over the box's end; `risen` that the box ends over where the row's top would be held, the row under it,
   * 'all' once all of the row is up, else 'part', and '' while it is not, which unlike the panel's holds with the card
   * at its top too, a box being able to end there unscrolled on a risen card; `sliver` that under half a line of the
   * box shows over it; `low` that the card is scrolled past the box's end or the box is under six lines high, when the
   * wheel steps between the box and the card (wheelStep).
   */
  function rowHold({ box, floor, top, scroll, row, button, line }) {
    const room = floor - box.top - scroll - 1.5 * line;
    const kept = room >= row ? row : room + 1 >= button ? button : 0;
    const shows = Math.max(box.top, top);
    const bottom = Math.min(box.bottom, floor - kept);
    const gap = floor - kept - box.bottom;
    return { kept, sunk: row - kept, bottom, covers: box.bottom - bottom > 2,
      risen: kept === row || gap <= 2 ? '' : gap > row - kept - 2 ? 'all' : 'part',
      sliver: kept > 0 && shows === box.top && bottom - shows < line / 2,
      low: scroll - gap > 2 || box.bottom - box.top < 6 * line };
  }
  /*
   * A wheel's step over a low card (rowHold), as the panel takes it: up, the box first and then the card; down, the
   * card until the box's end under the row shows, then the box; and once the card is scrolled past the box's end while
   * the box goes on, the card back first. Each step is at most what shows of the box over the row less half a line, in
   * whole lines, ending at the start of a line. `up` and `inBox` (the wheel over the box), the wheel's `dy`, `dx` and
   * `mode` (pixels, lines or pages) and the page's `dpr`; `line` the box's line height and `offsetAt(y)` how far into
   * its line point y is and that line's height; `top` where what shows of the card's content starts, inside its
   * padding; `floor` and `kept` as rowHold gives them; `cardScroll` and `boxScroll` how far each is scrolled and
   * `boxEnd` that the box is at its end. Gives { card, box }, how far to scroll each, or null to leave the wheel be.
   */
  function wheelStep({ up, inBox, dy, dx, mode, dpr, line, offsetAt: at, box, rowTop, top, floor, kept, cardScroll, boxScroll, boxEnd }) {
    const over = top + 1;
    const from = Math.max(box.top + 1, over);
    const shows = Math.min(box.bottom, rowTop) - from;
    const unit = Math.max(line, at(from)[1]);
    const page = Math.max(1, Math.floor(shows / unit - 0.5)) * unit;
    const by = Math.max(Math.abs(dy) * [1, unit, 1000][mode || 0], 1 / (dpr || 1));
    const under = box.bottom - 1 - rowTop;
    const past = Math.min(cardScroll, floor - 1 - kept - rowTop);
    const back = past > 2 && (up || !boxEnd);
    if (inBox && !back && !(!up && under > 2) && (by <= page || Math.abs(dy) <= Math.abs(dx))) return null;
    if (back) return { card: -(up && past - by > 2 ? by : past), box: 0 };
    if (up) {
      const [into, high] = at(from - page + 2);
      const step = Math.min(by, page + into - 2 - (into > 6 ? high : 0));
      return { card: -Math.max(0, step - boxScroll), box: -step };
    }
    const [into] = at((under > 2 ? over : from) + page + 2);
    const step = Math.min(by, page - into + 2);
    const card = under > 2 ? Math.min(under, step) : 0;
    return { card, box: boxEnd ? 0 : step - card };
  }
  /* The button's words, its label for a screen reader, its arrow ('down', 'up', '') and whether it can be pressed. */
  function rowWords(state) {
    const down = state.below > 0;
    const n = down ? state.below : state.above;
    if (!(n > 0)) return { words: 'All lines in view', label: '', arrow: '', disabled: true };
    const words = state.uncounted ? 'More' : `${n.toLocaleString('en-US')} more ${n === 1 ? 'line' : 'lines'}`;
    return { words, label: `Show ${words.toLowerCase()} ${down ? 'below' : 'above'}`, arrow: down ? 'down' : 'up', disabled: false };
  }
  /* How far the button scrolls down: what shows `over` the row, less a line `line`, ending at the start of a line
     (`offsetFor(step)` how far into its line the box's top would then be), unless that leaves under half a line. */
  function pageStep(over, line, offsetFor) {
    const step = Math.max(line, over - line);
    const lined = step - offsetFor(step);
    return lined >= line / 2 ? lined : step;
  }
  /* A key's step: the part of a line `rest` it moves by, a whole line `line` once that is over one and a half. */
  const lineStep = (rest, line) => (rest == null || rest > 1.5 * line ? line : rest);

  /* ---------- the page ---------- */

  /* The boxes held, each with its state, and the order the takes are tried in. */
  const held = new WeakMap();
  const TAKES = ['room', 'room top', 'room top rows', ''];
  const overflows = (e) => e.scrollHeight - e.clientHeight > 1;

  /* The elements that are the command's lines in a box: those marked as lines, and the blocks media/command-lines.js
     fills the box with, one for each line. */
  const LINES = ':scope > [data-line], :scope > .cmd-line';
  /* The command in box `box`: its lines' text, a line break between two, when it is filled with them, as those blocks
     hold no break of their own; else its text. */
  function textOf(box) {
    const marked = box.querySelectorAll(LINES);
    return marked.length ? Array.from(marked, (e) => e.textContent).join('\n') : box.textContent;
  }
  /* How tall the command in box `box` is with each line that chains commands one row high: its scroll height less what
     its chains wrap onto, as the panel reckons whether a command may be given more room. */
  function fullOf(box, doc) {
    const line = parseFloat(doc.defaultView.getComputedStyle(box).lineHeight) || 0;
    let wraps = 0;
    for (const chain of box.querySelectorAll('.cmd-chain')) wraps += Math.max(0, chain.clientHeight - line);
    return box.scrollHeight - wraps;
  }

  /* The command's lines in box `box`, each with getBoundingClientRect: its elements that are lines when it has them;
     else its text split at its line breaks, a line taking its break and a break at the very end starting none, each
     reaching the half of its line height its letters leave over and under them, so that it spans its rows as a line's
     element would. */
  function linesOf(box, doc) {
    const marked = box.querySelectorAll(LINES);
    if (marked.length) return Array.from(marked);
    const line = parseFloat(doc.defaultView.getComputedStyle(box).lineHeight) || 0;
    const nodes = [];
    let at = 0;
    const walk = doc.createTreeWalker(box, 4);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) { nodes.push({ n, from: at }); at += n.data.length; }
    if (!nodes.length) return [];
    const text = nodes.map((x) => x.n.data).join('');
    const place = (k) => {
      let i = nodes.length - 1;
      while (i > 0 && nodes[i].from >= k) i--;
      return [nodes[i].n, Math.min(k - nodes[i].from, nodes[i].n.data.length)];
    };
    const out = [];
    const body = text.replace(/\n$/, '');
    let start = 0;
    for (const part of body.split('\n')) {
      const from = start, to = Math.min(start + part.length + 1, text.length);
      start += part.length + 1;
      out.push({ getBoundingClientRect() {
        const r = doc.createRange();
        r.setStart(...place(from));
        r.setEnd(...place(to));
        const all = r.getBoundingClientRect();
        const row = Array.from(r.getClientRects()).find((q) => q.height > 0);
        const half = row ? Math.max(0, (line - row.height) / 2) : 0;
        return { left: all.left, right: all.right, width: all.width, top: all.top - half, bottom: all.bottom + half, height: all.height + 2 * half };
      } });
    }
    return out;
  }
  const styleOf = (s, e) => s.doc.defaultView.getComputedStyle(e);
  const lineOf = (s) => parseFloat(styleOf(s, s.box).lineHeight) || 18;
  /* What shows of `card`, an element whose bottom border is `edge` wide: the area inside its border, its bottom where
     the card's layout puts it to the fraction of a pixel, as the browser holds the row and the answers from there while
     clientHeight rounds it; above a horizontal scrollbar when the card has one. */
  function areaFrom(card, edge) {
    const r = card.getBoundingClientRect();
    const top = r.top + card.clientTop;
    const bar = card.scrollWidth > card.clientWidth ? Math.max(0, card.offsetHeight - card.clientTop - card.clientHeight - Math.round(edge)) : 0;
    return { top, bottom: r.bottom - edge - bar };
  }
  const areaOf = (s) => areaFrom(s.card, parseFloat(styleOf(s, s.card).borderBottomWidth) || 0);
  /* One pixel below the row's foot while the row is held (sticky): the bottom of the card's visible part less its
     padding and the row's offset from there, not counting the part it has sunk (--sunk); null while the row is not
     held. */
  function floorOf(s, area) {
    const r = styleOf(s, s.row);
    if (r.position !== 'sticky') return null;
    return area.bottom - (parseFloat(styleOf(s, s.card).paddingBottom) || 0) - (parseFloat(r.bottom) || 0) - s.sunk + 1;
  }
  function measures(s) {
    const c = styleOf(s, s.box);
    const m = { box: s.box.getBoundingClientRect(), area: areaOf(s), lines: linesOf(s.box, s.doc), line: lineOf(s), edge: s.box.clientTop,
      scroll: { top: s.box.scrollTop, height: s.box.scrollHeight, client: s.box.clientHeight }, pad: [parseFloat(c.paddingTop) || 0, parseFloat(c.paddingBottom) || 0],
      editable: s.box.isContentEditable === true, edited: s.box.hasAttribute('data-edited'), hold: null };
    const floor = floorOf(s, m.area);
    if (floor !== null) {
      const row = s.row.offsetHeight;
      m.hold = { floor, ...rowHold({ box: m.box, floor, top: m.area.top, scroll: s.card.scrollTop, row,
        button: Math.min(row, 2 * s.more.offsetTop + s.more.offsetHeight), line: m.line }) };
      /* The visible part of the box ends above the held row. */
      m.area = { top: m.area.top, bottom: m.hold.floor - m.hold.kept };
    }
    return m;
  }

  /* The card's view, from the page around it. */
  const viewNow = (s) => viewFor(s.doc, s.card);
  const setTakes = (card, v) => { if (v) card.dataset.commandTakes = v; else delete card.dataset.commandTakes; };
  /* Whether the box shown whole still leaves a line under it on the card: the card's answers less what the card is
     over its room, a line of what follows the box under the box. */
  function fitsWhole(s) {
    if (overflows(s.box)) return false;
    const answers = s.card.querySelector(':scope > .perm-actions');
    const end = answers && answers.getClientRects().length ? answers.getBoundingClientRect().top : areaOf(s).bottom;
    let next = s.box.nextElementSibling;
    while (next && (next === s.row || !next.getClientRects().length)) next = next.nextElementSibling;
    const need = next ? parseFloat(styleOf(s, next).lineHeight) || 0 : 0;
    return end - Math.max(0, s.card.scrollHeight - s.card.clientHeight) - s.box.getBoundingClientRect().bottom >= need;
  }
  /* The room the card gives a command that may show whole (wantsRoom of fullOf), each take tried while the card or the box
     is still over. */
  function takes(s) {
    setTakes(s.card, '');
    const over = () => overflows(s.box) || overflows(s.card);
    const scale = parseFloat(styleOf(s, s.card).fontSize) / 13 || 1;
    if (!over() || !wantsRoom(fullOf(s.box, s.doc), s.view, scale)) return;
    for (const v of TAKES) if (over()) setTakes(s.card, v);
    if (!s.card.dataset.commandTakes && overflows(s.box)) {
      setTakes(s.card, 'room top whole');
      if (!fitsWhole(s)) setTakes(s.card, '');
    }
  }
  /* Puts the row away and lets the box take its spare line again, as before the command first showed. */
  function unheld(s) {
    s.box.removeAttribute('data-full');
    s.shown = false;
    s.state = null;
    s.row.hidden = true;
    paintHold(s, null);
  }
  /* Marks how the row stands held (rowHold), or not held (`h` null): sunk under the floor by --sunk, with a foot drawn
     where it shows while some of it is kept (data-sunk, data-no-foot); over the box's end (data-covers); with under
     half a line of the box over it (data-sliver); under a box that ends over the floor (data-risen). Its button leaves
     the tab order while none of the row is kept, and the wheel is stepped while the card is low. */
  function paintHold(s, h) {
    s.sunk = h ? h.sunk : 0;
    s.low = !!h && h.low;
    if (s.sunk > 0) s.row.style.setProperty('--sunk', `${s.sunk}px`); else s.row.style.removeProperty('--sunk');
    s.row.toggleAttribute('data-sunk', s.sunk > 0);
    s.row.toggleAttribute('data-no-foot', !!h && h.kept === 0);
    s.row.toggleAttribute('data-covers', !!h && h.covers);
    s.row.toggleAttribute('data-sliver', !!h && h.sliver);
    if (h && h.risen) s.row.dataset.risen = h.risen; else delete s.row.dataset.risen;
    if (h && h.kept === 0) s.more.tabIndex = -1; else s.more.removeAttribute('tabindex');
  }

  function drawEnd(s) {
    const width = endWidth(s.box.offsetWidth, parseFloat(styleOf(s, s.box).fontSize) || 13);
    const key = `${width}\n${s.text}`;
    if (s.endKey === key) return;
    s.endKey = key;
    const pieces = endLines(s.text, width);
    for (const e of s.ends) e.remove();
    s.ends = pieces.map((p, i) => {
      const line = s.doc.createElement('div');
      line.className = 'cmd-end';
      line.setAttribute('aria-hidden', 'true');
      const words = s.doc.createElement('span');
      if (pieces.length === 3 && i === 1) words.className = 'cmd-end-count';
      const cut = p.startsWith(END_CUT);
      words.append(...(cut ? [END_CUT] : []), ...endWords(cut ? p.slice(END_CUT.length) : p).map((r) => {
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
  function paintRow(s, st) {
    const w = rowWords(st);
    s.row.hidden = false;
    s.row.toggleAttribute('data-below', st.below > 0);
    s.row.toggleAttribute('data-goes-on', st.goesOn);
    s.row.style.setProperty('--in-view', `${st.inView}px`);
    if (s.words.textContent !== w.words) s.words.textContent = w.words;
    if (w.label) s.more.setAttribute('aria-label', w.label); else s.more.removeAttribute('aria-label');
    if (w.disabled) s.more.setAttribute('aria-disabled', 'true'); else s.more.removeAttribute('aria-disabled');
    s.arrow.className = w.arrow ? `cmd-more-arrow cc-arrow-${w.arrow}` : 'cmd-more-arrow';
    s.arrow.hidden = !w.arrow;
    s.fadeEl.hidden = !(st.left > 0 || st.fade > 0);
    s.fadeEl.style.setProperty('--left', `${st.left}px`);
    s.fadeEl.style.opacity = String(st.fade);
    drawEnd(s);
  }
  /* Holds the box to its 40% once it is over, and shows the row once a line reaches under the box; the row then stays
     until the card is laid out again. */
  function update(s) {
    if (!s.box.isConnected) return;
    if (overflows(s.box)) s.box.setAttribute('data-full', '');
    const of = () => { const m = measures(s); return { ...rowState(m), hold: m.hold }; };
    let st = of();
    if (!s.shown && st.below === 0) { s.row.hidden = true; return; }
    const hidden = s.row.hidden;
    s.shown = true;
    s.state = st;
    paintRow(s, st);
    /* A row not shown until now took no room from the box, which gives way to it (flex-shrink), nor had a height to hold
       it by: the lines are counted again with it shown, in the same task, so no frame shows the first count. */
    if (hidden) { st = of(); s.state = st; paintRow(s, st); }
    paintHold(s, st.hold);
  }
  /* Lays the card out for its view: on a new command, and once the view, the card's width or its text size changes while
     the box and the card are at their tops, the takes again, and the row away unless the focus is on the card. A card not
     yet on the page is laid out once it is. */
  function measure(s, anew) {
    if (!s.box.isConnected) { s.anew = s.anew || anew; return; }
    const view = viewNow(s);
    if (view !== s.view) { s.view = view; s.card.style.setProperty('--view', `${view}px`); }
    const shape = `${view} ${s.card.offsetWidth} ${styleOf(s, s.card).fontSize}`;
    const moved = shape !== s.shape;
    s.shape = shape;
    if (anew || moved) {
      paintUnder(s.card, view, s.doc);
      const still = s.box.scrollTop === 0 && s.card.scrollTop === 0;
      if (anew || (still && !s.card.contains(s.doc.activeElement))) unheld(s);
      if (anew || still) takes(s);
    }
    update(s);
    markLast(s.card);
  }
  function soon(s, anew) {
    s.anew = s.anew || !!anew;
    if (s.frame) return;
    const win = s.doc.defaultView;
    const run = () => { s.frame = 0; const a = s.anew; s.anew = false; measure(s, a); };
    s.frame = win.requestAnimationFrame ? win.requestAnimationFrame(run) : win.setTimeout(run, 0);
  }

  /* Scrolls the box by `by`, or the card while the row covers the box's end. */
  function scrollBy(s, by) {
    const covered = s.box.getBoundingClientRect().bottom - s.row.getBoundingClientRect().top;
    if (covered > 2) s.card.scrollTop += Math.min(by, covered);
    else s.box.scrollTop += by;
  }
  function pageDown(s) {
    const line = lineOf(s);
    const lines = linesOf(s.box, s.doc);
    const top = Math.max(s.box.getBoundingClientRect().top, areaOf(s).top);
    const over = s.row.getBoundingClientRect().top - top;
    scrollBy(s, pageStep(over, line, (step) => offsetAt(lines, top + s.box.clientTop + step, line)[0]));
  }
  /* Down or Up on the button: the rest of the line the row cuts, or of the line over the box's top. */
  function lineKey(s, down) {
    const was = s.box.scrollTop + s.card.scrollTop;
    const line = lineOf(s);
    const lines = linesOf(s.box, s.doc);
    const b = s.box.getBoundingClientRect();
    const top = Math.max(b.top, areaOf(s).top);
    const bottom = Math.min(b.bottom, s.row.getBoundingClientRect().top);
    if (down) {
      const cut = lines[firstAt(lines, bottom + 1, 'bottom')];
      scrollBy(s, lineStep(cut ? cut.getBoundingClientRect().bottom - bottom : null, line));
    } else {
      const over = lines[firstAt(lines, top - 1, 'top') - 1];
      const by = lineStep(over ? top - over.getBoundingClientRect().top : null, line);
      if (s.box.scrollTop > 0) s.box.scrollTop -= by;
      else s.card.scrollTop -= by;
    }
    return s.box.scrollTop + s.card.scrollTop !== was;
  }
  /* Whether `target`, outside the box, is inside a box of its own, between it and the card, that can still scroll the
     way the wheel goes (`up`); the wheel is then left to that box. */
  function scrollsOwn(s, target, up) {
    for (let e = target; e && e !== s.card; e = e.parentElement) {
      if (e.scrollHeight <= e.clientHeight + 1) continue;
      const y = styleOf(s, e).overflowY;
      if ((y === 'auto' || y === 'scroll') && (up ? e.scrollTop > 0 : e.scrollTop + e.clientHeight < e.scrollHeight - 1)) return true;
    }
    return false;
  }
  /* Over a low card, except over its answers, the wheel is stepped between the box and the card (wheelStep); a wheel
     that only goes sideways a little does nothing. */
  function wheel(s, e) {
    const h = s.state && s.state.hold;
    if (!s.low || !h || s.row.hidden || !e.cancelable || e.ctrlKey || e.shiftKey) return;
    const target = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement;
    const inBox = !!target && s.box.contains(target);
    const up = e.deltaY < 0;
    if (!inBox && target && (target.closest('.perm-actions') || scrollsOwn(s, target, up))) return;
    if (e.deltaY === 0) { if (Math.abs(e.deltaX) <= 2) e.preventDefault(); return; }
    const lines = linesOf(s.box, s.doc);
    const line = lineOf(s);
    const boxEnd = s.box.scrollTop + s.box.clientHeight >= s.box.scrollHeight - 2;
    const step = wheelStep({ up, inBox, dy: e.deltaY, dx: e.deltaX, mode: e.deltaMode, dpr: s.doc.defaultView.devicePixelRatio, line,
      offsetAt: (y) => offsetAt(lines, y, line), box: s.box.getBoundingClientRect(), rowTop: s.row.getBoundingClientRect().top,
      top: areaOf(s).top + (parseFloat(styleOf(s, s.card).paddingTop) || 0), floor: h.floor, kept: h.kept, cardScroll: s.card.scrollTop, boxScroll: s.box.scrollTop, boxEnd });
    if (!step) return;
    const was = s.box.scrollTop + s.card.scrollTop;
    if (step.card) s.card.scrollTop += step.card;
    if (step.box) s.box.scrollTop += step.box;
    if (s.box.scrollTop + s.card.scrollTop !== was || !(inBox || up || boxEnd)) e.preventDefault();
  }

  function start(card, box, doc) {
    const el = (tag, cls) => { const e = doc.createElement(tag); if (cls) e.className = cls; return e; };
    const s = { card, box, doc, text: null, view: null, shape: '', shown: false, state: null, ends: [], endKey: '', frame: 0, anew: false, sunk: 0, low: false,
      row: el('div', 'cmd-row'), more: el('button', 'cmd-more'), words: el('span', 'cmd-more-words'), arrow: el('span', 'cmd-more-arrow'),
      label: el('span', 'cmd-end-label'), fadeEl: el('span', 'cmd-top-fade') };
    s.more.type = 'button';
    s.more.dataset.moreLines = '';
    s.arrow.setAttribute('aria-hidden', 'true');
    s.label.setAttribute('aria-hidden', 'true');
    s.label.textContent = 'End of command';
    s.fadeEl.hidden = true;
    s.more.append(s.words, s.arrow);
    s.row.append(s.more, s.label, s.fadeEl);
    s.row.hidden = true;
    box.after(s.row);
    s.more.addEventListener('click', () => {
      const st = s.state;
      if (!st || !rowWords(st).arrow) return;
      if (st.below > 0) pageDown(s);
      else { s.box.scrollTop = 0; s.card.scrollTop = 0; }
      update(s);
    });
    s.more.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
      if (s.state && lineKey(s, e.key === 'ArrowDown')) { e.preventDefault(); update(s); }
    });
    /* A box that takes the focus but not typing scrolls by a line with Down and Up too, while the row shows. */
    box.addEventListener('keydown', (e) => {
      if (e.target !== box || box.isContentEditable || s.row.hidden || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
      if (s.state && lineKey(s, e.key === 'ArrowDown')) { e.preventDefault(); update(s); }
    });
    /* A press on the row but its button puts the focus in the box, and in one the user can type in, the caret after the
       command's last word with the box and the card scrolled to its end. */
    s.row.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || s.more.contains(e.target)) return;
      e.preventDefault();
      if (typeof box.focus === 'function' && box.getAttribute('role') === 'textbox') box.focus({ preventScroll: true });
      if (!box.isContentEditable) return;
      const walk = doc.createTreeWalker(box, 4);
      let last = null;
      for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.data.trim()) last = n;
      const sel = doc.getSelection && doc.getSelection();
      if (!last || !sel) return;
      sel.collapse(last, last.data.trimEnd().length);
      box.scrollTop = box.scrollHeight;
      scrollBy(s, box.scrollHeight);
    });
    /* The click that ends that press leaves the focus in the box, which a click on the log's empty room would give back
       to the message box (chat.js). */
    s.row.addEventListener('click', (e) => {
      if (e.button === 0 && !s.more.contains(e.target) && box.getAttribute('role') === 'textbox') e.preventDefault();
    });
    /* What the user types changes the lines and the command's end. */
    box.addEventListener('input', () => { s.text = textOf(box); update(s); });
    box.addEventListener('scroll', () => soon(s), { passive: true });
    card.addEventListener('scroll', () => soon(s), { passive: true });
    card.addEventListener('wheel', (e) => wheel(s, e), { passive: false });
    held.set(box, s);
    return s;
  }
  function stop(s) {
    if (s.watch) s.watch.disconnect();
    s.watch = null;
    if (s.rows) s.rows.disconnect();
    s.rows = null;
    unheld(s);
    setTakes(s.card, '');
    clearUnder(s.card);
    s.card.style.removeProperty('--view');
    s.view = null;
    s.shape = '';
    s.text = null;
  }
  /*
   * Holds the command in box `box` of request card `card` (a page's document `doc`) while the card waits for its answer
   * and the box shows a command: the box gets its view and its row; any other card, or one answered, lets go of it.
   */
  function paint(card, box, doc) {
    let s = box ? held.get(box) : null;
    const on = !!card && !!box && !!doc && !card.classList.contains('settled') && !box.hidden && box.classList.contains('mono') && !!box.textContent;
    if (!on) { if (s && s.text !== null) stop(s); return; }
    if (!s) s = start(card, box, doc);
    /* The card, the box, the row, the log and the bar under it: any of them resized can change the view or what shows. */
    if (!s.watch && typeof doc.defaultView.ResizeObserver === 'function') {
      s.watch = new doc.defaultView.ResizeObserver(() => soon(s));
      for (const e of [card, box, s.row, doc.getElementById('log'), doc.getElementById('bottom')]) if (e) s.watch.observe(e);
    }
    /* A row the log gains or loses can end or begin a log of requests alone, which the view depends on (asksOnly). */
    if (!s.rows) s.rows = watchRows(doc, () => soon(s));
    const text = textOf(box);
    if (s.text !== text) {
      s.text = text;
      box.scrollTop = 0;
      soon(s, true);
    } else soon(s);
  }

  return { OVER_TOP, ROOM_SLACK, END_LEAST, END_CUT, TAKES, LINES, UNDER, BLOCKS, stepsOf, markLast, paintUnder, clearUnder, viewOf, underOf, innerOf, jumpOf, asksOnly, asksTop, watchRows, viewFor, wantsRoom, endWidth, endPiece, endLines, endWords,
    firstAt, offsetAt, rowState, rowHold, areaFrom, wheelStep, rowWords, pageStep, lineStep, linesOf, textOf, fullOf, paint };
}));
