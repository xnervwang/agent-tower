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
 *   not on a row of the log, and laid out within its room it is over that room, but would not be once what is over its
 *   answers gave way down to the least the panel keeps of it (lowestOf): the panel raises its card only while the part
 *   over its answers, which gives way first, takes what the card is over by. Risen, its height may reach up to 2px under
 *   the top of the log (`--risen`, worked out from its foot), as the panel's card reaches over its messages up to 2px
 *   under its head.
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
  /* The least the panel keeps under 360 of the part of card `card` over its answers: its title with the room under it,
     at most 7.5 of its lines, and for a command 1.8 lines or, more, the command's first rows up to four and its box's
     edges, at most 3.85 lines. For a file's change, also its folder line, the change and the row under it with their
     margins: none of them gives way (claude-box-cap.css keeps every block but the change from shrinking, and
     claude-view-under.css keeps 3.4 em of the change under 400), and a card risen without them is still over its
     height, its answers scrolled over the row. paint reads this while the card is over its room, where the change is
     already down to what it keeps. */
  function lowestOf(card, win) {
    const px = (v) => parseFloat(v) || 0;
    const em = px(win.getComputedStyle(card).fontSize) || 13;
    const title = card.querySelector(':scope > .perm-title');
    const head = Math.min(title ? (title.offsetHeight || 0) + px(win.getComputedStyle(title).marginBottom) : 0, 7.5 * em);
    const box = card.querySelector(':scope > .perm-what.mono');
    const change = card.querySelector(':scope > .perm-diff');
    if ((!box || box.hidden) && change && !change.hidden) {
      let kept = 0;
      for (const e of card.querySelectorAll(':scope > .cc-file-line, :scope > .perm-diff, :scope > .box-row')) {
        if (e.hidden || !e.offsetHeight) continue;
        const s = win.getComputedStyle(e);
        kept += e.offsetHeight + px(s.marginTop) + px(s.marginBottom);
      }
      return head + kept;
    }
    if (!box || box.hidden) return head;
    const b = win.getComputedStyle(box);
    const rows = Math.min(Math.max(0, (box.scrollHeight || 0) - 2 * px(b.paddingTop)), 4 * px(b.lineHeight));
    return head + Math.max(1.8 * em, Math.min(rows + 6, 3.85 * em));
  }
  /* Whether card `card`, laid out within its room, would hold all of itself once the part over its answers gave way down
     to its least: its height inside its edge, less its padding, its answers with the margin over them and why the
     agent asks, which stands outside that part, leaves that least. */
  function givesWay(card, win) {
    const px = (v) => parseFloat(v) || 0;
    const c = win.getComputedStyle(card);
    const reason = card.querySelector(':scope > .perm-reason');
    const why = reason && !reason.hidden ? (reason.offsetHeight || 0) + px(win.getComputedStyle(reason).marginTop) + px(win.getComputedStyle(reason).marginBottom) : 0;
    const left = card.clientHeight - px(c.paddingTop) - px(c.paddingBottom) - answersOf(card, win) - why;
    return left >= lowestOf(card, win) - 0.5;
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
    const rises = lowView(view, scale) && mayRise(card) && !onRow(doc, log, card) && card.scrollHeight - card.clientHeight > 1 && givesWay(card, win);
    if (rises) {
      const top = log ? log.getBoundingClientRect().top : 0;
      card.style.setProperty('--risen', `${Math.max(0, card.getBoundingClientRect().bottom - top - GAP)}px`);
      card.setAttribute(RISES, '');
    } else {
      card.style.removeProperty('--risen');
    }
    card.style.setProperty('--answers', `${answersOf(card, win)}px`);
  }
  return { RISES, GAP, LOW, lowView, mayRise, lowestOf, givesWay, paint };
}));
