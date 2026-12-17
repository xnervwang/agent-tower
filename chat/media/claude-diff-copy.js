// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a selection of a file's change takes and copies on a Claude Code or OpenCode page, on a call's row and on a
 * request card, as the Claude Code panel's new look has it (the look is in media/claude-line-cut.css):
 *
 * - A selection takes the text after the change: a removed line's code is not selected, nor, side by side, the old
 *   side's copy of an unchanged line. A selection begun with the pointer on one of those lines (BEFORE) takes the text
 *   before the change instead: the box is marked data-selects-before, which turns the two round, an added line's code
 *   and the new side's unchanged line then not selected, until the selection is anchored outside those lines again.
 *   Starting or ending that mark clears the selection there was.
 * - A Claude Code Write's row whose lines are those of the text it writes (copyOf) copies as that text when a selection
 *   holds the row's whole box: as the page copies, the box's lines and the text of its lines left out are hidden
 *   (data-copied) and a pre[data-copy] holding the text stands in their place, for that copy alone, until the next frame.
 *
 * media/chat.js makes it follow the page (follow) and gives each row's box the text it copies as (keep). The tests
 * require this file; the page loads it as window.ClaudeDiffCopy before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeDiffCopy = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The boxes of a file's change: a call's row's and a request card's. */
  const BOXES = '.tool-diff.cc-row, .perm-diff.cc-card';
  /* The lines of the text before the change: a removed line, and the old side's copy of an unchanged line. */
  const BEFORE = '.diff-row.d-del, .diff-split > .diff-cell.d-ctx:first-child';
  const SELECTS_BEFORE = 'data-selects-before';
  const COPIED = 'data-copied';
  /* A line of a row longer than this is cut and ends with an ellipsis (src/ui/view-model.js DIFF_LINE). */
  const CUT_AT = 400;

  const inputOf = (item) => {
    try {
      const v = JSON.parse(String(item.input || ''));
      return v && typeof v === 'object' ? v : null;
    } catch (_) { return null; }
  };
  /* Whether `line`, a line of the text written, is the row's line `t`, spaces at their ends aside; a row's line cut
     short with an ellipsis is the start of it. */
  function sameLine(line, t) {
    if (typeof line !== 'string') return false;
    const a = line.trim();
    const b = String(t == null ? '' : t);
    return b.length > CUT_AT && b.endsWith('…') ? a.startsWith(b.slice(0, -1).trim()) : a === b.trim();
  }

  /*
   * The text the box of `item`'s row, which shows `change`, copies as when a selection holds all of it: for a Claude
   * Code Write, the text its input writes, while the row shows a whole file's lines (`wf`, claude-whole-file.js) or
   * each line it shows added or unchanged is that text's line of its number; null for any other row, or a text that is
   * empty or not all there (an input the page holds cut short).
   */
  function copyOf(item, change, wf = null) {
    if (!item || item.kind !== 'tool' || item.name !== 'Write' || !change) return null;
    const input = inputOf(item);
    const text = input && typeof input.content === 'string' ? input.content : '';
    if (!text) return null;
    if (wf && typeof wf.wholeFile === 'function' && wf.wholeFile(change)) return text;
    const lines = text.split('\n');
    const kept = (Array.isArray(change.rows) ? change.rows : []).filter((r) => r && (r.k === '+' || r.k === ' '));
    if (!kept.length) return null;
    return kept.every((r) => Number.isInteger(r.n) && r.n > 0 && sameLine(lines[r.n - 1], r.t)) ? text : null;
  }

  /* The element node `n` is or is in. */
  const elementOf = (n) => (n && n.nodeType === 1 ? n : n && n.parentElement ? n.parentElement : null);

  /*
   * The page of window `win` follows this: a press of the main button, without Shift, in a change's box marks the box
   * as taking the text before the change when it is on one of its lines, else not; a copy whose selection holds a box
   * that keeps a text copies that text. Nothing on a Codex page. { keep(box, text) } sets the text box `box` copies as,
   * '' or null for none.
   */
  function follow(win) {
    const doc = win.document;
    const kept = new WeakMap();
    const ours = () => !(doc.body && doc.body.dataset && doc.body.dataset.agent === 'Codex');
    const later = typeof win.requestAnimationFrame === 'function' ? (fn) => win.requestAnimationFrame(fn) : (fn) => win.setTimeout(fn, 0);
    /* Marks `box` as taking the text before the change (`on`) or after it, clearing the selection when that changes;
       marked, it is unmarked once the selection is anchored outside its lines before the change. */
    function selectsBefore(box, on) {
      if (on === box.hasAttribute(SELECTS_BEFORE)) return;
      box.toggleAttribute(SELECTS_BEFORE, on);
      const sel = typeof doc.getSelection === 'function' ? doc.getSelection() : null;
      if (sel) sel.removeAllRanges();
      if (!on) return;
      const watch = () => {
        const s = doc.getSelection();
        const at = elementOf(s && s.anchorNode);
        if (at && !box.contains(at.closest(BEFORE))) box.removeAttribute(SELECTS_BEFORE);
        if (!box.hasAttribute(SELECTS_BEFORE) || !box.isConnected) doc.removeEventListener('selectionchange', watch);
      };
      doc.addEventListener('selectionchange', watch);
    }
    doc.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || e.shiftKey || !ours()) return;
      const t = elementOf(e.target);
      const box = t && t.closest(BOXES);
      if (!box) return;
      const line = t.closest(BEFORE);
      selectsBefore(box, !!line && box.contains(line));
    }, true);
    doc.addEventListener('copy', () => {
      if (!ours()) return;
      const sel = typeof doc.getSelection === 'function' ? doc.getSelection() : null;
      if (!sel || sel.isCollapsed || typeof sel.containsNode !== 'function') return;
      const shown = [];
      for (const box of doc.querySelectorAll('.tool-diff.cc-row')) {
        const text = kept.get(box);
        if (!text || box.hidden || box.closest('[hidden]') || !sel.containsNode(box, false)) continue;
        const pre = doc.createElement('pre');
        pre.setAttribute('data-copy', '');
        pre.textContent = text;
        box.appendChild(pre);
        box.setAttribute(COPIED, '');
        shown.push([box, pre]);
      }
      if (shown.length) later(() => { for (const [box, pre] of shown) { pre.remove(); box.removeAttribute(COPIED); } });
    }, true);
    return {
      keep(box, text) {
        if (!box) return;
        if (typeof text === 'string' && text) kept.set(box, text); else kept.delete(box);
      },
    };
  }

  return { BOXES, BEFORE, SELECTS_BEFORE, COPIED, CUT_AT, copyOf, follow };
}));
