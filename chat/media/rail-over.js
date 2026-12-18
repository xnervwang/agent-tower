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
 * and so does the bottom bar with a request in the message box's place where the rail reaches past the bar's fading
 * strip; the rail takes rail-by in either case. What that does is the same on every agent's page (claude-row-look.css):
 * the rail is hidden while it has no room, the request and the bar keeping the message box's width. A Codex page's
 * suggestion of Approve for me (codex-composer.js) waits in the message box's place as such a request does and counts
 * as one; it never settles, it goes. Measured again in the next frame once a request is painted, opens, settles or
 * goes, and as one's size, the bottom bar's or the log's changes, so that the rail comes back once it has room again;
 * and once the page has drawn a whole view it was sent again (measure), which can take away a request without
 * painting it.
 *
 * The page loads this file as window.RailOver before codex-timeline.js and chat.js. A page makes one with create() and
 * calls request(entry) for each request it paints ({ el }); the entry keeps railAsk while its request is open. The
 * functions read the page's document as they run, so the tests give them stand-ins of its parts.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RailOver = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const ASKS = '#log > .permission:not(.settled), #log > .question:not(.settled), #dock > .permission:not(.settled), #dock > .question:not(.settled), '
    + '#dock > .cx-nudge-card';

  /* Where a request starts, with the figure on its top edge when it stands there (claude-perch.js puts it right before
     the request and draws it in .cc-perch-stage). */
  function topOf(c) {
    let top = c.getBoundingClientRect().top;
    const perch = c.previousElementSibling;
    if (perch && perch.classList && perch.classList.contains('cc-perch') && typeof perch.querySelector === 'function') {
      const stage = perch.querySelector('.cc-perch-stage');
      const r = stage && stage.getClientRects && stage.getClientRects().length ? stage.getBoundingClientRect() : null;
      if (r && r.height > 0) top = Math.min(top, r.top);
    }
    return top;
  }

  function create() {
    let watch = null;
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
      const asks = [...document.querySelectorAll(ASKS)].filter((c) => !c.hidden && c.getBoundingClientRect().height > 0);
      for (const c of asks) if (watch && !watched.has(c)) { watched.add(c); watch.observe(c); }
      const top = asks.length ? Math.min(...asks.map(topOf)) - mid.getBoundingClientRect().top : null;
      const at = top === null ? '' : `${Math.round(top)}px`;
      if (rail.style.getPropertyValue('--rail-ask-top') !== at) {
        if (at) rail.style.setProperty('--rail-ask-top', at);
        else rail.style.removeProperty('--rail-ask-top');
      }
      /* No room: less than the rail's height and 4px over and under it above the request. */
      const by = top !== null && !rail.hidden && rail.offsetHeight > 0 && top < rail.offsetHeight + 8;
      for (const c of asks) if (c.classList.contains('rail-by') !== (by && c.parentElement && c.parentElement.id === 'log')) c.classList.toggle('rail-by');
      /* A request in the message box's place is in the bottom bar, which stands over the rail. Where the rail has no room
         over the bar (chat.css #rail lets it into the bar's fading strip up to 4px short of the strip's foot, and no
         higher than 4px under the log's top), the bar takes rail-by. */
      const bar = document.getElementById('bottom');
      if (bar && bar.classList) {
        let low = false;
        if (!rail.hidden && rail.offsetHeight > 0 && asks.some((c) => c.parentElement && c.parentElement.id === 'dock')) {
          const fade = parseFloat(getComputedStyle(bar).paddingTop) || 0;
          low = rail.getBoundingClientRect().bottom > bar.getBoundingClientRect().top + fade - 4 + 0.5;
        }
        if (bar.classList.contains('rail-by') !== low) bar.classList.toggle('rail-by');
        if (rail.classList && rail.classList.contains('rail-by') !== (by || low)) rail.classList.toggle('rail-by');
      } else if (rail.classList && rail.classList.contains('rail-by') !== by) rail.classList.toggle('rail-by');
    }
    /* The request of `entry` painted: measured in the next frame while it is open, and once more as it settles or goes. */
    function request(entry) {
      if (!entry || !entry.el || typeof document === 'undefined' || typeof document.getElementById !== 'function' || !document.getElementById('rail')) return;
      const open = !entry.el.classList.contains('settled');
      if (!open && !entry.railAsk) return;
      entry.railAsk = open;
      if (!watch && typeof ResizeObserver === 'function') {
        watch = new ResizeObserver(() => { if (!frame) keep(); });
        for (const id of ['log', 'bottom', 'status']) { const n = document.getElementById(id); if (n) watch.observe(n); }
      }
      if (frame) return;
      if (typeof requestAnimationFrame === 'function') frame = requestAnimationFrame(keep);
      else keep();
    }
    /* Measured in the next frame whatever was painted: after the page drew a whole view again, whose requests may be
       gone with none of them painted. */
    function measure() {
      if (typeof document === 'undefined' || typeof document.getElementById !== 'function' || !document.getElementById('rail')) return;
      if (frame) return;
      if (typeof requestAnimationFrame === 'function') frame = requestAnimationFrame(keep);
      else keep();
    }
    return { request, keep, measure };
  }

  return { create, ASKS, topOf };
}));
