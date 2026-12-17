// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The foot of a command's output box on a Claude Code page once the box shows the whole output, after its count of
 * more lines or Show more, as the Claude Code panel's new look has it (media/claude-out-fold.css draws its arrow):
 *
 *   foot    the box's button says Show less, its arrow pointing up, with Open in editor at its right (`out-less`)
 *   press   Show less folds the box again, back to its count of more lines, or to Show more while a line of it is cut
 *           short; the button keeps the focus, and the log is scrolled by as much as the box shrank, so that the
 *           button stays where it was in the view. Taken from the keyboard, either way, the button is then scrolled
 *           into the view if it left it.
 *   holds   a held Enter or Space on the button does not fold and unfold the box again with each repeat
 *
 * The page's button (chat.js entry.outMore) is the same element in each of its states, so the focus stays on it.
 * The page loads it as window.ClaudeOutFold.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeOutFold = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The words of the button under a box that shows the whole output, the class that marks it and that of its words. */
  const SHOW_LESS = 'Show less';
  const LESS = 'out-less';
  const WORDS = 'out-words';

  /* Whether `button` is Show less. */
  const isLess = (button) => !!button && button.classList.contains(LESS);

  /*
   * The foot of `entry`'s box (its outMore and outOpen) after the page has set it for the output: while the box shows
   * the `whole` output, Show less and Open in editor; otherwise the button is left as the page set it, no longer Show
   * less.
   */
  function foot(entry, whole) {
    const b = entry.outMore;
    if (!whole) {
      b.classList.remove(LESS);
      return;
    }
    b.classList.add(LESS);
    /* Its words in a part of their own, which a high contrast theme underlines without the arrow after them. */
    if (b.textContent !== SHOW_LESS || !b.firstElementChild) {
      const words = b.ownerDocument.createElement('span');
      words.className = WORDS;
      words.textContent = SHOW_LESS;
      b.replaceChildren(words);
    }
    b.removeAttribute('title');
    b.hidden = false;
    entry.outOpen.hidden = false;
  }

  /*
   * A press of `button`, the foot's button of `entry`'s box, from the `keyboard` or not: `show(all)` has the page show
   * the whole output or fold it. Show less folds it, its foot worked out at once, so that Show more is there for a box
   * that still cuts a line, and the log `scroller` keeps the button where it was; any other press shows it all.
   */
  function press(entry, button, keyboard, show, scroller) {
    const less = isLess(button);
    const top = button.getBoundingClientRect().top;
    show(!less);
    /* The page's lines of a box (claude-out-lines.js), which measure whether one is cut short. */
    const lines = globalThis.ClaudeOutLines;
    if (less && lines) lines.foot(entry);
    if (button.hidden) return;
    button.focus({ preventScroll: true });
    if (less && scroller) {
      const by = button.getBoundingClientRect().top - top;
      if (by) scroller.scrollBy({ top: by, behavior: 'instant' });
    }
    if (keyboard) button.scrollIntoView({ block: 'nearest' });
  }

  /* `button` takes no repeat of a held Enter or Space. */
  function holds(button) {
    button.addEventListener('keydown', (e) => {
      if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
    });
  }

  return { foot, press, holds, isLess, SHOW_LESS, LESS, WORDS };
}));
