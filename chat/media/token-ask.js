// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ask for a token mode over the message box of a chat page, Claude Code's, Codex's or OpenCode's alike, drawn as
 * the banner of Codex's Windows sandbox setup is (codex-composer.css .cx-winsandbox): the token mode's dashboard icon,
 * the question with its detail under it and a Learn More link at the detail's end, and Not now and Choose a Mode... at
 * the right. In a card narrower than 434 pixels, as in the sidebar, the two buttons go under the words, sharing the
 * card's width. While the list of modes is open (`busy`) the buttons wait.
 *
 * The host posts 'tokenAsk' { ask } (src/host/token-ask.js), ask being { title, detail, busy } or null once it need not
 * ask; the buttons post 'tokenAskAnswer' { pick }, pick one of 'more', 'later' and 'choose'. Nothing takes the focus from
 * the message box: the message has gone already, and the ask may come up while the user types the next one. chat.js
 * loads this file as window.TokenAsk and makes one with create({ api, el, icon, dock, form }).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TokenAsk = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The buttons' labels: the first-install notice's (src/token-choice.js), and Not now, which puts the card away. */
  const WORDS = Object.freeze({ more: 'Learn More', later: 'Not now', choose: 'Choose a Mode...' });
  /* The parts a page joins to the top of its message box so that they read as one panel with it (Codex's Work locally
     and goal row, a held conversation's banner in the box's place, Claude Code's auto mode line and Codex's line in the
     box's frame): the card goes over them, not between them and the box. */
  const JOINED = Object.freeze(['cx-where', 'goal-bar', 'held-box', 'cl-mode-line', 'cx-form-message']);
  const joined = (n) => !!n && !!n.classList && JOINED.some((c) => n.classList.contains(c));

  /* deps: { api, el(tag, cls, text), icon(name), dock, form } */
  function create(deps) {
    const { api, el, icon } = deps;
    let card = null;
    const overBox = () => {
      let at = deps.form;
      while (at && joined(at.previousElementSibling)) at = at.previousElementSibling;
      return at;
    };
    function show(a) {
      const title = a && typeof a === 'object' && typeof a.title === 'string' ? a.title.trim().slice(0, 300) : '';
      if (!title) {
        if (card) { card.remove(); card = null; }
        return;
      }
      const busy = a.busy === true;
      const answer = (pick) => () => { if (!busy) api.postMessage({ type: 'tokenAskAnswer', pick }); };
      const wrap = el('div', 'tk-ask-wrap');
      const box = el('div', `tk-ask${busy ? ' busy' : ''}`);
      box.setAttribute('role', 'status');
      box.setAttribute('aria-live', 'polite');
      const visual = el('div', 'tk-ask-visual');
      visual.append(icon('dashboard'));
      const words = el('div', 'tk-ask-words');
      words.append(el('div', 'tk-ask-title', title));
      const detail = typeof a.detail === 'string' ? a.detail.trim().slice(0, 600) : '';
      const desc = el('div', 'tk-ask-desc', detail);
      const more = el('button', 'tk-ask-more', WORDS.more);
      more.type = 'button';
      more.disabled = busy;
      more.addEventListener('click', answer('more'));
      if (detail) desc.append(' ');
      desc.append(more);
      words.append(desc);
      const acts = el('div', 'tk-ask-acts');
      const later = el('button', 'secondary tk-ask-later', WORDS.later);
      const choose = el('button', 'primary tk-ask-choose', WORDS.choose);
      for (const [b, pick] of [[later, 'later'], [choose, 'choose']]) {
        b.type = 'button';
        b.disabled = busy;
        b.addEventListener('click', answer(pick));
        acts.append(b);
      }
      box.append(visual, words, acts);
      wrap.append(box);
      if (card && card.parentNode === deps.dock) card.replaceWith(wrap);
      else deps.dock.insertBefore(wrap, overBox());
      card = wrap;
    }
    return {
      handles: (type) => type === 'tokenAsk',
      onMessage(m) { show(m && m.ask && typeof m.ask === 'object' ? m.ask : null); },
      shown: () => !!card,
    };
  }

  return { create, WORDS, JOINED };
}));
