// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code or OpenCode request card on a view under 360px, risen as the Claude Code panel's new look raises its card
 * there, for the chat page (media/claude-command-cap.js calls paint each time it marks a card's last block, for a card
 * with a command or without one; the look is media/claude-view-under.css). The tests require this file; the page loads
 * it as window.ClaudeCardRise before claude-command-cap.js.
 *
 * - A card rises (`data-rises`) while its view itself is under 360 (not the 360 a card under 400 is given while it is
 *   over its room), it is open and over the message box (not folded to its title, not in the box's place), the focus is
 *   not on a row of the log, and laid out within its room it is over that room. Risen, its height may reach up to 2px
 *   under the top of the log (`--risen`, worked out from its foot), as the panel's card reaches over its messages up to
 *   2px under its head.
 * - The card is given the height its answers take at its foot with the margin over them (`--answers`), for the row
 *   under a command's box to stop over them while what is over the answers scrolls.
 * - The focus going to a row of the log takes the rise off, as the panel's card stops rising once the focus is in its
 *   messages.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeCardRise = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const RISES = 'data-rises';
  /* How far under the top of the log a risen card's top may reach. */
  const GAP = 2;
  /* The view under which a card rises, at the chat's 13px; with a larger text the step grows with it, up to 600. */
  const LOW = 360;

  /* Whether view `view` of a card whose text is `scale` times 13px is under the step a card rises under. */
  const lowView = (view, scale = 1) => view > 0 && (view < LOW || view < Math.min(LOW * scale, 600));
  /* Whether the focus on page `doc` is on a row of log `log` other than card `card`. */
  function onRow(doc, log, card) {
    const active = doc.activeElement;
    return !!active && !!log && active !== log && log.contains(active) && !card.contains(active);
  }
  /* Whether card `card` may rise: open, over the message box or on a page without card states, not answered. */
  function mayRise(card) {
    const state = card.getAttribute('data-card-state');
    return !card.classList.contains('folded') && !card.classList.contains('settled') && (state === null || state === 'over');
  }
  /* The height of card `card`'s answers with the margin over them, which the row under its command's box stops over. */
  function answersOf(card, win) {
    const answers = card.querySelector(':scope > .perm-actions');
    if (!answers || answers.hidden) return 0;
    return answers.offsetHeight + (parseFloat(win.getComputedStyle(answers).marginTop) || 0);
  }
  const listening = new WeakSet();
  /* Takes the rise off the risen cards of page `doc` once the focus goes to a row of its log. */
  function listen(doc) {
    if (listening.has(doc) || typeof doc.addEventListener !== 'function') return;
    listening.add(doc);
    doc.addEventListener('focusin', () => {
      const log = doc.getElementById('log');
      if (!log) return;
      for (const card of log.querySelectorAll(`:scope > .permission[${RISES}]`)) if (onRow(doc, log, card)) card.removeAttribute(RISES);
    });
  }
  /* Raises request card `card` or lets it down, from its view (`--view`, claude-command-cap.js) and how it is laid out
     within its room, and gives it the height of its answers. */
  function paint(card) {
    const doc = card && card.ownerDocument;
    const win = doc && doc.defaultView;
    if (!win || !card.style || typeof card.style.getPropertyValue !== 'function' || !card.classList) return;
    listen(doc);
    const log = doc.getElementById('log');
    const view = parseFloat(card.style.getPropertyValue('--view'));
    const scale = (parseFloat(win.getComputedStyle(card).fontSize) || 13) / 13;
    card.removeAttribute(RISES);
    const rises = lowView(view, scale) && mayRise(card) && !onRow(doc, log, card) && card.scrollHeight - card.clientHeight > 1;
    if (rises) {
      const top = log ? log.getBoundingClientRect().top : 0;
      card.style.setProperty('--risen', `${Math.max(0, card.getBoundingClientRect().bottom - top - GAP)}px`);
      card.setAttribute(RISES, '');
    } else {
      card.style.removeProperty('--risen');
    }
    card.style.setProperty('--answers', `${answersOf(card, win)}px`);
  }
  return { RISES, GAP, LOW, lowView, mayRise, paint };
}));
