// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The file's name in the head of a call's row on a Claude Code or OpenCode page, once the page links it (chat.js
 * paintToolFile, `file-link`), as the Claude Code panel's new look draws that name: a link of its own, which Tab
 * reaches before the row's count and its change's box, and which Enter opens as a click does. A Read's name
 * (claude-read-row.js) and a Claude Code plan file's "plan" (claude-plan-link.js) are links of their own already and
 * are left to those files. claude-name-link.css draws its ring.
 *
 *   paint(entry, agent)   gives such a name (entry.summary) the role of a link and a place in the tab order (NAME);
 *                         takes them away again from a name that is no longer one, unless one of those files holds
 *                         them; touches nothing on a name it never marked
 *   linkKey(e)            for a keydown in the log: true when it is on such a name, which it then handles as a link:
 *                         Enter opens it as a click does, and no key goes to the row's head
 *
 * The tests require this file; the page loads it as window.ClaudeNameLink before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeNameLink = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The attribute on such a name while this file made it a link. */
  const NAME = 'data-name-link';
  /* The marks of the files that make a name a link of their own (claude-read-row.js, claude-plan-link.js), and the
     class of a Read's row, which claude-read-row.js paints after this. */
  const OTHERS = ['data-read-link', 'data-plan-link'];
  const READ_ROW = 'read-row';

  const heldElsewhere = (entry, name) => OTHERS.some((a) => name.hasAttribute(a))
    || (!!entry.el && !!entry.el.classList && entry.el.classList.contains(READ_ROW));

  function paint(entry, agent) {
    const name = entry && entry.summary;
    if (!name || !name.classList || typeof name.hasAttribute !== 'function') return;
    const other = heldElsewhere(entry, name);
    const on = agent !== 'Codex' && name.classList.contains('file-link') && !other;
    if (on) {
      if (name.getAttribute('role') !== 'link') name.setAttribute('role', 'link');
      if (name.getAttribute('tabindex') !== '0') name.setAttribute('tabindex', '0');
      if (!name.hasAttribute(NAME)) name.setAttribute(NAME, '');
      return;
    }
    if (!name.hasAttribute(NAME)) return;
    name.removeAttribute(NAME);
    if (other) return;
    name.removeAttribute('role');
    name.removeAttribute('tabindex');
  }

  function linkKey(e) {
    const t = e && e.target;
    if (!t || !t.hasAttribute || !t.hasAttribute(NAME)) return false;
    if (e.key === 'Enter') {
      e.preventDefault();
      t.click();
    }
    return true;
  }

  return { paint, linkKey, NAME };
}));
