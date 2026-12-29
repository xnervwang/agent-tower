// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notice on top of the message box of an OpenCode or Antigravity page while that agent's program waits for the
 * turns running to end before it starts again with settings that changed (chat/src/host/engine-restart.js): a warning
 * banner drawn as a Claude Code page's (claude-banners.css cl-notice-banner), its words and the button that starts the
 * program again at once, stopping those turns. It has no ×: it goes once the program starts again or the settings go
 * back, as the host says in the next message.
 *
 * Message in: engineRestart { pending, text, action }. Out, through deps.post: engineRestartNow, once the button is
 * pressed. The page loads it as window.EngineRestart before chat.js, which creates it with create({ el, icon, form,
 * post }).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EngineRestart = api;
}(typeof self !== 'undefined' ? self : this, () => {
  function create(deps) {
    const { el, icon } = deps;
    let bar = null;
    /* Each message draws the banner's words and button again, so that a button pressed for a restart that did not
       happen can be pressed again. */
    function take(m) {
      const pending = !!(m && m.pending);
      if (!pending) {
        if (bar) { bar.remove(); bar = null; }
        return;
      }
      const text = String(m.text || '');
      const action = String(m.action || '');
      if (!bar) {
        bar = el('div', 'cl-notice-banner engine-restart-banner');
        bar.setAttribute('role', 'status');
        bar.dataset.testid = 'engine-restart-banner';
        if (deps.form) deps.form.prepend(bar);
      }
      const words = el('span', 'cl-limit-words');
      const button = el('button', 'cl-usage-link', action);
      button.type = 'button';
      button.dataset.testid = 'engine-restart-now';
      button.addEventListener('click', () => {
        button.disabled = true;
        if (typeof deps.post === 'function') deps.post({ type: 'engineRestartNow' });
      });
      words.append(document.createTextNode(`${text} \u00b7 `), button);
      bar.replaceChildren(icon('warning'), words);
    }
    return { take, shown: () => !!bar };
  }
  return { create };
}));
