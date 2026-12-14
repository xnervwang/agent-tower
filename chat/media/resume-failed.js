// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page of a Codex conversation that did not open, as Codex's own page has it (the host's side is
 * src/host/resume-failed.js, whose banner is the one with `error`): its red row has a close button after Retry, which
 * puts the row away and nothing more, the header names the page "New chat", and the message box's placeholder is the
 * one of a conversation under way, "Ask for follow-up changes". A banner of another kind (a conversation open
 * elsewhere) has no close button and changes neither.
 *
 * The page loads this file as window.ResumeFailed before chat.js, which calls decorate(bar, failed, icon) each time it
 * draws the banner, head(h) for what the header names and active() for the placeholder. TITLE is the header's word.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ResumeFailed = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const TITLE = 'New chat';
  let failed = false;

  /* The banner `bar` as chat.js has just drawn it; `on` says whether it is the row of a conversation that did not
     open; `icon(name)` makes a codicon. A banner drawn again shows again. */
  function decorate(bar, on, icon) {
    failed = on === true;
    if (!bar) return;
    bar.hidden = false;
    let shut = bar.querySelector('.held-close');
    if (!shut && failed) {
      shut = document.createElement('button');
      shut.type = 'button';
      shut.className = 'held-close';
      shut.title = 'Close';
      shut.setAttribute('aria-label', 'Close');
      shut.append(icon('close'));
      shut.addEventListener('click', () => { bar.hidden = true; });
      bar.append(shut);
    }
    if (shut) shut.hidden = !failed;
  }

  /* What the header names: `h`, the page's head, with the title "New chat" on such a page (idle before any head came). */
  const head = (h) => (failed ? { status: 'idle', ...(h || {}), title: TITLE } : h);
  const active = () => failed;

  return { decorate, head, active, TITLE };
}));
