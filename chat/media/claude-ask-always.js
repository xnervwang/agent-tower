// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The second answer on a Claude Code question card, below Submit answer. The Claude Code panel's card shows it when
 * the program's request suggests a permission to keep (the question's `grant`, src/engines/contract.js); its label is
 * "Yes, and don't ask again", or the grant described in the words of a request's second answer (ChatPage.allowLabel).
 * Pressing it submits the answers given so far, even none, and keeps the grant: the message to the host says `always`
 * and, when the request offers places, names where the grant is saved (the place last chosen for a grant, else the one
 * the request suggests, ChatPage.firstPlace), as the panel's card does for its second answer. A card whose request
 * suggests nothing has no second answer, and the program sends no suggestion with the questions it asks. media/chat.js
 * creates the button (make), updates it (paint) and adds its fields to the card's answer (sent); the look is in
 * media/claude-ask-always.css. The tests require this file; the page loads it as window.ClaudeAskAlways before
 * chat.js.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ClaudeAskAlways = factory();
}(typeof self !== 'undefined' ? self : this, () => {
  /* The panel's label for a second answer that does not name what it grants. */
  const WORDS = "Yes, and don't ask again";
  /* Marks the card while it shows the second answer: the sheet puts the answer on a row of its own and takes that
     row's height from the questions' box (claude-ask-room.css), so that the box scrolls and the card does not. */
  const MARK = 'data-always';

  /* Creates the button of question card `entry` (chat.js ccAskCard) with the page's `el`, after the main button and
     hidden until paint shows it; `press` runs on a click, or on Enter or Space while the button has the focus. */
  function make(el, entry, press) {
    const b = el('button', 'q-always', WORDS);
    b.type = 'button';
    b.hidden = true;
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!b.hidden && !b.disabled) press();
    });
    entry.submit.after(b);
    return b;
  }

  /* Where the grant of question `item` is saved: of the places its request offers (ChatPage.grantPlaces), the one last
     chosen for a grant (`kept`), else the one it suggests, picked by `P.firstPlace`; '' when it offers none. */
  function placeOf(item, P, kept) {
    const g = item && item.grant;
    if (!g || !P) return '';
    const places = P.grantPlaces(g);
    return places.length ? P.firstPlace(places, kept, g.allowSession && g.allowSession.destination) : '';
  }

  /* The label of the second answer to question `item` on agent `agent`'s page, with the grant saved at `place`. */
  function wordsOf(item, P, agent, place) {
    const g = item && item.grant;
    const named = g && P ? P.allowLabel(g, agent, place) : null;
    return named && named.text ? named.text : WORDS;
  }

  /* Shows the button `b` of question card `entry` for `item` while it waits and offers a second answer, with its
     words; hides it otherwise. `o` is { P, agent, kept }: the page's ChatPage, its agent and the place last chosen. */
  function paint(b, entry, item, o) {
    if (!b) return;
    const on = !!(item && item.grant && !item.decision);
    b.hidden = !on;
    entry.el.toggleAttribute(MARK, on);
    if (!on) return;
    if (!entry.sent) b.disabled = false;
    const words = wordsOf(item, o.P, o.agent, placeOf(item, o.P, o.kept));
    if (b.textContent !== words) b.textContent = words;
  }

  /* The fields the second answer adds to the card's message for `item`: { always, destination? }. */
  function sent(item, P, kept) {
    const place = placeOf(item, P, kept);
    return { always: true, ...(place ? { destination: place } : {}) };
  }

  return { WORDS, MARK, make, placeOf, wordsOf, paint, sent };
}));
