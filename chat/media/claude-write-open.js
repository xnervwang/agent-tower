// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The button at the right of a write's row whose change is a whole file's text (claude-whole-file.js), on a Claude Code
 * or OpenCode page, as the Claude Code panel's new look has it on a Write's row that shows the text it writes: Open in
 * editor, which opens that text in an editor tab of its own (chat-panel.js, 'openToolText'), in place of Open diff.
 * Such a row shows that text before the call's result, after it was declined or failed, and for a file it made, so the
 * button is there for a call that ended in an error as well, which Open diff is not. Any other row's button stays Open
 * diff. The page sets its row's button with paint() (media/chat.js); the tests require this file; the page loads it as
 * window.ClaudeWriteOpen before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeWriteOpen = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const LABELS = Object.freeze({ diff: 'Open diff', text: 'Open in editor' });
  /* The class the button has while it opens the text, which claude-write-open.css shows its icon by. */
  const OPENS_TEXT = 'opens-text';
  const ICON_CLASS = 'open-text-icon';
  const SVG = 'http://www.w3.org/2000/svg';
  /* Open in editor's icon, drawn here as the panel's new look draws its own: on a 16px square, in lines 1.25px wide with
     round ends and joins, a box with rounded corners that is open at its top right, and an arrow from inside it out
     past that corner. */
  const ICON_PATHS = Object.freeze([
    'M11.25 10V10.75A2.5 2.5 0 0 1 8.75 13.25H5.25A2.5 2.5 0 0 1 2.75 10.75V7.25A2.5 2.5 0 0 1 5.25 4.75H6',
    'M7 9L13.25 2.75M13.25 6.5V2.75H9.5',
  ]);

  /* That icon, made in `doc`, hidden from screen readers, its lines in the ink of the text around it. */
  function iconOf(doc) {
    const svg = doc.createElementNS(SVG, 'svg');
    for (const [k, v] of [['class', ICON_CLASS], ['width', '16'], ['height', '16'], ['viewBox', '0 0 16 16'], ['fill', 'none'], ['stroke', 'currentColor'],
      ['stroke-width', '1.25'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ['aria-hidden', 'true'], ['focusable', 'false']]) svg.setAttribute(k, v);
    for (const d of ICON_PATHS) {
      const p = doc.createElementNS(SVG, 'path');
      p.setAttribute('d', d);
      svg.append(p);
    }
    return svg;
  }

  /* Whether `item`'s row opens the text its call writes rather than a diff: a call of a page other than Codex's whose
     change `wf` (claude-whole-file.js) draws as a whole file's text. */
  function opensText(item, agent, wf) {
    return agent !== 'Codex' && !!wf && typeof wf.wholeFile === 'function' && !!item && item.kind === 'tool' && !!item.change && !!wf.wholeFile(item.change);
  }

  /* Sets the row's button `button` for `item`: its name, what it is called, and, for a row that opens its text, its icon
     (iconOf), added once beside the button's own, and the button shown where its call ended in an error. Whether it
     opens the text. */
  function paint(button, item, { agent, wf } = {}) {
    if (!button) return false;
    const text = opensText(item, agent, wf);
    const label = text ? LABELS.text : LABELS.diff;
    if (button.title !== label) {
      button.title = label;
      button.setAttribute('aria-label', label);
    }
    button.classList.toggle(OPENS_TEXT, text);
    if (text && button.ownerDocument && !button.querySelector(`:scope > .${ICON_CLASS}`)) button.append(iconOf(button.ownerDocument));
    if (text && item.state === 'error') button.hidden = false;
    return text;
  }

  return { opensText, paint, iconOf, LABELS, OPENS_TEXT, ICON_CLASS, ICON_PATHS };
}));
