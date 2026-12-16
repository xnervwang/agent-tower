// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether an edit's or a write's row on a Claude Code or an OpenCode page draws its change side by side, the removed
 * lines on the left and the added ones on the right, or in one column, as the Claude Code panel's new look decides it
 * for a call's row (media/chat.js, the row's change). The tests require this file; the page loads it as
 * window.ClaudeRowSides before chat.js.
 *
 * - A change that both adds and removes lines (hasTwoSides) is drawn side by side while its box is at least WIDE
 *   pixels wide, and in one column in a narrower box; any other change, a new file's lines among them, always in one
 *   column.
 * - The box's width is followed as the panel follows it (sides): one ResizeObserver for all boxes. Until a box has been
 *   measured, its width is taken to be the page's less PAGE_ROOM or the column's (the page's --dock) less DOCK_ROOM,
 *   whichever is less, as the panel takes it before it has measured. Once measured, a change of STEP pixels or less is
 *   not followed unless the page's own width changed with it and it crossed WIDE, so that what drawing the change the
 *   other way does to the box (a scroll bar that comes or goes) does not draw it back again. A box of no width (a closed
 *   row) keeps the width it had. When a box's width crosses WIDE, its change is drawn again (follow's `flip`), in the
 *   next frame, all the boxes that crossed together.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeRowSides = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const WIDE = 1200;
  const STEP = 32;
  const PAGE_ROOM = 52;
  const DOCK_ROOM = 20;
  /* The column's width when the page does not set --dock: the panel's widest transcript. */
  const DOCK = 1280;

  /* Whether change `change` ({ added, removed }) has lines on both sides to draw side by side. */
  function hasTwoSides(change) {
    return !!change && Number(change.added) > 0 && Number(change.removed) > 0;
  }

  /* The widths of the boxes of window `win`'s page: of(box, change) whether `change` in `box` is drawn side by side;
     follow(box, flip) watches the box's width, `flip` run whenever it crosses WIDE (a later call for the same box takes
     the place of the earlier `flip`); widthOf(box) the width taken for the box. Without a ResizeObserver a box keeps
     the width it is first taken to have. */
  function sides(win) {
    const Observer = win && typeof win.ResizeObserver === 'function' ? win.ResizeObserver : null;
    const known = new WeakMap();
    let dock = 0;
    const guess = () => {
      if (!dock) {
        let v = NaN;
        try { v = parseFloat(win.getComputedStyle(win.document.body).getPropertyValue('--dock')); } catch (_) { v = NaN; }
        dock = v > 0 ? v : DOCK;
      }
      return Math.min(win.innerWidth - PAGE_ROOM, dock - DOCK_ROOM);
    };
    let watch = null;
    /* The boxes to draw again, drawn in the next frame rather than while the observer reports: drawing a change the
       other way changes the height of the rows around it, which other observers of the page watch, and their reports
       would then be put off past this frame. */
    const due = new Set();
    let frame = false;
    const drawDue = () => {
      frame = false;
      const list = [...due];
      due.clear();
      for (const k of list) if (k.flip) k.flip();
    };
    const flipLater = (k) => {
      due.add(k);
      if (frame) return;
      if (typeof win.requestAnimationFrame !== 'function') { drawDue(); return; }
      frame = true;
      win.requestAnimationFrame(drawDue);
    };
    const resized = (entries) => {
      for (const e of entries) {
        const was = known.get(e.target);
        if (!was) continue;
        const width = e.contentRect.width;
        if (width === 0) {
          /* A box taken off the page: no longer watched. */
          if (e.target.isConnected === false) { watch.unobserve(e.target); known.delete(e.target); }
          continue;
        }
        const page = win.innerWidth;
        const crossed = page !== was.page && (width < WIDE) !== (was.width < WIDE);
        if (was.measured && Math.abs(width - was.width) <= STEP && !crossed) continue;
        const flips = (width >= WIDE) !== (was.width >= WIDE);
        was.width = width;
        was.page = page;
        was.measured = true;
        if (flips) flipLater(was);
      }
    };
    function widthOf(box) {
      const k = known.get(box);
      return k ? k.width : guess();
    }
    function of(box, change) {
      return hasTwoSides(change) && widthOf(box) >= WIDE;
    }
    function follow(box, flip) {
      const k = known.get(box);
      if (k) { k.flip = flip; return; }
      known.set(box, { width: guess(), page: win.innerWidth, measured: false, flip });
      if (!Observer) return;
      if (!watch) watch = new Observer(resized);
      watch.observe(box);
    }
    return { of, follow, widthOf };
  }

  return { WIDE, STEP, PAGE_ROOM, DOCK_ROOM, DOCK, hasTwoSides, sides };
}));
