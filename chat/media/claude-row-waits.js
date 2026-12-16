// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A call's row that draws a file's change (an edit, a write, a patch) on a Claude Code or OpenCode page while its own
 * permission request waits with its card open, as the Claude Code panel's new look holds such a row: its head opens
 * nothing, so it is no button, takes no focus, says nothing of being open or shut and has no arrow, and the change under
 * it is not shown while the card shows it (claude-row-waits.css). The card folded to its title, or answered, gives the
 * row back as it was. The page paints a row with it in fill (media/chat.js) and draws the row again as the card folds,
 * unfolds or is answered; the tests require this file; the page loads it as window.ClaudeRowWaits before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeRowWaits = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The class of such a row. */
  const HELD = 'waits-card';

  /* Whether the row of call `item` is held: a call that runs with a change of its own and waits on a permission request
     (view-model `permissionItem`), the request `ask` neither answered nor folded. `ask` is { decided, folded } for the
     request's card, or null while the page has not drawn that card yet, which shows open once it is drawn. */
  function holds(item, ask) {
    if (!item || item.kind !== 'tool' || item.state !== 'running' || !item.permissionItem || !item.change) return false;
    return !(ask && (ask.decided || ask.folded));
  }

  /* Paints row `entry` ({ el, head }) as held or not. Held, its head loses its button role, its place in the tab order,
     its aria-expanded and its hover title, and its arrow is hidden; given back, the head is a button in the tab order
     again with its arrow. The caller sets aria-expanded and the title before, as it does for any row. */
  function paint(entry, held) {
    const head = entry && entry.head;
    if (!head) return;
    entry.el.classList.toggle(HELD, !!held);
    const chev = [...head.children].find((c) => c.classList && c.classList.contains('chev'));
    if (held) {
      head.removeAttribute('role');
      head.removeAttribute('tabindex');
      head.removeAttribute('aria-expanded');
      head.removeAttribute('title');
      if (chev) chev.hidden = true;
    } else {
      if (head.getAttribute('role') !== 'button') head.setAttribute('role', 'button');
      if (head.getAttribute('tabindex') !== '0') head.tabIndex = 0;
      if (chev) chev.hidden = false;
    }
  }

  /* Whether the head of row `entry` opens and shuts it on a click. */
  const opens = (entry) => !!entry && !!entry.el && !entry.el.classList.contains(HELD);

  return { holds, paint, opens, HELD };
}));
