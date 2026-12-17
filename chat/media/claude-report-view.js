// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A subagent's report in its details on a Claude Code or OpenCode page, as the Claude Code panel's new look shows it
 * (media/claude-report-view.css): the report formatted as a reply is, under a button that shows it as written instead,
 * "Show as written", which then says "Show formatted" and shows it formatted again. chat.js subDetail keeps which way a
 * report shows across the map's redraws and gives it the page's markdown.
 *
 * The tests require this file; the page loads it as window.ClaudeReportView before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeReportView = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const AS_WRITTEN = 'Show as written';
  const FORMATTED = 'Show formatted';

  /* The button's words while the report shows as written (`written`) or formatted. */
  const words = (written) => (written ? FORMATTED : AS_WRITTEN);

  /* Draws report `text` into `body`: as written, its spaces and breaks kept, or formatted by `render(target, text)`. */
  function fill(body, text, written, render) {
    body.replaceChildren();
    body.classList.toggle('as-written', written);
    body.classList.toggle('md', !written);
    body.classList.remove('plain');
    if (written || typeof render !== 'function') body.textContent = text;
    else render(body, text);
  }

  /*
   * The report's element, made in document `doc`: its button, then report `text`, formatted unless `written`. A press
   * on the button shows it the other way and calls `toggled(written)` with the way it now shows.
   */
  function report(doc, text, { written = false, render, toggled } = {}) {
    const box = doc.createElement('div');
    box.className = 'map-report';
    const view = doc.createElement('div');
    view.className = 'map-report-view';
    view.dataset.reportView = '';
    const button = doc.createElement('button');
    button.type = 'button';
    view.append(button);
    const body = doc.createElement('div');
    body.className = 'map-report-body';
    let shown = !!written;
    const paint = () => {
      button.textContent = words(shown);
      fill(body, String(text == null ? '' : text), shown, render);
    };
    button.addEventListener('click', (e) => {
      e.stopPropagation();
      shown = !shown;
      paint();
      if (typeof toggled === 'function') toggled(shown);
    });
    paint();
    box.append(view, body);
    return box;
  }

  return { AS_WRITTEN, FORMATTED, words, fill, report };
}));
