// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The change a Claude Code call proposes, in a dialog over the chat page, as the Claude Code panel's new look shows it
 * while the call's request waits with its card folded to its title: a click on the change under the call's row, Enter
 * on it, or the row's Open diff opens it there (media/chat.js), the change not having been made, so that no editor
 * could show it. The look is media/claude-diff-preview.css.
 *
 * - The dialog is over a dim that covers the page, at the top of it, named by its title: the file's name and the
 *   change's counts ("1 line added, 1 removed" to a screen reader), then Close; under them the change, drawn by the
 *   page.
 * - It opens with the focus on Close; Tab and Shift+Tab go round Close and the change and stay in the dialog; Escape,
 *   Close or a click on the dim closes it, and the focus goes back to what opened it (`back`). One dialog at a time.
 * - It is at most the page's height less 16px, and 35px from the top while it has room for that.
 *
 * The tests require this file; the page loads it as window.ClaudeDiffPreview before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeDiffPreview = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const CLOSE = 'Close';
  const BODY = 'Proposed change';
  /* The room over the dialog while the page has it, and what the dim keeps round it. */
  const TOP = 35;
  const EDGE = 8;
  let shown = null;
  let seq = 0;

  /* The parts of the dialog the focus goes round: its Close and any part of the change that takes the focus. */
  const stops = (dialog) => [...dialog.querySelectorAll('button, [tabindex="0"]')].filter((e) => !e.hidden && e.getClientRects().length > 0);

  /* Closes the dialog that is open, the focus going back to what opened it while that is in the page. */
  function close() {
    const s = shown;
    if (!s) return;
    shown = null;
    s.doc.removeEventListener('keydown', s.keys, true);
    if (s.win) s.win.removeEventListener('resize', s.place);
    s.dim.remove();
    if (s.back && s.back.isConnected && typeof s.back.focus === 'function') s.back.focus({ preventScroll: true });
    if (typeof s.onClose === 'function') s.onClose();
  }

  /*
   * Opens the dialog: `doc` the page's document, `name` the file's name, `counts` [{ t, k }] the change's counts as the
   * row shows them ('add' or 'del') and `said` how a screen reader hears them, `icon(name)` an icon element, `draw(box)`
   * fills the box of the change, `back` takes the focus once the dialog closes and `onClose()` is called then. Gives
   * the dialog.
   */
  function open({ doc, name, counts = [], said = '', icon = null, draw, back = null, onClose = null }) {
    close();
    const make = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const dim = make('div', 'cc-preview-dim');
    const dialog = make('div', 'cc-preview');
    const id = `cc-preview-title-${++seq}`;
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', id);
    dialog.tabIndex = -1;
    const head = make('div', 'cc-preview-head');
    const title = make('div', 'cc-preview-title');
    title.id = id;
    const file = make('bdi', '', name);
    file.setAttribute('dir', 'ltr');
    title.append(file);
    const figures = make('span', 'cc-preview-counts');
    if (said) { figures.setAttribute('role', 'img'); figures.setAttribute('aria-label', said); }
    counts.forEach((c, i) => { if (i) figures.append(doc.createTextNode(' ')); figures.append(make('span', c.k === 'add' ? 'n-add' : 'n-del', c.t)); });
    const shut = make('button', 'cc-preview-close');
    shut.type = 'button';
    shut.title = CLOSE;
    shut.setAttribute('aria-label', CLOSE);
    if (icon) shut.append(icon('close'));
    shut.addEventListener('click', (e) => { e.stopPropagation(); close(); });
    head.append(title, ...(counts.length ? [figures] : []), shut);
    const body = make('div', 'cc-preview-body');
    /* The change takes the focus, for its lines to be scrolled and read, as the panel's does. */
    body.tabIndex = 0;
    body.setAttribute('role', 'group');
    body.setAttribute('aria-label', BODY);
    dialog.append(head, body);
    dim.append(dialog);
    if (typeof draw === 'function') draw(body);
    dim.addEventListener('mousedown', (e) => { if (e.target === dim) e.preventDefault(); });
    dim.addEventListener('click', (e) => { if (e.target === dim) close(); });
    const win = doc.defaultView || null;
    /* 35px from the top while the page has room for that over the dialog, as much as it has otherwise. */
    const place = () => {
      const h = win ? win.innerHeight : 0;
      dialog.style.marginTop = `${Math.max(0, Math.min(TOP, h - 2 * EDGE - dialog.getBoundingClientRect().height))}px`;
    };
    const keys = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
      if (e.key !== 'Tab') return;
      const list = stops(dialog);
      if (!list.length) { e.preventDefault(); return; }
      const at = list.indexOf(doc.activeElement);
      const next = e.shiftKey ? (at <= 0 ? list[list.length - 1] : list[at - 1]) : (at < 0 || at === list.length - 1 ? list[0] : list[at + 1]);
      e.preventDefault();
      e.stopPropagation();
      next.focus();
    };
    shown = { doc, dim, dialog, back, keys, place, win, onClose };
    doc.body.append(dim);
    doc.addEventListener('keydown', keys, true);
    if (win) win.addEventListener('resize', place);
    place();
    shut.focus();
    return dialog;
  }

  /* Whether a dialog is open. */
  const isOpen = () => !!shown;

  return { open, close, isOpen, CLOSE, BODY, TOP, EDGE };
}));
