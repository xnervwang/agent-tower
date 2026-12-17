// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On a Claude Code or OpenCode page, the height of the time line over a call's row or an answered question's row, which
 * places the row's dot where anchor-scope is not supported (older VS Code releases). There the rows name no anchors, so
 * chat.css cannot place the dot by the row's name (anchor(--cc-row-name)) and falls back to the middle of the row's
 * first line; the time line, while it shows, is over the name, and the fallback adds its height, --cc-meta-h on the
 * row, so that the dot and the line down the rows stay level with the name, as they do where anchors work.
 *
 * Each row's time line is watched with one ResizeObserver, which gives its height once laid out, so nothing is read
 * from the page while it draws; a row's value is written only when it changes, and none is written while the line shows
 * nothing (0, the fallback's own). The rows are found as the page adds them to the log (a MutationObserver), and so is
 * a time line put into a row later. Nothing is watched where anchor-scope is supported, on a Codex page, or where
 * either observer is missing. The tests require this file; the page loads it as window.ClaudeDotMeta, which starts
 * itself.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ClaudeDotMeta = factory();
}(typeof self !== 'undefined' ? self : this, () => {
  /* The rows whose dot chat.css places by the row's name, and the custom property whose value it adds to the
     fallback. */
  const ROWS = '.tool.tl:not(.subagent), .question.settled.tl';
  const VAR = '--cc-meta-h';
  /* Rows added inside a reply's words or code are not looked for. */
  const NOT_IN = '.md, pre, code';

  /* Whether window `win` needs the heights: a page that is not Codex's, whose CSS has no anchor-scope, with both
     observers. */
  function needed(win) {
    const doc = win && win.document;
    if (!doc || !doc.body || doc.body.dataset.agent === 'Codex') return false;
    if (typeof win.ResizeObserver !== 'function' || typeof win.MutationObserver !== 'function') return false;
    const css = win.CSS;
    return !(css && typeof css.supports === 'function' && css.supports('anchor-scope: all'));
  }

  /* The height a ResizeObserver entry gives, rounded to a hundredth of a pixel. */
  function heightOf(entry) {
    const box = entry && entry.borderBoxSize;
    const first = Array.isArray(box) || (box && typeof box.length === 'number') ? box[0] : box;
    const h = first && typeof first.blockSize === 'number' ? first.blockSize : (entry && entry.contentRect ? entry.contentRect.height : 0);
    return Math.round((Number(h) || 0) * 100) / 100;
  }

  /* The value to write on a row whose time line is `h` high; '' for 0. */
  function valueOf(h) {
    return h > 0 ? `${h}px` : '';
  }

  /* Watches the rows of `log` in window `win`; returns a function that stops it. */
  function watch(win, log) {
    if (!log) return () => {};
    const seen = new WeakSet();
    const sizes = new win.ResizeObserver((entries) => {
      for (const e of entries) {
        const row = e.target.parentElement;
        if (!row) continue;
        const v = valueOf(heightOf(e));
        if (row.style.getPropertyValue(VAR) === v) continue;
        if (v) row.style.setProperty(VAR, v);
        else row.style.removeProperty(VAR);
      }
    });
    const meta = (row) => {
      const m = row.querySelector(':scope > .meta');
      if (m && !seen.has(m)) { seen.add(m); sizes.observe(m); }
    };
    const take = (n) => {
      if (!n || n.nodeType !== 1) return;
      if (n.matches(ROWS)) { meta(n); return; }
      if (n.classList.contains('meta')) { if (n.parentElement && n.parentElement.matches(ROWS)) meta(n.parentElement); return; }
      if (n.closest(NOT_IN)) return;
      for (const row of n.querySelectorAll(ROWS)) meta(row);
    };
    for (const row of log.querySelectorAll(ROWS)) meta(row);
    const added = new win.MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) take(n);
    });
    added.observe(log, { childList: true, subtree: true });
    return () => { added.disconnect(); sizes.disconnect(); };
  }

  /* Starts in a page that needs it, once its log is there. */
  function start(win) {
    if (!needed(win)) return null;
    return watch(win, win.document.getElementById('log'));
  }
  if (typeof window !== 'undefined' && typeof document !== 'undefined' && !(typeof module === 'object' && module.exports)) {
    start(window);
  }

  return { ROWS, VAR, needed, heightOf, valueOf, watch, start };
}));
