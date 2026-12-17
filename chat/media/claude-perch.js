// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The small orange figure on the top edge of Claude Code's open request card, as the Claude Code panel's new look draws
 * it, for the chat page (media/chat.js calls paint for each request and question card it fills on a Claude Code page in
 * the new look; the look is media/claude-perch.css). The tests require this file; the page loads it as
 * window.ClaudePerch before chat.js.
 *
 * - The figure is drawn here cell by cell (FIGURE): 12 cells wide and 9 high, the cell 3 CSS pixels rounded to whole
 *   device pixels (cellOf), so 36 by 27 at a scale of 1. Its body and its raised hand are in Claude's orange, its eyes
 *   dark (claude-perch.css).
 * - It goes right before the card (`.cc-perch`, hidden from screen readers, taking no pointer), its stage 20px in from
 *   the card's right edge with its foot on the card's top (claude-perch.css). In the log it is held over the card as the
 *   card is held over the bar under the log (`--cc-perch-under`, the card's height and the inset the card is held at,
 *   which may reach below the log's padding); the card's left and right edges
 *   are given to it as `--cc-perch-start` and `--cc-perch-end`, from its own edges.
 * - It climbs up into view, then waves its hand: for a question or a plan to review soon after the card shows, for any
 *   other request only after a few seconds (`data-late`, lateFor). With motion reduced (`still`, or the system's or
 *   VS Code's setting) it shows without moving.
 * - It is not drawn (`data-off`) while the card's view is under 600px (the page too short for it; a card that lists the
 *   steps of its view, data-view-under, says so itself), or while the card
 *   takes the tall room: a command given the room at the top, or, with the chat's text larger than 13px, a card over its
 *   room in a view under 600px times that scale (offOf). Nor in a high contrast theme (claude-perch.css). It hides while
 *   less than 97% of it is in sight (`data-cut`).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudePerch = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The figure, a row of cells to a line from its top: h its hand, b its body, e an eye, '.' nothing. The hand stands one
     row above the body's top, at its right. */
  const FIGURE = Object.freeze([
    '..........hh',
    '..bbbbbbbbhh',
    '..bebbbbeb..',
    'bbbbbbbbbb..',
    'bbbbbbbbbb..',
    '..bbbbbbbb..',
    '..bbbbbbbb..',
    '..b.b..b.b..',
    '..b.b..b.b..',
  ]);
  const COLS = 12;
  const ROWS = 9;
  /* The cell in CSS pixels at a scale of 1. */
  const CELL = 3;
  /* The view under which the figure is not drawn, at the chat's 13px. */
  const LEAST_VIEW = 600;
  /* The share of the figure that has to be in sight. */
  const IN_SIGHT = 0.97;
  /* The requests whose figure climbs soon after the card shows. */
  const SOON = new Set(['AskUserQuestion', 'ExitPlanMode']);
  const SVG = 'http://www.w3.org/2000/svg';

  /* The cell in CSS pixels at device pixel ratio `dpr`: 3, rounded to whole device pixels, at least one. */
  function cellOf(dpr) {
    const r = Number(dpr) > 0 ? Number(dpr) : 1;
    return Math.max(1, Math.ceil(CELL * r - 0.5)) / r;
  }
  /* The path of the cells of FIGURE marked `mark`: a rectangle for each run of them on a line, in cells, the top line
     at y = -1. */
  function pathOf(mark) {
    let d = '';
    FIGURE.forEach((line, row) => {
      for (let x = 0; x < line.length;) {
        if (line[x] !== mark) { x++; continue; }
        let end = x;
        while (end < line.length && line[end] === mark) end++;
        d += `M${x} ${row - 1}h${end - x}v1h-${end - x}z`;
        x = end;
      }
    });
    return d;
  }
  /* Whether the figure of a request for tool `tool` climbs only after the late delay. */
  function lateFor(tool) {
    return !SOON.has(String(tool || ''));
  }
  /* Why the figure of a card is not drawn, '' when it is: 'view' for a view under LEAST_VIEW, 'tall' for a card in its
     tall room. m: { view, scale (the chat's text size over 13px), takesTop (a command given the room at the top), over
     (the card over its room) }. */
  function offOf(m) {
    const view = Number(m && m.view) || 0;
    const scale = Number(m && m.scale) > 0 ? Number(m.scale) : 1;
    if (view < LEAST_VIEW) return 'view';
    if (m.takesTop || (view < LEAST_VIEW * scale && m.over)) return 'tall';
    return '';
  }

  /* The figure's parts, for page `doc`. */
  function make(doc) {
    const el = doc.createElement('div');
    el.className = 'cc-perch';
    el.setAttribute('aria-hidden', 'true');
    el.dataset.perch = '';
    const stage = doc.createElement('div');
    stage.className = 'cc-perch-stage';
    const svg = doc.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', `0 -1 ${COLS} ${ROWS}`);
    svg.setAttribute('shape-rendering', 'crispEdges');
    for (const [mark, cls] of [['b', ''], ['h', 'cc-perch-hand'], ['e', 'cc-perch-eyes']]) {
      const p = doc.createElementNS(SVG, 'path');
      p.setAttribute('d', pathOf(mark));
      if (cls) p.setAttribute('class', cls);
      svg.append(p);
    }
    stage.append(svg);
    el.append(stage);
    return { el, stage };
  }

  /* The figure of each card that has one, by the card. */
  const perches = new Map();
  /* The pages watched, by the page. */
  const pages = new WeakMap();

  /* The card's view: the page's, as the card has it (ClaudeCommandCap.viewFor); a card over the message box, inside the
     bar under the log, gives back its own height and its figure's, which the bar's blocks count. A card that lists the
     steps of its view (data-view-under, ClaudeCommandCap.paintUnder) is under LEAST_VIEW exactly when it lists it. */
  function viewOf(card, s, doc) {
    const C = doc.defaultView && doc.defaultView.ClaudeCommandCap;
    if (!C) return Infinity;
    let view = C.viewFor(doc, card);
    const bar = doc.getElementById('bottom');
    if (bar && bar.contains(card)) {
      const win = doc.defaultView;
      const flow = (e) => { const c = win.getComputedStyle(e); return e.offsetHeight + (parseFloat(c.marginTop) || 0) + (parseFloat(c.marginBottom) || 0); };
      view += flow(card) + Math.max(0, flow(s.el));
    }
    const steps = card.getAttribute('data-view-under');
    if (steps !== null) view = steps.split(/\s+/).includes(String(LEAST_VIEW)) ? Math.min(view, LEAST_VIEW - 1) : Math.max(view, LEAST_VIEW);
    return view;
  }
  /* Lays card `card`'s figure out: its edges and its height on the strip, and whether it is drawn. */
  function measure(card, s) {
    const doc = s.doc;
    if (!card.isConnected || !s.el.isConnected) return;
    const win = doc.defaultView;
    const scale = (parseFloat(win.getComputedStyle(card).fontSize) || 13) / 13;
    const off = offOf({ view: viewOf(card, s, doc), scale, takesTop: card.matches('[data-command-takes~="top"]'), over: card.scrollHeight - card.clientHeight > 1 });
    if (off) { if (s.el.dataset.off !== off) s.el.dataset.off = off; } else if (s.el.dataset.off !== undefined) delete s.el.dataset.off;
    /* Not drawn over the message box, the figure has no box to measure its edges from (claude-perch.css): they keep the
       ones it had, rather than ones that would put it past the page's side as it shows again. */
    if (!s.el.getClientRects().length) return;
    const c = card.getBoundingClientRect();
    const p = s.el.getBoundingClientRect();
    const set = (k, v) => { if (s.el.style.getPropertyValue(k) !== v) s.el.style.setProperty(k, v); };
    set('--cc-perch-start', `${c.left - p.left}px`);
    set('--cc-perch-end', `${p.right - c.right}px`);
    /* Held as high over the log's foot as the card's top: its height and the inset it is held at. */
    set('--cc-perch-under', `${c.height + (parseFloat(win.getComputedStyle(card).bottom) || 0)}px`);
    set('--cc-cell', `${cellOf(win.devicePixelRatio)}px`);
  }
  /* Puts card `card`'s figure right before it, or takes it away while the card is not on the page. */
  function place(card, s) {
    if (!card.isConnected || !card.parentNode) { if (s.el.parentNode) s.el.remove(); return false; }
    if (card.previousElementSibling !== s.el) card.before(s.el);
    return true;
  }
  /* Takes card `card`'s figure away and stops watching it. */
  function drop(card) {
    const s = perches.get(card);
    if (!s) return;
    perches.delete(card);
    for (const o of [s.sizes, s.takes, s.sight]) if (o) o.disconnect();
    if (s.frame) s.doc.defaultView.cancelAnimationFrame(s.frame);
    s.el.remove();
  }
  /* Lays card `card`'s figure out again in the next frame, once: what it changes of the figure's height is then not a
     change the size watch is still delivering. */
  function soon(card, s) {
    const win = s.doc.defaultView;
    if (typeof win.requestAnimationFrame !== 'function') { measure(card, s); return; }
    if (s.frame) return;
    s.frame = win.requestAnimationFrame(() => { s.frame = 0; if (perches.get(card) === s) measure(card, s); });
  }
  /* Watches page `doc` once: a row the log or the box above the message box gains or loses can move a card or end it,
     and change the view (ClaudeCommandCap.asksOnly), as can the page's size. */
  function watch(doc) {
    if (pages.has(doc)) return;
    const win = doc.defaultView;
    const again = () => {
      for (const [card, s] of perches) {
        if (s.doc !== doc) continue;
        if (!card.isConnected) { drop(card); continue; }
        if (place(card, s)) measure(card, s);
      }
    };
    const M = win && win.MutationObserver;
    const rows = typeof M === 'function' ? new M(again) : null;
    if (rows) for (const id of ['log', 'dock']) { const e = doc.getElementById(id); if (e) rows.observe(e, { childList: true }); }
    if (win && typeof win.addEventListener === 'function') win.addEventListener('resize', again);
    pages.set(doc, { rows, again });
  }

  /* Draws or takes away the figure of request card `card`. o: { on (the card waits for its answer), tool (the request's
     tool), still (motion reduced), doc }. */
  function paint(card, o = {}) {
    if (!card) return null;
    if (!o.on) { drop(card); return null; }
    const doc = o.doc || card.ownerDocument;
    let s = perches.get(card);
    if (!s) {
      s = { ...make(doc), doc };
      perches.set(card, s);
      const win = doc.defaultView;
      const R = win && win.ResizeObserver;
      if (typeof R === 'function') {
        s.sizes = new R(() => soon(card, s));
        s.sizes.observe(card);
        s.sizes.observe(s.el);
      }
      /* The room a command takes and the steps of the card's view (claude-command-cap.js) decide whether the figure is
         drawn. */
      const M = win && win.MutationObserver;
      if (typeof M === 'function') {
        s.takes = new M(() => measure(card, s));
        s.takes.observe(card, { attributes: true, attributeFilter: ['data-command-takes', 'data-view-under'] });
      }
      const I = win && win.IntersectionObserver;
      if (typeof I === 'function') {
        s.sight = new I((list) => {
          const last = list[list.length - 1];
          if (last) s.stage.toggleAttribute('data-cut', last.intersectionRatio < IN_SIGHT);
        }, { threshold: IN_SIGHT });
        s.sight.observe(s.stage);
      }
      watch(doc);
    }
    s.stage.toggleAttribute('data-late', lateFor(o.tool));
    s.stage.toggleAttribute('data-still', !!o.still);
    if (place(card, s)) measure(card, s);
    return s.el;
  }
  /* The figure of card `card`, or null. */
  const perchOf = (card) => (perches.has(card) ? perches.get(card).el : null);

  return { FIGURE, COLS, ROWS, CELL, LEAST_VIEW, IN_SIGHT, cellOf, pathOf, lateFor, offOf, make, paint, perchOf };
}));
