// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code Read's row on a Claude Code page, and an OpenCode read's on an OpenCode page, as the Claude Code
 * panel's new look draws a Read's: a line that opens
 * nothing. What the call read is not shown under it; the file's name is a link that opens the file in an editor. So
 * the row's head is no button: it takes no focus, says nothing of being open or shut, has no hover title and no arrow,
 * and a click on it does nothing (inHead). Its file's name is the one part of it that takes the focus, a link, which
 * Enter opens as a click does (linkKey). A read that failed shows only why, under the row, as the panel's does: the
 * panel's sentence with the program's words folded under it (claude-tool-notes.js), or those words in their box,
 * never the call's input; the page opens such a row once it fails, which then stays open.
 *
 * The page paints a row with it at the end of fill (media/chat.js), after claude-row-waits.js, which gives every other
 * row its button back; claude-read-row.css draws it. The tests require this file; the page loads it as
 * window.ClaudeReadRow before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeReadRow = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The class of such a row. */
  const LINE = 'read-row';
  /* The attribute on the file's name while this file made it a link of its own. */
  const LINKED = 'data-read-link';

  /* The read call of each page that is drawn so: Claude Code's Read, OpenCode's read. */
  const READS = { 'Claude Code': 'Read', OpenCode: 'read' };
  /* Whether call `item` on the page of agent `agent` is drawn so: that page's read. */
  function fixed(item, agent) {
    return Object.prototype.hasOwnProperty.call(READS, agent) && !!item && item.kind === 'tool' && item.name === READS[agent];
  }

  const arrowOf = (head) => [...(head.children || [])].find((c) => c.classList && c.classList.contains('chev')) || null;

  /*
   * Paints row `entry` (chat.js: el, head, summary, inBox) for call `item` on the page of agent `agent`. A Read's row
   * gets LINE; its head loses its button role, its place in the tab order, its aria-expanded and its hover title, its
   * arrow is hidden, and so is the call's input under it; its file's name, once the page links it (`file-link`), is a
   * link in the tab order. A row that is not a Read any more gets its head back as a button with its arrow, and its
   * name loses what this gave it. Nothing changes on a row this never painted.
   */
  function paint(entry, item, agent) {
    if (!entry || !entry.el || !entry.head) return;
    const on = fixed(item, agent);
    const was = entry.el.classList.contains(LINE);
    if (!on && !was) return;
    const head = entry.head;
    const arrow = arrowOf(head);
    const name = entry.summary || null;
    entry.el.classList.toggle(LINE, on);
    if (on) {
      head.removeAttribute('role');
      head.removeAttribute('tabindex');
      head.removeAttribute('aria-expanded');
      head.removeAttribute('title');
      if (arrow) arrow.hidden = true;
      if (entry.inBox) entry.inBox.hidden = true;
      const linked = !!name && !!name.classList && name.classList.contains('file-link');
      if (linked) {
        if (name.getAttribute('role') !== 'link') name.setAttribute('role', 'link');
        if (name.getAttribute('tabindex') !== '0') name.setAttribute('tabindex', '0');
        name.setAttribute(LINKED, '');
      } else if (name) unlink(name);
      return;
    }
    if (head.getAttribute('role') !== 'button') head.setAttribute('role', 'button');
    if (head.getAttribute('tabindex') !== '0') head.setAttribute('tabindex', '0');
    if (arrow) arrow.hidden = false;
    if (name) unlink(name);
  }

  /* Takes from file name `name` the link this file made of it. */
  function unlink(name) {
    if (!name.hasAttribute || !name.hasAttribute(LINKED)) return;
    name.removeAttribute(LINKED);
    name.removeAttribute('role');
    name.removeAttribute('tabindex');
  }

  /* Whether a click on `target` in the log is on the head of such a row, which opens nothing. */
  const inHead = (target) => !!target && typeof target.closest === 'function' && !!target.closest(`.tool.${LINE} > .tool-head`);

  /*
   * For keydown event `e` in the log: true when it is on the file's name of such a row, which this then handles as a
   * link: Enter opens it as a click does; any other key is left to the page, so that Space scrolls the log rather than
   * going to the row's head. False for any other target.
   */
  function linkKey(e) {
    const t = e && e.target;
    if (!t || !t.hasAttribute || !t.hasAttribute(LINKED) || !t.closest || !t.closest(`.${LINE}`)) return false;
    if (e.key === 'Enter') {
      e.preventDefault();
      t.click();
    }
    return true;
  }

  return { fixed, paint, inHead, linkKey, LINE, LINKED };
}));
