// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the chat page decides for a few buttons and commands the Codex page has: a code block's Wrap button, Branch from
 * a reply, /goal and the approval policy and sandbox a Codex conversation runs with. Logic only, no DOM: the tests
 * require it, and the page loads it as window.ChatExtras before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatExtras = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The title of a code block's Wrap button, which says what a click does. */
  function codeWrapTitle(on) {
    return on ? 'Stop wrapping: scroll long lines sideways' : 'Wrap long lines to the width of the panel';
  }

  return { codeWrapTitle };
}));
