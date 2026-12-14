// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Comments on the plan of an open plan request, as Claude Code's plan preview takes them: text selected in the plan
 * brings a button by it, the button a box for the comment, and a comment's words are lit in the plan with its number
 * after them (①, ② and on). The chat page's plan card (media/chat.js) and the plan's tab (media/plan-preview.js) both
 * take and draw comments through this module.
 *
 * A comment is { id, selectedText, comment, start, end }. `start` and `end` are where its words are in the plan's text
 * as drawn (textOf), so that each page finds them in its own copy of the plan; the text the pages add to a drawn plan
 * (buttons, a code block's language, these marks, images shown as links) does not count. The comments themselves are
 * kept by the host (src/ui/chat-panel.js), which gives both pages the list after each change.
 *
 * The page loads it as window.ChatPlanNotes; the tests require it.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatPlanNotes = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* What a page adds to a drawn plan, which a comment's place leaves out. */
  const ADDED = 'button, .code-lang, .plan-note-mark, .image-link, .image-off';
  /* The highlight the comments' words are lit with (chat.css and plan-preview.css ::highlight). */
  const HIGHLIGHT = 'plan-notes';

  /* A comment's number as the Claude Code panel marks it in the plan: ①, ② and on, then (21) and on. */
  const noteNumber = (i) => (i < 20 ? String.fromCharCode(0x2460 + i) : `(${i + 1})`);
  /* A comment's words as a box or a list quotes them: in quotation marks, cut at `max` characters. */
  const quoteOf = (text, max = 80) => `"${text.length > max ? `${text.slice(0, max)}…` : text}"`;

  /* The text nodes of `body` that count for a comment's place, in order. */
  function textNodes(body) {
    const doc = body.ownerDocument;
    const walker = doc.createTreeWalker(body, 4 /* NodeFilter.SHOW_TEXT */, {
      acceptNode: (n) => (n.parentElement && n.parentElement.closest(ADDED) ? 2 /* FILTER_REJECT */ : 1 /* FILTER_ACCEPT */),
    });
    const out = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n);
    return out;
  }
  /* The plan's text as a comment's place counts it. */
  const textOf = (body) => textNodes(body).map((n) => n.nodeValue).join('');

  /* How much of `body`'s counted text comes before the point `offset` in `container`. */
  function countBefore(body, container, offset) {
    const before = body.ownerDocument.createRange();
    before.setStart(body, 0);
    before.setEnd(container, offset);
    let count = 0;
    for (const n of textNodes(body)) {
      if (n === container) return count + Math.min(offset, n.nodeValue.length);
      if (before.comparePoint(n, n.nodeValue.length) !== 0) break;
      count += n.nodeValue.length;
    }
    return count;
  }
  /* Where `range` starts and ends in `body`'s counted text: { start, end }, or null when it is not in it or holds none
     of it. */
  function offsetsOf(body, range) {
    if (!range || !body.contains(range.commonAncestorContainer)) return null;
    const start = countBefore(body, range.startContainer, range.startOffset);
    const end = countBefore(body, range.endContainer, range.endOffset);
    return end > start ? { start, end } : null;
  }

  /* The range of `body`'s counted text from `start` to `end`, or null when the text is shorter. */
  function rangeOf(body, start, end) {
    if (!(end > start) || start < 0) return null;
    let at = 0, from = null;
    const range = body.ownerDocument.createRange();
    for (const n of textNodes(body)) {
      const len = n.nodeValue.length;
      if (!from && start < at + len) { range.setStart(n, start - at); from = n; }
      if (from && end <= at + len) { range.setEnd(n, end - at); return range; }
      at += len;
    }
    return null;
  }

  /*
   * Marks `notes` in each of `bodies`, each a drawn copy of the same plan: the number of each after its words, the
   * marks drawn before taken away first. Returns the ranges of their words, for lightAll.
   */
  function paintMarks(bodies, notes) {
    const ranges = [];
    for (const body of bodies) {
      if (!body || !body.isConnected) continue;
      for (const s of [...body.querySelectorAll('sup.plan-note-mark')]) s.remove();
      body.normalize();
      const found = (notes || []).map((n) => rangeOf(body, n.start, n.end));
      found.forEach((r, i) => {
        if (!r) return;
        const at = r.cloneRange();
        at.collapse(false);
        const mark = body.ownerDocument.createElement('sup');
        mark.className = 'plan-note-mark';
        mark.textContent = noteNumber(i);
        at.insertNode(mark);
      });
      /* Placed again: putting the marks in split the text nodes the ranges were made on. */
      (notes || []).forEach((n) => { const r = rangeOf(body, n.start, n.end); if (r) ranges.push(r); });
    }
    return ranges;
  }
  /* Lights `ranges` in `win`'s document (CSS.highlights, where the page has it), the ones lit before going. */
  function lightAll(win, ranges) {
    if (!win.CSS || !win.CSS.highlights || typeof win.Highlight !== 'function') return;
    if (ranges.length) win.CSS.highlights.set(HIGHLIGHT, new win.Highlight(...ranges));
    else win.CSS.highlights.delete(HIGHLIGHT);
  }

  /*
   * Lets the text of `body` take comments, the button and the box placed in `holder` (positioned). `opts`:
   *   enabled   () => whether comments are taken now
   *   onAdd     ({ selectedText, comment, start, end }) => void, once a comment is added
   *   onClose   () => void, once the box closes
   *   button, placeholder, add   the words of the button by the selection, the box and its button
   *   multiline a box of several lines (Enter adds, Shift+Enter breaks the line) rather than one line
   *   max       the most characters a comment takes, 0 for no limit
   * Returns { close, refresh }: refresh() closes what shows when comments are no longer taken, unless the box holds
   * words and `keep` is true.
   */
  function attach(body, holder, opts = {}) {
    const o = { enabled: () => true, onAdd: () => {}, onClose: () => {}, button: 'Comment', placeholder: 'Add a comment', add: 'Add', multiline: false, max: 0, ...opts };
    const doc = body.ownerDocument;
    const win = doc.defaultView;
    const make = (tag, cls, text) => {
      const e = doc.createElement(tag);
      if (cls) e.className = cls;
      if (text != null) e.textContent = text;
      return e;
    };
    const btn = make('button', 'plan-note-btn', o.button);
    btn.type = 'button';
    btn.hidden = true;
    const form = make('div', 'plan-note-form');
    form.hidden = true;
    const quote = make('div', 'plan-note-quote');
    const field = make(o.multiline ? 'textarea' : 'input', 'perm-deny plan-note-input');
    if (!o.multiline) field.type = 'text';
    if (o.max) field.maxLength = o.max;
    field.placeholder = o.placeholder;
    field.setAttribute('aria-label', 'A comment on the selected text. Enter adds it, Esc leaves it.');
    const addBtn = make('button', 'plan-note-add', o.add);
    addBtn.type = 'button';
    const cancel = make('button', 'plan-note-cancel', 'Cancel');
    cancel.type = 'button';
    const row = make('div', 'plan-note-row');
    row.append(field, addBtn, cancel);
    form.append(quote, row);
    holder.append(btn, form);

    let picked = null;
    const holding = () => !form.hidden && !!field.value.trim();
    /* The text selected in the plan, on one line, and where it is: { text, start, end, rect }, or null. */
    const selected = () => {
      const sel = win.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
      const r = sel.getRangeAt(0);
      if (!body.contains(r.commonAncestorContainer)) return null;
      const text = sel.toString().replace(/\s+/g, ' ').trim();
      const at = text ? offsetsOf(body, r) : null;
      return at ? { text, ...at, rect: r.getBoundingClientRect() } : null;
    };
    /* Shows the button by the selection while comments are taken, and hides it otherwise; a box that holds words keeps
       them and its passage. */
    const pick = () => {
      if (holding()) return;
      const s = o.enabled() ? selected() : null;
      btn.hidden = !s;
      if (!s) return;
      picked = s;
      const box = holder.getBoundingClientRect();
      btn.style.top = `${Math.max(0, s.rect.bottom - box.top + 4)}px`;
      btn.style.left = `${Math.max(0, Math.min(s.rect.left - box.left, box.width - 110))}px`;
    };
    const later = () => win.setTimeout(pick, 0);
    body.addEventListener('mouseup', later);
    body.addEventListener('keyup', later);
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    const open = () => {
      if (!picked || !o.enabled()) return;
      btn.hidden = true;
      quote.textContent = quoteOf(picked.text);
      field.value = '';
      form.hidden = false;
      field.focus();
    };
    const close = () => {
      const was = !form.hidden;
      form.hidden = true;
      btn.hidden = true;
      picked = null;
      if (was) o.onClose();
    };
    const add = () => {
      const comment = field.value.trim();
      if (!o.enabled()) { close(); return; }
      if (!comment || !picked) return;
      o.onAdd({ selectedText: picked.text, comment, start: picked.start, end: picked.end });
      const sel = win.getSelection();
      if (sel) sel.removeAllRanges();
      close();
    };
    btn.addEventListener('click', (e) => { e.stopPropagation(); open(); });
    addBtn.addEventListener('click', (e) => { e.stopPropagation(); add(); });
    cancel.addEventListener('click', (e) => { e.stopPropagation(); close(); });
    field.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); add(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    });
    return {
      close,
      refresh(keep = false) { if (!o.enabled() && !(keep && holding())) close(); },
    };
  }

  return { ADDED, HIGHLIGHT, noteNumber, quoteOf, textOf, offsetsOf, rangeOf, paintMarks, lightAll, attach };
}));
