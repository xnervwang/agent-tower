// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The / and @ lists and the model list of a Claude Code or OpenCode page lit by the pointer, as the Claude Code panel's
 * new look lights its own lists: the row the pointer moves onto becomes the list's lit row, which Enter then picks and
 * the keys move on from. The list the pointer last moved over is marked data-pointer-leads until a key is pressed, the
 * pointer moves off it or it leaves the page; while it is marked a high contrast theme frames the lit row with a dashed
 * line rather than its ring (claude-menu-hover.css).
 *
 *   leadLists(doc, lists)   lights each of `lists` by the pointer in document `doc`. A list is { el, rows, pick,
 *                           rowOf }: el its element, rows() its rows that can be lit, in order, pick(row) called once
 *                           the pointer has lit `row`, for the page to take it as the list's lit row, and the optional
 *                           rowOf(target) the row lit by a pointer over `target` that is in none of the rows (the
 *                           model list's effort slider lights the Effort row), or null. The lit row has the
 *                           class `active`, which the list's other rows lose; the list is not scrolled. Returns
 *                           { marked() }, the element of the list marked now or null.
 *
 * The tests require this file; the page loads it as window.ClaudePointerLeads before chat.js, which wires it to its
 * lists.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudePointerLeads = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const MARK = 'data-pointer-leads';

  function leadLists(doc, lists) {
    let marked = null;
    const mark = (to) => {
      if (to === marked) return;
      if (marked) marked.removeAttribute(MARK);
      if (to) to.setAttribute(MARK, '');
      marked = to;
    };
    doc.addEventListener('mousemove', (e) => {
      const t = e.target || null;
      const list = t ? lists.find((l) => l.el.contains(t)) : null;
      mark(list ? list.el : null);
      if (!list) return;
      const rows = list.rows();
      const row = rows.find((r) => r.contains(t)) || (list.rowOf ? list.rowOf(t) : null);
      if (!row || row.classList.contains('active')) return;
      for (const r of rows) r.classList.toggle('active', r === row);
      list.pick(row);
    }, true);
    doc.addEventListener('keydown', () => mark(null), true);
    if (doc.documentElement) doc.documentElement.addEventListener('mouseleave', () => mark(null));
    return { marked: () => marked };
  }

  return { MARK, leadLists };
}));
