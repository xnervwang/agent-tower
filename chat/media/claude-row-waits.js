// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A call's row that draws a file's change (an edit, a write, a patch) on a Claude Code or OpenCode page while its own
 * permission request waits with its card open, as the Claude Code panel's new look holds such a row: its head opens
 * nothing, so it is no button, takes no focus, says nothing of being open or shut and has no arrow, and the change under
 * it is not shown while the card shows it (claude-row-waits.css). The card folded to its title, or answered, gives the
 * row back as it was. With the card folded and the request still waiting, the row opens on its own, once, on its change,
 * a count and an arrow at its right, as the panel's does (freed), and with Open diff in its head for an edit or a
 * write (opensDiff); unfolded, the card holds it again. Once the request is answered, the row of a call whose card was
 * drawn opens the same way at once, before the call's result comes, as the panel's does (answered). The page paints a row
 * with it in fill (media/chat.js) and draws the row again as the card folds, unfolds or is answered; the tests require
 * this file; the page loads it as window.ClaudeRowWaits before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeRowWaits = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The class of such a row. */
  const HELD = 'waits-card';
  /* The class of a row whose request waits with its card folded to its title, or was answered while its call has no
     result yet. */
  const FREED = 'waits-folded';

  /* What the page knows of the card of the request call `item` waits on: { decided, folded } from its entry in `nodes`
     (the page's entries by item id) and `foldedAsks` (the ids of the requests whose cards are folded), or null while
     the call waits on none or the page has not drawn that card yet. */
  function cardOf(item, nodes, foldedAsks) {
    const ask = item && item.permissionItem && nodes ? nodes.get(item.permissionItem) : null;
    return ask && ask.item ? { decided: !!ask.item.decision, folded: (foldedAsks || []).includes(ask.item.requestId) } : null;
  }

  /* Whether the request card `ask` (cardOf) waits folded to its title: a command's row then shows what it runs, as the
     panel's Bash row does under a folded card, though it has no change of its own. */
  const waitsFolded = (ask) => !!ask && !ask.decided && !!ask.folded;

  /* Whether call `item` runs with a change of its own and waits on a permission request (view-model `permissionItem`). */
  const waitsWithChange = (item) => !!item && item.kind === 'tool' && item.state === 'running' && !!item.permissionItem && !!item.change;

  /* Whether the row of call `item` is held: the request `ask` neither answered nor folded. `ask` is { decided, folded }
     for the request's card (cardOf), or null while the page has not drawn that card yet, which shows open once it is
     drawn. */
  function holds(item, ask) {
    if (!waitsWithChange(item)) return false;
    return !(ask && (ask.decided || ask.folded));
  }

  /* Whether the row of call `item` waits on a request whose card `ask` is folded to its title and not answered: the
     panel then opens the row on its change, with the change's count and the arrow at its right, its head a button. */
  function freed(item, ask) {
    return waitsWithChange(item) && !!ask && !ask.decided && !!ask.folded;
  }

  /* Whether that row, on a page in look `look`, has Open diff in its head while it is so freed, as the Claude Code panel's row of
     an edit or a write has it then: on a page in the panel look, for a change that is an edit or a write, the
     button being shown as on any other row of a change (claude-open-diff.css), there only while the row's change is
     open under it.
     It opens the request's change, the file being as it was (src/host/tool-diff.js). */
  function opensDiff(item, ask, look) {
    return look !== 'codex' && freed(item, ask) && (item.change.kind === 'edit' || item.change.kind === 'write');
  }

  /* Whether row `entry` of call `item` shows its change as a freed row does once the request its call waited on is
     answered, while the call runs on without its result: the panel opens such a row at once when the request's card
     was drawn, whatever the answer. `ask` is the card while the call waits (cardOf), which the row notes on `entry`
     as having been drawn. A change the user cut down in the diff before allowing it (the view model's `reviewed`)
     waits for the result, as the panel keeps a row shut whose request was edited. */
  function answered(item, entry, ask) {
    if (!entry) return false;
    if (ask) entry.cardDrawn = true;
    return !!entry.cardDrawn && !!item && item.kind === 'tool' && item.state === 'running' && !item.permissionItem && !!item.change && !item.reviewed;
  }

  /* Paints row `entry` ({ el, head }) as held or not, and as freed (its card folded, or its request answered before
     its call's result) or not. Held, its head loses its button role, its place in the tab order, its aria-expanded
     and its hover title, and its arrow is hidden; given back, the head is a button in the tab order again with its
     arrow. The caller sets aria-expanded and the title before, as it does for any row. */
  function paint(entry, held, folded) {
    const head = entry && entry.head;
    if (!head) return;
    entry.el.classList.toggle(HELD, !!held);
    entry.el.classList.toggle(FREED, !held && !!folded);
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

  return { cardOf, waitsFolded, holds, freed, opensDiff, answered, paint, opens, HELD, FREED };
}));
