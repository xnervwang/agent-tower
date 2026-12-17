// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How long ago each row of an empty page's Recent sessions was, kept current as the Claude Code panel keeps its list's:
 * worked out again once a minute while the list is up. The name a screen reader is given for the row the focus is on
 * keeps the time it had while the focus stays on it, as the panel's does, so that it is not said again each minute.
 *
 * The page loads this file as window.RecentAges before chat.js, whose paintRecent() calls keep() with the rows it drew
 * that show a time, and stops the clock keep() returns before it draws the list again.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RecentAges = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* As often as the panel works its list's times out again. */
  const EVERY = 60000;

  /*
   * rows: [{ row, meta, at, label }], each row's button, the element of its time, the time of its conversation (ms)
   * and label(when), the row's name for a screen reader with `when` as its time.
   * o: { age(at), the time `at` written as how long ago; focused(row), whether the focus is on the row; every, the ms
   * between two times worked out; setInterval and clearInterval, the page's by default }.
   * Gives the function that stops the clock.
   */
  function keep(rows, o) {
    const list = (Array.isArray(rows) ? rows : []).filter((r) => r && r.row && r.meta && typeof r.at === 'number' && isFinite(r.at));
    const start = o.setInterval || ((fn, ms) => setInterval(fn, ms));
    const stop = o.clearInterval || ((id) => clearInterval(id));
    if (!list.length || typeof o.age !== 'function') return () => {};
    /* The rows whose name kept its time while the focus was on them. */
    const held = new Set();
    const tick = () => {
      for (const r of list) {
        const when = String(o.age(r.at) || '');
        if (!when) continue;
        if (r.meta.textContent !== when) r.meta.textContent = when;
        const focused = typeof o.focused === 'function' && o.focused(r.row) === true;
        if (focused && held.has(r.row)) continue;
        if (typeof r.label === 'function') {
          const name = r.label(when);
          if (r.row.getAttribute('aria-label') !== name) r.row.setAttribute('aria-label', name);
        }
        if (focused) held.add(r.row);
        else held.delete(r.row);
      }
    };
    const id = start(tick, o.every > 0 ? o.every : EVERY);
    return () => stop(id);
  }

  return { EVERY, keep };
}));
