// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rail (chat.css #rail) kept off an open request, on every agent's page. An open request waits at the log's foot,
 * right where the rail is centred, and is as wide as the message box, so the rail's buttons would cover its right edge,
 * its fold button and its corner and take their clicks. Where the topmost open request starts, down from the top of the
 * log's part of the page, is the rail's --rail-ask-top, which the page's #rail rules keep it 4px over (codex-chrome.css,
 * claude-row-look.css); a figure standing on a request's top edge (claude-perch.css) counts with the request. Where the
 * rail has no room over it, less than the rail's height and 4px over and under it, the request in the log takes rail-by,
 * and so does the bottom bar with a request in the message box's place where the rail reaches within 4px of what of the
 * bar covers it: the foot of the bar's fading strip where the rail stands over the bar (a Claude Code or OpenCode page,
 * claude-menu-look.css), the bar's top where the bar stands over the rail (a Codex page, whose rail ends 4px over it,
 * codex-chrome.css); the rail takes rail-by in either case. With no request at all, the rail alone takes rail-by where it
 * reaches as far into the bar: a window too short for it, where the page's #rail rules leave it 4px under the log's top
 * with its foot over the message box and its buttons. What that does is the same on every agent's page
 * (claude-row-look.css): the rail is hidden while it has no room, the request and the bar keeping the message box's width. A Codex page's
 * suggestion of Approve for me (codex-composer.js) waits in the message box's place as such a request does and counts
 * as one; it never settles, it goes. A request in the log scrolled out above the log's top, all of it, does not count:
 * the rail, below it, cannot meet it. Measured again in the next frame once a request is painted, opens, settles or
 * goes, and as one's size, the bottom bar's or the log's changes, so that the rail comes back once it has room again;
 * as the log scrolls while a request waits, which moves a request in the log that is not its last row (a message you
 * queued while it waits comes after it, and the log following its end pushes the request up); once the page has drawn a
 * whole view it was sent again (measure), which can take away a request without painting it, and from then on as the
 * bar's or the log's size changes, with no request too; and as a request's figure is drawn or hidden.
 *
 * Every length is a layout length in CSS pixels, as getBoundingClientRect returns it: a window drawn at a scale that is
 * not a whole number (a zoomed-out or scaled screen) lays some edges on whole screen pixels, so that a box can be a
 * fraction of a pixel off its whole height, which offsetHeight would round away. Where the request starts is given to
 * the rail at the whole screen pixel at or above it, so that the rail ends no less than 4px over it at any scale.
 *
 * The page loads this file as window.RailOver before codex-timeline.js and chat.js. A page makes one with create() and
 * calls request(entry) for each request it paints ({ el }); the entry keeps railAsk while its request is open. The
 * functions read the page's document as they run, so the tests can give them stand-ins for its parts.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RailOver = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const ASKS = '#log > .permission:not(.settled), #log > .question:not(.settled), #dock > .permission:not(.settled), #dock > .question:not(.settled), '
    + '#dock > .cx-nudge-card';
  /* When every comma-separated part of ASKS selects a child of an element by that element's id, the ids of those
     parents (the log, the dock); null when a part selects anything else. */
  const PARENTS = (() => {
    const ids = [];
    for (const part of ASKS.split(',')) {
      const m = /^\s*#([\w-]+)\s*>\s*[^\s>+~]+\s*$/.exec(part);
      if (!m) return null;
      if (!ids.includes(m[1])) ids.push(m[1]);
    }
    return Object.freeze(ids);
  })();
  /* The requests of ASKS in document `doc`, in the order of PARENTS and then of their children. They are looked for
     among the children of the PARENTS elements rather than by matching ASKS against every element of the page: in a
     long conversation that takes milliseconds, and the rail is measured each time the bottom bar's or the log's size
     changes, as the message box growing by a line does while a request is open. Where a parent's children or a child's
     matches() cannot be read, the whole document is searched. */
  function asksIn(doc) {
    if (PARENTS && typeof doc.getElementById === 'function') {
      const out = [];
      let read = true;
      for (const id of PARENTS) {
        const p = doc.getElementById(id);
        if (!p) continue;
        if (!p.children || typeof p.children[Symbol.iterator] !== 'function') { read = false; break; }
        for (const c of p.children) {
          if (!c || typeof c.matches !== 'function') { read = false; break; }
          if (c.matches(ASKS)) out.push(c);
        }
        if (!read) break;
      }
      if (read) return out;
    }
    return [...doc.querySelectorAll(ASKS)];
  }

  /* Whether `e` is drawn where it is laid out: claude-perch.css hides the figure, keeping its box, while the page is too
     short for it (data-off), while less of it is in sight than it needs (data-cut) and in a high contrast theme. */
  const drawn = (e) => typeof getComputedStyle !== 'function' || getComputedStyle(e).visibility !== 'hidden';
  /* Where a request starts, counting the figure on its top edge while the figure stands there and is drawn
     (claude-perch.js puts it right before the request and draws it in .cc-perch-stage); with the figure hidden, the
     request's own top. */
  function topOf(c) {
    let top = c.getBoundingClientRect().top;
    const perch = c.previousElementSibling;
    if (perch && perch.classList && perch.classList.contains('cc-perch') && typeof perch.querySelector === 'function') {
      const stage = perch.querySelector('.cc-perch-stage');
      const r = stage && stage.getClientRects && stage.getClientRects().length && drawn(stage) ? stage.getBoundingClientRect() : null;
      if (r && r.height > 0) top = Math.min(top, r.top);
    }
    return top;
  }
  const heightOf = (rail) => (typeof rail.getBoundingClientRect === 'function' ? rail.getBoundingClientRect().height : rail.offsetHeight) || 0;
  /* `v` CSS pixels down to a whole screen pixel of the page (devicePixelRatio screen pixels to a CSS pixel). */
  function onDots(v) {
    const dpr = typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1;
    return Math.round(Math.floor(v * dpr + 1e-4) / dpr * 1000) / 1000;
  }
  /* Whether the bottom bar, whose computed style is `barStyle`, stands over the rail, its z-index above the rail's in
     the page's one stacking context: then its fading strip covers the rail from the bar's top. */
  function coveredBy(rail, barStyle) {
    const z = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : 0; };
    return !!barStyle && z(barStyle.zIndex) > z(getComputedStyle(rail).zIndex);
  }
  /* Whether `rail` reaches within 4px of what of bar `bar` covers it: the foot of the bar's fading strip where the rail
     stands over the bar, the bar's top where the bar stands over the rail. */
  function pastBar(rail, bar) {
    const barStyle = getComputedStyle(bar);
    const fade = coveredBy(rail, barStyle) ? 0 : parseFloat(barStyle.paddingTop) || 0;
    return rail.getBoundingClientRect().bottom > bar.getBoundingClientRect().top + fade - 4 + 0.5;
  }
  /* A figure on a request's top edge drawn or hidden (claude-perch.js toggles these on it and on its stage). */
  const FIGURE = ['data-off', 'data-cut'];
  const isFigure = (n) => !!n && !!n.classList && (n.classList.contains('cc-perch') || n.classList.contains('cc-perch-stage'));

  function create() {
    let watch = null;
    let scrolling = false;
    let shown = null;
    let frame = 0;
    const watched = new Set();
    function keep() {
      frame = 0;
      const rail = document.getElementById('rail');
      const mid = document.getElementById('middle');
      if (!rail || !mid) return;
      for (const c of watched) {
        if (c.isConnected && !c.classList.contains('settled')) continue;
        watched.delete(c);
        if (watch) watch.unobserve(c);
        c.classList.remove('rail-by');
      }
      const open = asksIn(document).filter((c) => !c.hidden && c.getBoundingClientRect().height > 0);
      for (const c of open) if (watch && !watched.has(c)) { watched.add(c); watch.observe(c); }
      const midTop = mid.getBoundingClientRect().top;
      /* Those of the log all scrolled out above its top are past the rail. */
      const asks = open.filter((c) => !(c.parentElement && c.parentElement.id === 'log') || c.getBoundingClientRect().bottom > midTop);
      for (const c of open) if (!asks.includes(c) && c.classList.contains('rail-by')) c.classList.remove('rail-by');
      const top = asks.length ? Math.min(...asks.map(topOf)) - midTop : null;
      const at = top === null ? '' : `${onDots(top)}px`;
      if (rail.style.getPropertyValue('--rail-ask-top') !== at) {
        if (at) rail.style.setProperty('--rail-ask-top', at);
        else rail.style.removeProperty('--rail-ask-top');
      }
      /* No room: less than the rail's height and 4px over and under it above the request. That is measured from where
         the request starts, not from the screen pixel the rail is given, which is never below it: where the rail has
         room, its place from that pixel keeps it at least 4px over the request, and the least top the page's #rail
         rules give it keeps it at least 4px under the log's top. */
      const h = rail.hidden ? 0 : heightOf(rail);
      const by = top !== null && h > 0 && top < h + 8;
      for (const c of asks) if (c.classList.contains('rail-by') !== (by && c.parentElement && c.parentElement.id === 'log')) c.classList.toggle('rail-by');
      /* A request in the message box's place is in the bottom bar. Where the rail has no room over the bar (the page's
         #rail rules let it into the bar's fading strip up to 4px short of the strip's foot where it stands over the bar,
         end it 4px over the bar's top where the bar stands over it, and place it no higher than 4px under the log's
         top), the bar takes rail-by. */
      const bar = document.getElementById('bottom');
      if (bar && bar.classList) {
        const low = h > 0 && asks.some((c) => c.parentElement && c.parentElement.id === 'dock') && pastBar(rail, bar);
        if (bar.classList.contains('rail-by') !== low) bar.classList.toggle('rail-by');
        /* With no request, a rail reaching into the bar stands over the message box and its buttons: hidden as well, the
           bar, which holds no request, left unmarked. */
        const none = h > 0 && !asks.length && pastBar(rail, bar);
        if (rail.classList && rail.classList.contains('rail-by') !== (by || low || none)) rail.classList.toggle('rail-by');
      } else if (rail.classList && rail.classList.contains('rail-by') !== by) rail.classList.toggle('rail-by');
    }
    /* Called once the request of `entry` is painted: the rail is measured in the next frame while the request is open,
       and once more as it settles or goes. */
    /* The bar's, the log's and the status line's sizes, followed once the rail is first measured. */
    function watchSizes() {
      if (watch || typeof ResizeObserver !== 'function') return;
      watch = new ResizeObserver(() => { if (!frame) keep(); });
      for (const id of ['log', 'bottom', 'status']) { const n = document.getElementById(id); if (n) watch.observe(n); }
      for (const c of watched) watch.observe(c);
    }
    function request(entry) {
      if (!entry || !entry.el || typeof document === 'undefined' || typeof document.getElementById !== 'function' || !document.getElementById('rail')) return;
      const open = !entry.el.classList.contains('settled');
      if (!open && !entry.railAsk) return;
      entry.railAsk = open;
      if (!scrolling && typeof ResizeObserver === 'function') {
        scrolling = true;
        watchSizes();
        /* The log scrolled moves a request in it, which changes none of these sizes: measured once a frame while one
           waits. */
        const log = document.getElementById('log');
        if (log && typeof log.addEventListener === 'function') {
          log.addEventListener('scroll', () => {
            if (frame || !watched.size) return;
            if (typeof requestAnimationFrame === 'function') frame = requestAnimationFrame(keep);
            else keep();
          }, { passive: true });
        }
      }
      /* A figure drawn or hidden, and the theme (a high contrast one hides the figure), change no size that the
         ResizeObserver above sees. */
      if (!shown && typeof MutationObserver === 'function') {
        shown = new MutationObserver((list) => { if (list.some((m) => m.target === document.body || isFigure(m.target))) measure(); });
        for (const id of ['log', 'dock']) { const n = document.getElementById(id); if (n) shown.observe(n, { subtree: true, attributes: true, attributeFilter: FIGURE }); }
        if (document.body) shown.observe(document.body, { attributes: true, attributeFilter: ['class'] });
      }
      if (frame) return;
      if (typeof requestAnimationFrame === 'function') frame = requestAnimationFrame(keep);
      else keep();
    }
    /* Measures the rail in the next frame even when no request was painted, as after the page drew a whole view
       again. */
    function measure() {
      if (typeof document === 'undefined' || typeof document.getElementById !== 'function' || !document.getElementById('rail')) return;
      watchSizes();
      if (frame) return;
      if (typeof requestAnimationFrame === 'function') frame = requestAnimationFrame(keep);
      else keep();
    }
    return { request, keep, measure };
  }

  return { create, ASKS, PARENTS, asksIn, topOf, onDots, coveredBy };
}));
