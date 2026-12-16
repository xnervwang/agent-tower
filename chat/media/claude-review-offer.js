// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Review PR #N on a Claude Code conversation's empty page, as the Claude Code panel offers it under the recent
 * sessions: for the open pull request of the branch checked out in the conversation's folder, a button that puts
 * /code-review <N> in the message box, and a close button that puts the offer away while the page is open. The host
 * finds the number ('claudeReviewOffer', chat/src/host/claude-review-offer.js).
 *
 * The page asks for it while it is empty and in view with nothing typed, and asks again each time it comes back to
 * that; while something is typed the offer keeps its place unseen, and once the conversation has a row the empty page
 * takes it away with everything else on it. The button puts the command in the box only while the program lists
 * /code-review; when it does not, the offer goes and the box takes the focus, as on the panel.
 *
 * The page loads this file as window.ClaudeReviewOffer before chat.js, which calls create() on a Claude Code page.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeReviewOffer = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const COMMAND = 'code-review';
  const ASK = 'claudeReviewOffer';
  const WORDS = Object.freeze({ press: (n) => `Review PR #${n}`, close: 'Close' });
  /* What the button puts in the box. */
  const commandFor = (n) => `/${COMMAND} ${n}`;
  /* Whether the program's commands (the page's `commands`) have /code-review. */
  const listed = (commands) => (Array.isArray(commands) ? commands : []).some((c) => c && c.name === COMMAND);
  /* The host's answer: a pull request's number, or null. */
  const numberIn = (m) => (m && Number.isInteger(m.number) && m.number > 0 ? m.number : null);

  /*
   * `post(m)` sends the host a message and `listen(fn)` has fn hear each one it sends; `el` and `icon` make the row;
   * `input` is the message box; `box` the empty page (#welcome), whose `#learn` the row goes before; `empty()` whether
   * the page is empty, `visible()` whether it is in view, `commands()` the program's commands; `observe(fn)` calls fn
   * when the empty page changes, `later(fn)` runs fn after the message being heard is handled. Returns { check(),
   * shown(), number() }.
   */
  function create({ post, listen, el, icon, input, box, empty, visible, commands, observe, later = (fn) => setTimeout(fn, 0) }) {
    let number = null;
    let dismissed = false;
    let asking = false;
    let row = null;
    let press = null;
    const typed = () => !!(input && input.value);
    function build() {
      row = el('div', 'cl-review-offer');
      row.setAttribute('data-testid', 'code-review-offer');
      press = el('button', 'cl-review-press');
      press.type = 'button';
      const x = el('button', 'cl-icon-btn');
      x.type = 'button';
      x.title = WORDS.close;
      x.setAttribute('aria-label', WORDS.close);
      x.append(icon('close'));
      press.addEventListener('click', onPress);
      x.addEventListener('click', () => { dismissed = true; paint(); if (input) input.focus(); });
      row.append(press, x);
      const learn = box.querySelector('#learn');
      if (learn) box.insertBefore(row, learn); else box.append(row);
    }
    /* Whether the empty page's room over its words has the row taken off it (--late-offer, chat.css #welcome::before):
       the row and the gap before it while it shows, so that an offer coming in after the page showed raises the words
       over it rather than reaching further down toward the box, as the panel's does. */
    let late = false;
    function room() {
      const shown = !!row && !row.hidden;
      if (shown === late) return;
      late = shown;
      if (!box.style || typeof box.style.setProperty !== 'function') return;
      if (!shown) { box.style.removeProperty('--late-offer'); return; }
      const h = typeof row.getBoundingClientRect === 'function' ? row.getBoundingClientRect().height : 0;
      const gap = typeof getComputedStyle === 'function' ? parseFloat(getComputedStyle(box).rowGap) || 0 : 0;
      box.style.setProperty('--late-offer', `${h + gap}px`);
    }
    function paint() {
      const on = number !== null && !dismissed && empty();
      if (!on) { if (row) row.hidden = true; room(); return; }
      if (!row) build();
      const text = WORDS.press(number);
      if (press.textContent !== text) press.textContent = text;
      row.hidden = false;
      row.classList.toggle('typing', typed());
      room();
    }
    function onPress() {
      if (number === null) return;
      dismissed = true;
      paint();
      if (!input) return;
      if (listed(commands())) {
        const text = commandFor(number);
        input.value = text;
        input.dispatchEvent(new Event('input'));
        input.setSelectionRange(text.length, text.length);
      }
      input.focus();
    }
    function check() {
      paint();
      if (dismissed || asking || !empty() || !visible() || typed()) return;
      asking = true;
      try { post({ type: ASK }); } catch (_) { asking = false; }
    }
    listen((m) => {
      if (!m || typeof m !== 'object') return;
      if (m.type === ASK) { asking = false; number = numberIn(m); paint(); return; }
      if (m.type === 'reset') later(check);
    });
    if (input) input.addEventListener('input', check);
    if (typeof observe === 'function') observe(check);
    check();
    return { check, shown: () => !!row && !row.hidden, number: () => number };
  }

  return { COMMAND, ASK, WORDS, commandFor, listed, numberIn, create };
}));
