// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The second answer of a Claude Code question's card, under Submit answer, as the Claude Code panel's card has it when
 * the program's request suggests something to keep (the question's `grant`, src/engines/contract.js): "Yes, and don't
 * ask again", or what it grants in the words a request's second answer has (ChatPage.allowLabel). Pressed, it answers
 * with the answers given so far, none needed, and keeps the grant: the message to the host says `always`, and names the
 * place the grant goes to when the request offers places (the place last chosen for a grant, else the one the request
 * suggests, ChatPage.firstPlace), as the panel's card sends its second answer. A card whose request suggests nothing has
 * none, and the program sends no suggestion with the questions it asks. media/chat.js makes the button (make), fills it (paint)
 * and adds what it sends to the card's answer (sent); the look is media/claude-ask-always.css. The tests require this
 * file; the page loads it as window.ClaudeAskAlways before chat.js.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ClaudeAskAlways = factory();
}(typeof self !== 'undefined' ? self : this, () => {
  /* The panel's words for a second answer that names nothing it grants. */
  const WORDS = "Yes, and don't ask again";
  /* Marks the card while it shows the second answer: the sheet puts the answer on a row of its own and takes that row
     from the room of the questions' box (claude-ask-room.css), so that the box scrolls rather than the card. */
  const MARK = 'data-always';

  /* The button of question card `entry` (chat.js ccAskCard), made with the page's `el`, after its main button and
     hidden until paint shows it; `press` runs on a click, or on Enter or Space with the focus on it. */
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

  /* Where the grant of question `item` goes: one of the places its request offers (ChatPage.grantPlaces), the one last
     chosen for a grant (`kept`) or else the one it suggests, as `P.firstPlace` picks; '' when it offers none. */
  function placeOf(item, P, kept) {
    const g = item && item.grant;
    if (!g || !P) return '';
    const places = P.grantPlaces(g);
    return places.length ? P.firstPlace(places, kept, g.allowSession && g.allowSession.destination) : '';
  }

  /* The words of the second answer of question `item` on a page of agent `agent`, its grant kept at `place`. */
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

  /* What the second answer adds to the message the card sends for `item`: { always, destination? }. */
  function sent(item, P, kept) {
    const place = placeOf(item, P, kept);
    return { always: true, ...(place ? { destination: place } : {}) };
  }

  return { WORDS, MARK, make, placeOf, wordsOf, paint, sent };
}));
