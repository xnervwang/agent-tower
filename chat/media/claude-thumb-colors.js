// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colours the user's settings give a scroll bar's thumb, on a Claude Code or OpenCode page, where
 * claude-scrollbar-colors.css draws the thumbs in them in place of the new look's own. follow() asks the extension
 * (src/host/claude-thumb-colors.js) for them when the page starts and again whenever its theme changes (the body's
 * data-vscode-theme-id), takes the answer to its last ask, and sets each colour on the body as
 * --cc-own-thumb-<name>, removing the one the answer does not give. The tests require this file; the page loads it as
 * window.ClaudeThumbColors before chat.js, which starts it.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeThumbColors = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const NAMES = Object.freeze(['background', 'hoverBackground', 'activeBackground']);
  const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

  /* Follows the colours for `doc`'s page: `post` sends the extension a message, `listen` is given a function for each
     message the page gets, `Observer` is a MutationObserver. Returns { ask, stop }, or null without a body. */
  function follow({ doc, post, listen, Observer }) {
    const body = doc && doc.body;
    if (!body || typeof post !== 'function' || typeof listen !== 'function') return null;
    let ask = 0;
    const request = () => {
      ask++;
      post({ type: 'thumbColors', themeId: (body.dataset && body.dataset.vscodeThemeId) || '', ask });
    };
    listen((m) => {
      if (!m || m.type !== 'thumbColors' || m.ask !== ask) return;
      const colors = m.colors && typeof m.colors === 'object' ? m.colors : {};
      for (const name of NAMES) {
        const c = colors[name];
        if (typeof c === 'string' && HEX.test(c)) body.style.setProperty(`--cc-own-thumb-${name}`, c);
        else body.style.removeProperty(`--cc-own-thumb-${name}`);
      }
    });
    request();
    let watch = null;
    if (typeof Observer === 'function') {
      watch = new Observer(request);
      watch.observe(body, { attributes: true, attributeFilter: ['data-vscode-theme-id'] });
    }
    return { ask: () => ask, stop: () => { if (watch) watch.disconnect(); } };
  }

  return { follow, NAMES };
}));
