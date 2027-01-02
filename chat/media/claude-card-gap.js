// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code page's request card waiting in the log needs from the bar under the log to stand 6px over the
 * message box, as the Claude Code panel's new look holds its card (media/claude-card-gap.css); and what the button to
 * the latest message needs to stand 8px over such a card, on a Claude Code page, on an OpenCode page, whose request or
 * question waits in the log on the bar with no gap of its own, and on a Codex page, whose approval or plan waits there
 * the same way while the message box is hidden under it (codex-chrome.css). The tests require this file; the page loads
 * it as window.ClaudeCardGap, and it starts itself there on the pages HELD names.
 *
 * - HELD: the rows a page holds at the log's foot while they wait, by the page's agent: a Claude Code page's request
 *   card (its questions wait in the message box's place), an OpenCode or Antigravity page's request card or question,
 *   and a Codex page's request card (its questions and forms wait over the box, in the dock; one it holds back while
 *   another is shown is hidden, media/codex-timeline.js holdAsk). An Antigravity page has no rule of its own for the bar's
 *   mark or the button's height; it is followed for NEXT.
 * - heldCard: the row of those `kinds` (a Claude Code page's by default) in the log that waits for its answer, not
 *   settled and not hidden, null while there is none.
 * - follow: marks the bar (#bottom) with HOLDS while the log holds such a card, and gives the button to the latest
 *   message (#toBottom) the height of the cards waiting as HEIGHT and their number less one as MORE, which the sheet
 *   stands the button over them with, the gap between each two counted once; again as the log gains or loses a row, as
 *   a card there changes its classes or is hidden or shown, and as a card waiting is resized. The heights are the ones
 *   the resize observer gives (each card's border box), so no layout is read here. It also gives each card waiting and
 *   the button REST: the fraction of a pixel by which the bar's height exceeds the whole pixels the page made the log's
 *   bottom padding (media/chat.js floatH, the bar's offsetHeight); the last card stands on it. The bar's box and the
 *   lines in it are laid out in fractions of a pixel (a line of 13px text is 19.5px high), so without it the card would
 *   stand up to half a pixel off its 6px. Both are read as the resize observer reports the bar, when the page is already
 *   laid out.
 * - heldCards: every such row, in the log's order. Requests waiting at once all come after the log's other rows, one
 *   after the other (chat-log.css); follow marks each of them but the last with NEXT, which has another one under it,
 *   so that the sheet can end it over the next one rather than reaching into the bar's strip as the last one does, and
 *   gives it UNDER, the height of the ones under it, and UNDER_N, their number: the sheet holds it that far over its
 *   sticky place, so that as the log scrolls each stays over the ones under it, where it stands at the log's end, and
 *   the last one, lifted onto the bar, is never laid over the one before it. While several wait, the keys answer the
 *   one with the focus in it, else the first (media/chat.js openPermission()); follow marks the answers of each of the
 *   others with IDLE, again as the focus moves, and the sheet draws none of them lit (claude-look.css).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.ClaudeCardGap = api;
    const doc = root.document;
    if (doc && doc.body && api.HELD[doc.body.dataset.agent]) api.follow(doc, root.MutationObserver, root.ResizeObserver);
  }
}(typeof self !== 'undefined' ? self : this, () => {
  const HOLDS = 'cc-holds-card';
  const HEIGHT = '--cc-held-card';
  const REST = '--cc-bar-rest';
  const NEXT = 'data-cc-card-next';
  const IDLE = 'data-cc-idle';
  const UNDER = '--cc-under';
  const UNDER_N = '--cc-under-n';
  const MORE = '--cc-held-more';

  const HELD = Object.freeze({ 'Claude Code': Object.freeze(['permission']), OpenCode: Object.freeze(['permission', 'question']), Codex: Object.freeze(['permission']),
    Antigravity: Object.freeze(['permission', 'question']) });

  const isCard = (e, kinds = HELD['Claude Code']) => !!e && e.nodeType === 1 && !!e.classList && kinds.some((k) => e.classList.contains(k));

  /* The rows of `kinds` in log `log` waiting for their answer, in its order. */
  function heldCards(log, kinds = HELD['Claude Code']) {
    if (!log || !log.children) return [];
    return Array.from(log.children).filter((e) => isCard(e, kinds) && !e.classList.contains('settled') && !e.hidden);
  }
  /* The first of them, or null. */
  function heldCard(log, kinds = HELD['Claude Code']) {
    return heldCards(log, kinds)[0] || null;
  }

  /* The border box height a resize observer's entry `entry` gives, or null. */
  function heightOf(entry) {
    const box = entry && entry.borderBoxSize;
    const size = Array.isArray(box) ? box[0] : box;
    return size && typeof size.blockSize === 'number' ? size.blockSize : null;
  }

  /* The fraction of a pixel by which the bar's `height` (its border box) exceeds `whole`, the whole pixels it is laid
     out at, as a length; '' for none or for an unknown height. */
  function restOf(height, whole) {
    if (typeof height !== 'number' || typeof whole !== 'number' || !Number.isFinite(height - whole)) return '';
    const r = Math.round((height - whole) * 1000) / 1000;
    return r ? `${r}px` : '';
  }

  /* Follows page `doc`'s log with `Mutations` (a MutationObserver) and `Sizes` (a ResizeObserver). Returns { card, stop },
     or null on a page without a log or a bar. */
  function follow(doc, Mutations, Sizes) {
    const log = doc && doc.getElementById('log');
    const bar = doc && doc.getElementById('bottom');
    if (!log || !bar || !bar.classList) return null;
    const kinds = (doc.body && doc.body.dataset && HELD[doc.body.dataset.agent]) || HELD['Claude Code'];
    const jump = doc.getElementById('toBottom');
    const px = (n) => `${Math.round(n * 1000) / 1000}px`;
    let rest = '';
    const put = (e, name, v) => {
      if (!e || !e.style || e.style.getPropertyValue(name) === v) return;
      if (v) e.style.setProperty(name, v);
      else e.style.removeProperty(name);
    };
    const mark = (e, name, on) => { if (e && typeof e.toggleAttribute === 'function') e.toggleAttribute(name, on); };
    /* The cards waiting, in the log's order, and the height each was last reported at. */
    let cards = [];
    const heights = new Map();
    /* A card's answers, which IDLE marks. */
    const answersOf = (e) => (e && typeof e.querySelector === 'function' ? e.querySelector('.perm-actions') : null);
    /* With `at` the element with the focus, the answers of every card waiting but the one the keys answer are marked. */
    const keys = (at) => {
      const own = cards.length > 1 && at ? cards.find((e) => typeof e.contains === 'function' && e.contains(at)) : null;
      const answered = own || cards[0];
      for (const e of cards) mark(answersOf(e), IDLE, cards.length > 1 && e !== answered);
    };
    /* The focus moving into a card or out of it: focusin names where it goes, focusout where it goes next (none for the
       page itself, the keys then answering the first). */
    const onFocus = (ev) => keys(ev.type === 'focusin' ? ev.target : ev.relatedTarget);
    const listens = typeof doc.addEventListener === 'function';
    if (listens) { doc.addEventListener('focusin', onFocus, true); doc.addEventListener('focusout', onFocus, true); }
    /* Each card's height of the ones under it and their number, and the button's height of them all; the height of one
       not yet reported counts as none, and the button has none until the first one's is. */
    const paint = () => {
      let under = 0;
      for (let i = cards.length - 1; i >= 0; i--) {
        const last = i === cards.length - 1;
        put(cards[i], UNDER, last ? '' : px(under));
        put(cards[i], UNDER_N, last ? '' : String(cards.length - 1 - i));
        under += heights.get(cards[i]) || 0;
      }
      const known = cards.length > 0 && heights.has(cards[0]);
      put(jump, HEIGHT, known ? px(under) : '');
      put(jump, MORE, known && cards.length > 1 ? String(cards.length - 1) : '');
    };
    const sizes = typeof Sizes === 'function' ? new Sizes((entries) => {
      const all = Array.from(entries || []);
      const foot = all.filter((e) => e.target === bar).pop();
      if (foot) {
        rest = restOf(heightOf(foot), bar.offsetHeight);
        put(jump, REST, rest);
        for (const e of cards) put(e, REST, rest);
      }
      for (const e of all) {
        const h = heightOf(e);
        if (e.target !== bar && h !== null && cards.includes(e.target)) heights.set(e.target, h);
      }
      paint();
    }) : null;
    if (sizes) sizes.observe(bar);
    const sync = () => {
      const all = heldCards(log, kinds);
      for (const e of cards) {
        if (all.includes(e)) continue;
        if (sizes) sizes.unobserve(e);
        heights.delete(e);
        for (const name of [REST, UNDER, UNDER_N]) put(e, name, '');
        mark(e, NEXT, false);
        mark(answersOf(e), IDLE, false);
      }
      for (const e of all) {
        if (cards.includes(e)) continue;
        put(e, REST, rest);
        if (sizes) sizes.observe(e);
      }
      all.forEach((e, i) => mark(e, NEXT, i < all.length - 1));
      cards = all;
      keys(doc.activeElement);
      paint();
      if (bar.classList.contains(HOLDS) !== cards.length > 0) bar.classList.toggle(HOLDS, cards.length > 0);
    };
    /* Each card is watched for its classes and its hidden attribute once, as it comes into the log. */
    const seen = new WeakSet();
    let marks = null;
    const watch = (e) => {
      if (!marks || !isCard(e, kinds) || seen.has(e)) return;
      seen.add(e);
      marks.observe(e, { attributes: true, attributeFilter: ['class', 'hidden'] });
    };
    if (typeof Mutations === 'function') {
      marks = new Mutations((records) => {
        for (const r of Array.from(records || [])) for (const n of Array.from(r.addedNodes || [])) watch(n);
        sync();
      });
      marks.observe(log, { childList: true });
      for (const e of Array.from(log.children)) watch(e);
    }
    sync();
    return {
      card: () => cards[0] || null,
      stop: () => {
        if (marks) marks.disconnect();
        if (sizes) sizes.disconnect();
        if (listens) { doc.removeEventListener('focusin', onFocus, true); doc.removeEventListener('focusout', onFocus, true); }
        for (const e of cards) {
          for (const name of [REST, UNDER, UNDER_N]) put(e, name, '');
          mark(e, NEXT, false);
          mark(answersOf(e), IDLE, false);
        }
        cards = [];
        heights.clear();
        for (const name of [REST, HEIGHT, MORE]) put(jump, name, '');
        bar.classList.remove(HOLDS);
      },
    };
  }

  return { HOLDS, HEIGHT, REST, NEXT, IDLE, UNDER, UNDER_N, MORE, HELD, heldCard, heldCards, heightOf, restOf, follow };
}));
