// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The cards over the message box that ask about a setting step aside for a request, on every agent's page: Agent
 * Tower's ask for a token mode (token-ask.js) and a Codex page's ask to trust the work plan hooks (codex-composer.js
 * showTrustAsk), and any card the page docks over the box with the class `dock-yields`. They are no part of the
 * conversation and can wait, while a request cannot go on until it is answered; stacked over the box with one, they
 * left a narrow page's request a strip of its own height with a scroll bar inside it, or pushed the page's header out
 * of the page.
 *
 * - While a request waits on the page, an approval, a question or a plan in the log or over the box as rail-over.js
 *   counts them (ASKS), or a Codex page's Implement this plan? over the box, the dock is marked `data-request-waits`
 *   (MARK) and dock-yield.css takes those cards out of the page. Each stays where it is, still asking, and is back as
 *   it was once no request waits: what the user has not answered yet is not lost. The mark follows the requests as
 *   they come, are answered and go, and as the page draws a whole view again, watching the log and the dock.
 * - In a page too narrow for those cards to keep their buttons beside their words, dock-yield.css shows the first of
 *   them alone; the next shows once it is answered.
 * - A box the page draws for a moment over the message box, as the box over the context ring, is not drawn over a
 *   waiting request either: overAsk(doc, rect) says whether a place is over the part of one that shows, and
 *   create()'s `changed(on)` is told each time the mark comes or goes, so that a box open as a request comes is
 *   placed again.
 *
 * The page loads this file as window.DockYield after rail-over.js and before chat.js, which makes one with create({
 * doc, dock, log, changed }); the tests require it.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rail-over.js'));
  else root.DockYield = factory(root.RailOver);
}(typeof self !== 'undefined' ? self : this, (RailOver) => {
  /* The requests that wait, as the rail keeps off them, and the plan's Implement this plan? over the box. */
  const ASKS = `${RailOver.ASKS}, #dock > #implementAsk`;
  /* The classes of the cards that step aside (dock-yield.css names the same). */
  const YIELDS = Object.freeze(['tk-ask-wrap', 'cx-trust-ask-wrap', 'dock-yields']);
  const MARK = 'data-request-waits';
  /* What a change to which shows, settles or hides a request; with the value an attribute had, so that one written again
     with the same value counts as no change (changed()). */
  const WATCH = Object.freeze({ childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'], attributeOldValue: true });
  /* When every comma-separated part of ASKS selects a child of an element by that element's id ("#log >
     .permission:not(.settled)", "#dock > #implementAsk"), the ids of those parent elements; null when a part selects
     anything else. */
  const PARENTS = (() => {
    const ids = [];
    for (const part of ASKS.split(',')) {
      const m = /^\s*#([\w-]+)\s*>\s*[^\s>+~]+\s*$/.exec(part);
      if (!m) return null;
      if (!ids.includes(m[1])) ids.push(m[1]);
    }
    return Object.freeze(ids);
  })();

  /* The children of the PARENTS elements in document `doc`; null when the document cannot look them up or a child
     cannot be matched. */
  function childrenOf(doc) {
    if (!PARENTS || typeof doc.getElementById !== 'function') return null;
    const out = [];
    for (const id of PARENTS) {
      const p = doc.getElementById(id);
      if (!p) continue;
      for (const c of p.children || []) {
        if (!c || typeof c.matches !== 'function') return null;
        out.push(c);
      }
    }
    return out;
  }

  /* Whether a request waits in document `doc`: one of ASKS not hidden. They are looked for among the children of the log
     and the dock (childrenOf()) where ASKS names those alone, rather than by matching ASKS against every element of
     the page: in a long conversation that takes milliseconds, and waits() runs again for most changes in the dock. */
  function waits(doc) {
    if (!doc || typeof doc.querySelectorAll !== 'function') return false;
    const kids = childrenOf(doc);
    if (kids) {
      for (const c of kids) if (!c.hidden && c.matches(ASKS)) return true;
      return false;
    }
    for (const c of doc.querySelectorAll(ASKS)) if (c && !c.hidden) return true;
    return false;
  }

  /* False for a mutation record `r` that changed nothing: an attribute written again with the value it had, as the page
     rewrites a button's hidden on each key typed. True for any other record. */
  function changed(r) {
    if (!r || r.type !== 'attributes' || !r.target || typeof r.target.getAttribute !== 'function') return true;
    return r.oldValue !== r.target.getAttribute(r.attributeName);
  }

  /* The part of element `e` that shows, { left, top, right, bottom }: its box cut by each element round it that clips
     what overflows it, as the log does; null when none of it shows. */
  function shownRect(doc, e) {
    const view = doc && doc.defaultView;
    const style = (n) => (view && typeof view.getComputedStyle === 'function' ? view.getComputedStyle(n) : null);
    if (typeof e.getClientRects === 'function' && !e.getClientRects().length) return null;
    const b = e.getBoundingClientRect();
    let r = { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
    for (let p = e.parentElement; p && p !== doc.body && p !== doc.documentElement; p = p.parentElement) {
      const cs = style(p);
      if (!cs || (cs.overflowX === 'visible' && cs.overflowY === 'visible')) continue;
      const c = p.getBoundingClientRect();
      r = { left: Math.max(r.left, c.left), top: Math.max(r.top, c.top), right: Math.min(r.right, c.right), bottom: Math.min(r.bottom, c.bottom) };
    }
    return r.right > r.left && r.bottom > r.top ? r : null;
  }

  /* Whether place `rect` ({ left, top, right, bottom }, as getBoundingClientRect gives it) is over the part that shows
     of a request waiting in document `doc` (ASKS); a place that only touches one's edge is not. */
  function overAsk(doc, rect) {
    if (!doc || typeof doc.querySelectorAll !== 'function' || !rect) return false;
    for (const c of doc.querySelectorAll(ASKS)) {
      if (!c || c.hidden || typeof c.getBoundingClientRect !== 'function') continue;
      const s = shownRect(doc, c);
      if (s && rect.left < s.right && s.left < rect.right && rect.top < s.bottom && s.top < rect.bottom) return true;
    }
    return false;
  }

  /* o: { doc, dock, log, changed } */
  function create(o = {}) {
    const doc = o.doc || (typeof document !== 'undefined' ? document : null);
    const dock = o.dock || (doc && doc.getElementById ? doc.getElementById('dock') : null);
    const log = o.log || (doc && doc.getElementById ? doc.getElementById('log') : null);
    function paint() {
      if (!dock || typeof dock.setAttribute !== 'function') return false;
      const on = waits(doc);
      const was = typeof dock.hasAttribute === 'function' ? dock.hasAttribute(MARK) : false;
      if (on && !was) dock.setAttribute(MARK, '');
      else if (!on && was) dock.removeAttribute(MARK);
      if (on !== was && typeof o.changed === 'function') o.changed(on);
      return on;
    }
    /* Marked as the requests change, in the same task as the change, before the page is drawn with it. */
    if (typeof MutationObserver === 'function') {
      const watch = new MutationObserver((records) => { if (!Array.isArray(records) || !records.length || records.some(changed)) paint(); });
      for (const n of [log, dock]) if (n) watch.observe(n, WATCH);
    }
    paint();
    return { paint, waiting: () => !!dock && typeof dock.hasAttribute === 'function' && dock.hasAttribute(MARK) };
  }

  return { ASKS, YIELDS, MARK, WATCH, PARENTS, waits, changed, shownRect, overAsk, create };
}));
