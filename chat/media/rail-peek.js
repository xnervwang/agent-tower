// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rail (chat.css #rail) of a narrow Claude Code or OpenCode page, drawn while it is in use. A page 400px wide or
 * narrower (RAIL_NARROW) keeps no room for the rail beside the log's column, as the Claude Code panel keeps only its
 * 16px margin there, so the rail stands over the right edge of the log's words (claude-row-look.css); it is hidden at
 * rest and shows while this file has rail-peek on it:
 *   - as the log is scrolled by the wheel, or by a key that moves through it while the focus is in no text field
 *     (Page Up and Page Down, Home and End, the arrows up and down, the space bar, and , and . which move as the rail's
 *     arrows do), and for SHOW_MS after;
 *   - while the pointer is over the log's scrollbar, or over the rail's place or within PAD of it, and for SHOW_MS
 *     after it leaves there or the page.
 * The page's sheet draws it too while one of its buttons has the keyboard's focus and while its list is open. On a
 * wider page the rail keeps its room and shows at all times, and nothing here runs.
 *
 * The page loads this file as window.RailPeek before chat.js, which makes one with create({ rail, log }). The functions
 * read the parts they are given as they run, so the tests give them stand-ins, a window's media query, timers and
 * frames among them.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RailPeek = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The pages that keep no room for the rail: the same query as claude-row-look.css's. */
  const RAIL_NARROW = '(max-width: 400px)';
  const SHOW_MS = 1200;
  const PAD = 4;
  const KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', ' ', ',', '.']);

  /* Whether `t`, a key's target, is a place one types in, where the keys above move the caret rather than the log. */
  const typing = (t) => !!t && (t.isContentEditable === true || /^(INPUT|TEXTAREA|SELECT)$/.test(String(t.tagName || '')));
  /* Whether the point (x, y) is over the log's scrollbar, `sb` wide at the right of the log's box `log`, or over the
     rail's box `rail` (null while it is not laid out) or within PAD of it. */
  function inBand(x, y, log, sb, rail) {
    if (typeof x !== 'number' || typeof y !== 'number') return false;
    if (log && sb > 0 && x >= log.right - sb && x <= log.right && y >= log.top && y <= log.bottom) return true;
    return !!rail && rail.width > 0 && rail.height > 0
      && x >= rail.left - PAD && x <= rail.right + PAD && y >= rail.top - PAD && y <= rail.bottom + PAD;
  }

  function create({ rail, log, doc = typeof document !== 'undefined' ? document : null, win = typeof window !== 'undefined' ? window : null,
    ms = SHOW_MS, later = (f, t) => setTimeout(f, t), cancel = (h) => clearTimeout(h),
    frame = (f) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(f) : later(f, 16)) } = {}) {
    if (!rail || !log || !doc) return null;
    const query = win && typeof win.matchMedia === 'function' ? win.matchMedia(RAIL_NARROW) : null;
    const narrow = () => !query || query.matches === true;
    let timer = null;
    let over = false;
    let asked = false;
    let at = null;
    const shown = () => rail.classList.contains('rail-peek');
    function hideLater() {
      if (timer !== null) cancel(timer);
      timer = later(() => { timer = null; if (!over) rail.classList.remove('rail-peek'); }, ms);
    }
    /* Shown now and for `ms` after. */
    function peek() {
      if (rail.hidden || !narrow()) return;
      if (!shown()) rail.classList.add('rail-peek');
      hideLater();
    }
    /* Where the pointer is, read once a frame. */
    function look() {
      asked = false;
      const now = !!at && narrow() && !rail.hidden
        && inBand(at.x, at.y, log.getBoundingClientRect(), Math.max(0, (log.offsetWidth || 0) - (log.clientWidth || 0)), rail.getBoundingClientRect());
      if (now === over) return;
      over = now;
      if (now) {
        if (timer !== null) { cancel(timer); timer = null; }
        rail.classList.add('rail-peek');
      } else if (shown()) hideLater();
    }
    log.addEventListener('wheel', peek, { passive: true });
    doc.addEventListener('keydown', (e) => {
      if (KEYS.has(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && !typing(e.target)) peek();
    }, true);
    doc.addEventListener('pointermove', (e) => {
      at = { x: e.clientX, y: e.clientY };
      if (!asked && (over || narrow())) { asked = true; frame(look); }
    }, { passive: true });
    const left = () => { at = null; if (over) { over = false; hideLater(); } };
    if (doc.documentElement && typeof doc.documentElement.addEventListener === 'function') doc.documentElement.addEventListener('mouseleave', left);
    return { peek, look, over: () => over };
  }

  return { create, inBand, RAIL_NARROW, SHOW_MS, PAD, KEYS };
}));
