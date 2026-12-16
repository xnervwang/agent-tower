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
  const ICON = 'link-external';

  /* Whether `item`'s row opens the text its call writes rather than a diff: a call of a page other than Codex's whose
     change `wf` (claude-whole-file.js) draws as a whole file's text. */
  function opensText(item, agent, wf) {
    return agent !== 'Codex' && !!wf && typeof wf.wholeFile === 'function' && !!item && item.kind === 'tool' && !!item.change && !!wf.wholeFile(item.change);
  }

  /* Sets the row's button `button` for `item`: its name, what it is called, and, for a row that opens its text, the icon
     `icon(name)` makes, added once beside the button's own, and the button shown where its call ended in an error.
     Whether it opens the text. */
  function paint(button, item, { agent, wf, icon } = {}) {
    if (!button) return false;
    const text = opensText(item, agent, wf);
    const label = text ? LABELS.text : LABELS.diff;
    if (button.title !== label) {
      button.title = label;
      button.setAttribute('aria-label', label);
    }
    button.classList.toggle(OPENS_TEXT, text);
    if (text && typeof icon === 'function' && !button.querySelector(`:scope > .${ICON_CLASS}`)) {
      const mark = icon(ICON);
      mark.classList.add(ICON_CLASS);
      button.append(mark);
    }
    if (text && item.state === 'error') button.hidden = false;
    return text;
  }

  return { opensText, paint, LABELS, OPENS_TEXT, ICON_CLASS, ICON };
}));
