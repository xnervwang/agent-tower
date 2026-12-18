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
 * - The message box of an empty conversation has a figure of its own (paintBox, which media/claude-permission-mode.js
 *   calls whenever it paints the line over the box): the panel's, in frames (BOX_FRAMES), on the box's top 20px in from
 *   its right edge, in a high contrast theme too. It greets 1.6s after it shows and when clicked, and falls asleep
 *   after a minute with the page focused and nothing pressed, a z over its head, until a key or a press wakes it
 *   (player). It gives way to a request card's figure, and is not drawn while the log has less room over the box than
 *   its height or something stands over the box. With motion reduced it stands still.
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
    boxesAgain(s.doc);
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
      boxesAgain(doc);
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
    boxesAgain(doc);
    return s.el;
  }
  /* The figure that sits on the message box of an empty conversation, as the panel's new look draws it (paintBox,
     claude-perch.css): 24 by 16 of its own pixels, two to a cell, so 36 by 24 at a scale of 1. Each frame is its body,
     its shade, its eyes and what is drawn around it (the z over its head as it sleeps), as paths in its own pixels; the
     frames are the Claude Code extension's own (ThirdPartyNotices.txt). */
  const BOX_FRAMES = Object.freeze([
    ['M4 0h16v2h-16zM4 2h2v2h-2zM8 2h8v2h-8zM18 2h2v2h-2zM0 4h24v4h-24zM4 8h16v4h-16zM4 12h2v4h-2zM8 12h2v4h-2zM14 12h2v4h-2zM18 12h2v4h-2z', '', 'M6 2h2v2h-2zM16 2h2v2h-2z', ''],
    ['M4 1h16v2h-16zM4 3h20v2h-20zM4 5h2v2h-2zM8 5h16v1h-16zM8 6h7v1h-7zM18 6h6v1h-6zM1 7h19v3h-19zM2 10h18v1h-18zM4 11h16v2h-16zM4 13h2v3h-2zM8 13h2v3h-2zM14 13h2v3h-2zM18 13h2v3h-2z', '', 'M6 5h2v2h-2zM15 6h3v1h-3z', ''],
    ['M4 1h16v2h-16zM4 3h20v2h-20zM4 5h2v2h-2zM8 5h16v1h-16zM8 6h7v1h-7zM18 6h6v1h-6zM4 7h16v1h-16zM1 8h19v3h-19zM2 11h18v1h-18zM4 12h16v1h-16zM4 13h2v3h-2zM8 13h2v3h-2zM14 13h2v3h-2zM18 13h2v3h-2z', '', 'M6 5h2v2h-2zM15 6h3v1h-3z', ''],
    ['M4 0h16v2h-16zM0 2h6v2h-6zM8 2h8v2h-8zM18 2h2v2h-2zM0 4h20v1h-20zM0 5h24v1h-24zM1 6h23v1h-23zM2 7h22v1h-22zM4 8h20v1h-20zM4 9h16v3h-16zM4 12h2v4h-2zM8 12h2v4h-2zM14 12h2v4h-2zM18 12h2v4h-2z', '', 'M6 2h2v2h-2zM16 2h2v2h-2z', 'M1 -3h2v1h-2zM-1 -2h4v1h-4zM-4 -1h5v1h-5zM-4 0h3v1h-3zM-4 1h7v1h-7z'],
    ['M0 -1h4v1h-4zM0 0h20v2h-20zM0 2h6v1h-6zM8 2h8v2h-8zM18 2h2v2h-2zM4 3h2v1h-2zM4 4h16v1h-16zM4 5h20v4h-20zM4 9h16v3h-16zM4 12h2v4h-2zM8 12h2v4h-2zM14 12h2v4h-2zM18 12h2v4h-2z', '', 'M6 2h2v2h-2zM16 2h2v2h-2z', 'M-3 -7h1v5h-1zM-3 -2h6v1h-6z'],
    ['M4 0h16v3h-16zM4 3h2v2h-2zM8 3h8v2h-8zM18 3h2v1h-2zM18 4h6v1h-6zM2 5h22v1h-22zM1 6h23v1h-23zM2 7h22v1h-22zM2 8h18v1h-18zM0 9h20v3h-20zM4 12h2v4h-2zM8 12h2v4h-2zM14 12h2v4h-2zM18 12h2v4h-2z', '', 'M6 3h2v2h-2zM16 3h2v2h-2z', 'M-8 3h2v1h-2zM-9 4h4v1h-4zM-9 5h5v1h-5zM-8 6h4v1h-4zM-7 7h9v1h-9zM-5 8h7v1h-7z'],
    ['M4 0h16v3h-16zM4 3h2v2h-2zM8 3h8v2h-8zM18 3h2v2h-2zM4 5h20v4h-20zM0 9h20v3h-20zM0 12h6v1h-6zM8 12h2v4h-2zM14 12h2v4h-2zM18 12h2v4h-2zM4 13h2v3h-2z', '', 'M6 3h2v2h-2zM16 3h2v2h-2z', 'M-9 10h1v1h-1zM-9 11h2v1h-2zM-8 12h2v1h-2zM-7 13h2v1h-2zM-6 14h2v1h-2zM-5 15h6v1h-6z'],
    ['M4 0h16v3h-16zM4 3h2v1h-2zM8 3h8v2h-8zM18 3h6v2h-6zM0 4h6v1h-6zM0 5h24v2h-24zM0 7h20v1h-20zM4 8h16v4h-16zM4 12h2v4h-2zM8 12h2v4h-2zM14 12h2v4h-2zM18 12h2v4h-2z', '', 'M6 3h2v2h-2zM16 3h2v2h-2z', 'M-10 12h2v1h-2zM-8 13h2v1h-2zM-6 14h2v1h-2zM-5 15h6v1h-6z'],
    ['M2 -4h4v2h-4zM12 -4h4v2h-4zM1 -2h5v1h-5zM12 -2h5v1h-5zM1 -1h16v3h-16zM3 2h14v1h-14zM3 3h1v2h-1zM6 3h8v2h-8zM16 3h1v2h-1zM3 5h14v7h-14zM3 12h2v4h-2zM7 12h2v4h-2zM13 12h2v4h-2zM17 12h1v4h-1z', 'M17 -1h2v13h-2zM18 12h1v4h-1z', 'M4 3h2v2h-2zM14 3h2v2h-2z', 'M-9 9h1v1h-1zM-9 10h2v1h-2zM-8 11h2v1h-2zM-7 12h2v1h-2zM-6 13h2v1h-2zM-5 14h6v1h-6z'],
    ['M2 1h12v3h-12zM-1 3h2v1h-2zM-2 4h3v2h-3zM4 4h6v3h-6zM12 4h2v3h-2zM-2 6h2v1h-2zM-2 7h1v1h-1zM2 7h12v3h-12zM-2 10h16v2h-16zM-2 12h6v2h-6zM6 12h2v2h-2zM12 12h2v2h-2zM-2 14h7v1h-7zM6 14h3v1h-3zM12 14h3v1h-3zM3 15h2v1h-2zM7 15h2v1h-2zM13 15h2v1h-2z', 'M14 1h4v11h-4zM1 2h1v4h-1zM0 6h2v1h-2zM-1 7h3v1h-3zM-2 8h4v1h-4zM16 12h2v2h-2zM16 14h3v1h-3zM17 15h2v1h-2z', 'M2 4h2v3h-2zM10 4h2v3h-2z', 'M-9 10h1v1h-1zM-9 11h2v1h-2zM-8 12h2v1h-2zM-7 13h2v1h-2zM-6 14h2v1h-2zM-5 15h6v1h-6z'],
    ['M2 2h12v3h-12zM4 5h6v2h-6zM12 5h2v2h-2zM2 7h12v1h-12zM-1 8h15v4h-15zM2 12h12v1h-12zM2 13h2v1h-2zM6 13h2v1h-2zM12 13h2v1h-2zM2 14h3v1h-3zM6 14h3v1h-3zM12 14h3v1h-3zM3 15h2v1h-2zM7 15h2v1h-2zM13 15h2v1h-2z', 'M14 2h4v11h-4zM-2 9h1v3h-1zM-2 12h4v1h-4zM16 13h2v1h-2zM16 14h3v1h-3zM17 15h2v1h-2z', 'M2 5h2v2h-2zM10 5h2v2h-2z', 'M-9 9h1v1h-1zM-9 10h2v1h-2zM-8 11h2v1h-2zM-7 12h2v1h-2zM-6 13h2v1h-2zM-5 14h6v1h-6z'],
    ['M2 2h12v3h-12zM4 5h6v2h-6zM12 5h2v2h-2zM-1 7h15v4h-15zM2 11h12v2h-12zM2 13h2v1h-2zM6 13h2v1h-2zM12 13h2v1h-2zM2 14h3v1h-3zM6 14h3v1h-3zM12 14h3v1h-3zM3 15h2v1h-2zM7 15h2v1h-2zM13 15h2v1h-2z', 'M14 2h4v11h-4zM-2 12h4v3h-4zM16 13h2v1h-2zM16 14h3v1h-3zM17 15h2v1h-2z', 'M2 5h2v2h-2zM10 5h2v2h-2z', 'M-9 10h1v1h-1zM-9 11h2v1h-2zM-8 12h2v1h-2zM-7 13h2v1h-2zM-6 14h2v1h-2zM-5 15h6v1h-6z'],
    ['M2 2h12v3h-12zM4 5h6v2h-6zM12 5h2v2h-2zM2 7h12v2h-12zM-1 9h15v4h-15zM-1 13h5v1h-5zM6 13h2v1h-2zM12 13h2v1h-2zM2 14h3v1h-3zM6 14h3v1h-3zM12 14h3v1h-3zM3 15h2v1h-2zM7 15h2v1h-2zM13 15h2v1h-2z', 'M14 2h4v11h-4zM-2 7h4v2h-4zM-2 9h1v3h-1zM16 13h2v1h-2zM16 14h3v1h-3zM17 15h2v1h-2z', 'M2 5h2v2h-2zM10 5h2v2h-2z', 'M-9 10h1v1h-1zM-9 11h2v1h-2zM-8 12h2v1h-2zM-7 13h2v1h-2zM-6 14h2v1h-2zM-5 15h6v1h-6z'],
    ['M2 2h12v3h-12zM4 5h6v2h-6zM12 5h2v2h-2zM-1 7h15v4h-15zM2 11h12v2h-12zM2 13h2v1h-2zM6 13h2v1h-2zM12 13h2v1h-2zM2 14h3v1h-3zM6 14h3v1h-3zM12 14h3v1h-3zM-2 15h4v1h-4zM3 15h2v1h-2zM7 15h2v1h-2zM13 15h2v1h-2z', 'M14 2h4v11h-4zM-2 12h4v3h-4zM16 13h2v1h-2zM16 14h3v1h-3zM17 15h2v1h-2z', 'M2 5h2v2h-2zM10 5h2v2h-2z', 'M-9 10h1v1h-1zM-9 11h2v1h-2zM-8 12h2v1h-2zM-7 13h2v1h-2zM-6 14h2v1h-2zM-5 15h3v1h-3z'],
    ['M2 2h12v3h-12zM4 5h6v2h-6zM12 5h2v2h-2zM2 7h12v2h-12zM-1 9h15v3h-15zM-2 12h16v1h-16zM-2 13h6v1h-6zM6 13h2v1h-2zM12 13h2v1h-2zM-2 14h7v1h-7zM6 14h3v1h-3zM12 14h3v1h-3zM-2 15h4v1h-4zM3 15h2v1h-2zM7 15h2v1h-2zM13 15h2v1h-2z', 'M14 2h4v11h-4zM-2 7h4v2h-4zM-2 9h1v3h-1zM16 13h2v1h-2zM16 14h3v1h-3zM17 15h2v1h-2z', 'M2 5h2v2h-2zM10 5h2v2h-2z', 'M-9 10h1v1h-1zM-9 11h2v1h-2zM-8 12h2v1h-2zM-7 13h2v1h-2zM-6 14h2v1h-2zM-5 15h3v1h-3z'],
    ['M3 1h12v3h-12zM0 3h2v1h-2zM-1 4h3v2h-3zM5 4h6v3h-6zM13 4h2v3h-2zM-1 6h2v1h-2zM-1 7h1v1h-1zM3 7h12v2h-12zM1 9h14v1h-14zM-1 10h16v2h-16zM-2 12h7v1h-7zM6 12h2v2h-2zM12 12h2v2h-2zM-2 13h6v1h-6zM-2 14h7v1h-7zM6 14h3v1h-3zM12 14h3v1h-3zM3 15h2v1h-2zM7 15h2v1h-2zM13 15h2v1h-2z', 'M15 1h4v11h-4zM2 2h1v4h-1zM1 6h2v1h-2zM0 7h3v1h-3zM-1 8h4v1h-4zM16 12h2v2h-2zM16 14h3v1h-3zM17 15h2v1h-2z', 'M3 4h2v3h-2zM11 4h2v3h-2z', 'M-8 6h1v1h-1zM-8 7h2v1h-2zM-7 8h2v1h-2zM-6 9h2v1h-2zM-5 10h2v1h-2zM-4 11h3v1h-3z'],
    ['M4 0h14v3h-14zM6 3h8v2h-8zM16 3h2v1h-2zM2 5h14v1h-14zM17 5h5v4h-5zM1 6h15v1h-15zM0 7h16v1h-16zM-2 8h18v2h-18zM3 10h15v1h-15zM4 11h14v1h-14zM4 12h2v4h-2zM8 12h2v4h-2zM14 12h2v4h-2z', 'M18 0h2v4h-2zM16 4h4v1h-4zM16 5h1v4h-1zM16 9h4v1h-4zM18 10h2v6h-2z', 'M4 3h2v2h-2zM14 3h2v2h-2z', 'M0 5h2v1h-2zM-1 6h2v1h-2zM-3 7h3v1h-3zM-4 8h2v2h-2zM-4 10h7v1h-7z'],
    ['M4 1h16v2h-16zM4 3h20v2h-20zM4 5h2v2h-2zM8 5h8v2h-8zM18 5h6v2h-6zM4 7h16v1h-16zM1 8h19v3h-19zM2 11h18v1h-18zM4 12h16v1h-16zM4 13h2v3h-2zM8 13h2v3h-2zM14 13h2v3h-2zM18 13h2v3h-2z', '', 'M6 5h2v2h-2zM16 5h2v2h-2z', ''],
    ['M4 1h16v2h-16zM4 3h20v2h-20zM4 5h2v2h-2zM8 5h8v2h-8zM18 5h6v2h-6zM4 7h16v1h-16zM2 8h18v4h-18zM4 12h16v1h-16zM4 13h2v3h-2zM8 13h2v3h-2zM14 13h2v3h-2zM18 13h2v3h-2z', '', 'M6 5h2v2h-2zM16 5h2v2h-2z', ''],
    ['M4 0h16v2h-16zM4 2h2v2h-2zM8 2h8v2h-8zM18 2h2v2h-2zM4 4h16v1h-16zM0 5h24v4h-24zM4 9h16v3h-16zM4 12h2v4h-2zM8 12h2v4h-2zM14 12h2v4h-2zM18 12h2v4h-2z', '', 'M6 2h2v2h-2zM16 2h2v2h-2z', ''],
    ['M8 0h12v1h-12zM4 1h16v2h-16zM4 3h2v1h-2zM8 3h8v1h-8zM18 3h2v1h-2zM4 4h16v1h-16zM0 5h24v4h-24zM4 9h16v3h-16zM4 12h7v1h-7zM14 12h2v4h-2zM18 12h2v4h-2zM8 13h2v3h-2zM4 14h2v2h-2z', 'M4 13h2v1h-2z', 'M6 3h2v1h-2zM16 3h2v1h-2z', ''],
    ['M10 1h10v1h-10zM4 2h16v4h-16zM4 6h2v1h-2zM8 6h8v1h-8zM18 6h6v1h-6zM0 7h24v3h-24zM0 10h20v1h-20zM4 11h16v2h-16zM4 13h9v1h-9zM14 14h2v2h-2zM18 14h2v2h-2zM4 15h2v1h-2zM8 15h2v1h-2z', 'M14 13h2v1h-2zM18 13h2v1h-2zM4 14h2v1h-2zM8 14h2v1h-2z', 'M6 6h2v1h-2zM16 6h2v1h-2z', ''],
    ['M11 1h9v1h-9zM4 2h16v5h-16zM4 7h2v1h-2zM7 7h1v1h-1zM9 7h7v2h-7zM17 7h1v1h-1zM19 7h5v2h-5zM0 8h6v1h-6zM0 9h24v2h-24zM0 11h20v1h-20zM4 12h16v1h-16zM4 13h12v1h-12zM18 13h2v1h-2zM4 15h2v1h-2zM8 15h2v1h-2zM14 15h2v1h-2zM18 15h2v1h-2z', 'M4 14h2v1h-2zM8 14h2v1h-2zM14 14h2v1h-2zM18 14h2v1h-2z', 'M6 7h1v1h-1zM8 7h1v1h-1zM16 7h1v1h-1zM18 7h1v1h-1zM6 8h3v1h-3zM16 8h3v1h-3z', ''],
    ['M11 1h9v1h-9zM4 2h16v6h-16zM0 8h6v2h-6zM7 8h1v1h-1zM9 8h7v2h-7zM17 8h1v1h-1zM19 8h5v2h-5zM0 10h24v2h-24zM4 12h16v1h-16zM4 13h12v1h-12zM18 13h2v1h-2zM4 15h2v1h-2zM8 15h2v1h-2zM14 15h2v1h-2zM18 15h2v1h-2z', 'M4 14h2v1h-2zM8 14h2v1h-2zM14 14h2v1h-2zM18 14h2v1h-2z', 'M6 8h1v1h-1zM8 8h1v1h-1zM16 8h1v1h-1zM18 8h1v1h-1zM6 9h3v1h-3zM16 9h3v1h-3z', 'M8 -7h4v1h-4zM10 -6h2v1h-2zM9 -5h2v1h-2zM8 -4h2v1h-2zM8 -3h4v1h-4z'],
    ['M11 1h9v1h-9zM4 2h16v6h-16zM0 8h6v2h-6zM7 8h1v1h-1zM9 8h7v2h-7zM17 8h1v1h-1zM19 8h5v2h-5zM0 10h24v2h-24zM4 12h16v1h-16zM4 13h12v1h-12zM18 13h2v1h-2zM4 15h2v1h-2zM8 15h2v1h-2zM14 15h2v1h-2zM18 15h2v1h-2z', 'M4 14h2v1h-2zM8 14h2v1h-2zM14 14h2v1h-2zM18 14h2v1h-2z', 'M6 8h1v1h-1zM8 8h1v1h-1zM16 8h1v1h-1zM18 8h1v1h-1zM6 9h3v1h-3zM16 9h3v1h-3z', 'M8 -7h4v1h-4zM15 -7h4v1h-4zM10 -6h2v1h-2zM17 -6h2v1h-2zM9 -5h2v1h-2zM16 -5h2v1h-2zM8 -4h2v1h-2zM15 -4h2v1h-2zM8 -3h4v1h-4zM15 -3h4v1h-4z'],
    ['M11 1h9v1h-9zM4 2h16v6h-16zM0 8h6v2h-6zM7 8h1v1h-1zM9 8h7v2h-7zM17 8h1v1h-1zM19 8h5v2h-5zM0 10h24v2h-24zM4 12h16v1h-16zM4 13h12v1h-12zM18 13h2v1h-2zM4 15h2v1h-2zM8 15h2v1h-2zM14 15h2v1h-2zM18 15h2v1h-2z', 'M4 14h2v1h-2zM8 14h2v1h-2zM14 14h2v1h-2zM18 14h2v1h-2z', 'M6 8h1v1h-1zM8 8h1v1h-1zM16 8h1v1h-1zM18 8h1v1h-1zM6 9h3v1h-3zM16 9h3v1h-3z', 'M8 -7h4v1h-4zM15 -7h4v1h-4zM22 -7h4v1h-4zM10 -6h2v1h-2zM17 -6h2v1h-2zM24 -6h2v1h-2zM9 -5h2v1h-2zM16 -5h2v1h-2zM23 -5h2v1h-2zM8 -4h2v1h-2zM15 -4h2v1h-2zM22 -4h2v1h-2zM8 -3h4v1h-4zM15 -3h4v1h-4zM22 -3h4v1h-4z'],
    ['M11 0h9v1h-9zM4 1h16v6h-16zM0 7h6v2h-6zM7 7h1v1h-1zM9 7h7v2h-7zM17 7h1v1h-1zM19 7h5v2h-5zM0 9h24v2h-24zM4 11h16v1h-16zM4 12h12v1h-12zM18 12h2v1h-2zM4 14h2v2h-2zM8 14h2v2h-2zM14 14h2v2h-2zM18 14h2v2h-2z', 'M4 13h2v1h-2zM8 13h2v1h-2zM14 13h2v1h-2zM18 13h2v1h-2z', 'M6 7h1v1h-1zM8 7h1v1h-1zM16 7h1v1h-1zM18 7h1v1h-1zM6 8h3v1h-3zM16 8h3v1h-3z', 'M8 -7h4v1h-4zM15 -7h4v1h-4zM22 -7h4v1h-4zM10 -6h2v1h-2zM17 -6h2v1h-2zM24 -6h2v1h-2zM9 -5h2v1h-2zM16 -5h2v1h-2zM23 -5h2v1h-2zM8 -4h2v1h-2zM15 -4h2v1h-2zM22 -4h2v1h-2zM8 -3h4v1h-4zM15 -3h4v1h-4zM22 -3h4v1h-4z'],
    ['M11 0h9v1h-9zM4 1h16v6h-16zM0 7h6v2h-6zM7 7h1v1h-1zM9 7h7v2h-7zM17 7h1v1h-1zM19 7h5v2h-5zM0 9h24v2h-24zM4 11h16v1h-16zM4 12h12v1h-12zM18 12h2v1h-2zM4 14h2v2h-2zM8 14h2v2h-2zM14 14h2v2h-2zM18 14h2v2h-2z', 'M4 13h2v1h-2zM8 13h2v1h-2zM14 13h2v1h-2zM18 13h2v1h-2z', 'M6 7h1v1h-1zM8 7h1v1h-1zM16 7h1v1h-1zM18 7h1v1h-1zM6 8h3v1h-3zM16 8h3v1h-3z', 'M8 -7h4v1h-4zM10 -6h2v1h-2zM9 -5h2v1h-2zM8 -4h2v1h-2zM8 -3h4v1h-4z'],
    ['M13 -1h8v1h-8zM9 0h12v1h-12zM6 1h12v1h-12zM20 1h1v2h-1zM6 2h2v2h-2zM10 2h8v1h-8zM22 2h3v4h-3zM10 3h11v1h-11zM6 4h15v1h-15zM2 5h19v4h-19zM6 9h15v3h-15zM6 12h7v1h-7zM15 12h2v2h-2zM19 12h2v1h-2zM6 13h1v1h-1zM10 13h2v1h-2zM18 13h3v2h-3zM5 14h2v1h-2zM9 14h3v1h-3zM14 14h3v1h-3zM5 15h1v1h-1zM9 15h2v1h-2zM14 15h2v1h-2z', 'M5 1h1v4h-1zM21 2h1v4h-1zM1 5h1v4h-1zM5 9h1v5h-1zM4 14h1v2h-1z', 'M18 1h2v2h-2zM8 2h2v2h-2z', ''],
    ['M10 0h12v1h-12zM8 1h14v1h-14zM8 2h2v2h-2zM12 2h8v2h-8zM23 3h3v4h-3zM8 4h14v1h-14zM4 5h18v4h-18zM8 9h14v2h-14zM8 11h15v1h-15zM8 12h16v1h-16zM7 13h1v1h-1zM10 13h3v1h-3zM17 13h3v1h-3zM22 13h2v1h-2zM6 14h1v1h-1zM9 14h3v1h-3zM18 14h2v2h-2zM23 14h2v2h-2zM5 15h1v1h-1zM9 15h2v1h-2z', 'M6 1h2v4h-2zM22 3h1v4h-1zM2 5h2v4h-2zM6 9h2v4h-2zM5 13h2v1h-2zM4 14h2v1h-2zM4 15h1v1h-1z', 'M10 2h2v2h-2zM20 2h2v2h-2z', ''],
    ['M11 0h12v1h-12zM9 1h14v1h-14zM9 2h2v2h-2zM13 2h8v2h-8zM24 3h3v4h-3zM9 4h14v1h-14zM5 5h18v4h-18zM9 9h14v2h-14zM9 11h16v2h-16zM8 13h1v1h-1zM11 13h3v1h-3zM18 13h3v1h-3zM23 13h2v3h-2zM7 14h1v1h-1zM10 14h3v1h-3zM18 14h2v2h-2zM9 15h2v1h-2z', 'M7 1h2v4h-2zM23 3h1v4h-1zM3 5h2v4h-2zM7 9h2v4h-2zM6 13h2v1h-2zM5 14h2v1h-2zM4 15h2v1h-2z', 'M11 2h2v2h-2zM21 2h2v2h-2z', ''],
    ['M11 0h12v1h-12zM9 1h14v1h-14zM9 2h2v2h-2zM13 2h8v2h-8zM24 3h3v4h-3zM9 4h14v1h-14zM5 5h18v4h-18zM8 9h15v1h-15zM9 10h14v1h-14zM9 11h16v2h-16zM8 13h1v1h-1zM11 13h3v1h-3zM18 13h3v1h-3zM23 13h2v3h-2zM7 14h1v1h-1zM10 14h3v1h-3zM18 14h2v2h-2zM9 15h2v1h-2z', 'M7 1h2v4h-2zM23 3h1v4h-1zM3 5h2v4h-2zM7 9h1v1h-1zM7 10h2v3h-2zM6 13h2v1h-2zM5 14h2v1h-2zM4 15h2v1h-2z', 'M11 2h2v2h-2zM21 2h2v2h-2z', ''],
    ['M13 -1h8v1h-8zM9 0h12v1h-12zM7 1h11v1h-11zM20 1h1v2h-1zM7 2h1v2h-1zM10 2h8v1h-8zM22 2h3v4h-3zM10 3h11v1h-11zM7 4h14v1h-14zM3 5h18v4h-18zM7 9h14v3h-14zM7 12h6v1h-6zM15 12h2v2h-2zM19 12h2v1h-2zM10 13h2v1h-2zM18 13h3v2h-3zM6 14h1v1h-1zM9 14h3v1h-3zM14 14h3v1h-3zM5 15h1v1h-1zM9 15h2v1h-2zM14 15h2v1h-2z', 'M5 1h2v4h-2zM21 2h1v4h-1zM1 5h2v4h-2zM5 9h2v5h-2zM4 14h2v1h-2zM4 15h1v1h-1z', 'M18 1h2v2h-2zM8 2h2v2h-2z', ''],
    ['M3 -1h8v1h-8zM3 0h12v1h-12zM3 1h1v2h-1zM6 1h12v1h-12zM-1 2h3v4h-3zM6 2h8v1h-8zM16 2h2v2h-2zM3 3h11v1h-11zM3 4h15v1h-15zM3 5h19v4h-19zM3 9h15v3h-15zM3 12h2v1h-2zM7 12h2v2h-2zM11 12h7v1h-7zM3 13h3v2h-3zM12 13h2v1h-2zM17 13h1v2h-1zM7 14h3v1h-3zM12 14h3v1h-3zM8 15h2v1h-2zM13 15h2v1h-2zM18 15h1v1h-1z', 'M18 1h1v4h-1zM2 2h1v4h-1zM22 5h1v4h-1zM18 9h1v5h-1zM18 14h2v1h-2zM19 15h1v1h-1z', 'M4 1h2v2h-2zM14 2h2v2h-2z', ''],
    ['M2 0h12v1h-12zM2 1h14v1h-14zM4 2h8v2h-8zM14 2h2v2h-2zM-2 3h3v4h-3zM2 4h14v1h-14zM2 5h18v4h-18zM2 9h14v2h-14zM1 11h15v1h-15zM0 12h16v1h-16zM0 13h2v1h-2zM4 13h3v1h-3zM11 13h3v1h-3zM16 13h1v1h-1zM-1 14h2v2h-2zM4 14h2v2h-2zM12 14h3v1h-3zM17 14h1v1h-1zM13 15h2v1h-2zM18 15h1v1h-1z', 'M16 1h2v4h-2zM1 3h1v4h-1zM20 5h2v4h-2zM16 9h2v4h-2zM17 13h2v1h-2zM18 14h2v1h-2zM19 15h1v1h-1z', 'M2 2h2v2h-2zM12 2h2v2h-2z', ''],
    ['M1 0h12v1h-12zM1 1h14v1h-14zM3 2h8v2h-8zM13 2h2v2h-2zM-3 3h3v4h-3zM1 4h14v1h-14zM1 5h18v4h-18zM1 9h14v2h-14zM-1 11h16v2h-16zM-1 13h2v3h-2zM3 13h3v1h-3zM10 13h3v1h-3zM15 13h1v1h-1zM4 14h2v2h-2zM11 14h3v1h-3zM16 14h1v1h-1zM13 15h2v1h-2z', 'M15 1h2v4h-2zM0 3h1v4h-1zM19 5h2v4h-2zM15 9h2v4h-2zM16 13h2v1h-2zM17 14h2v1h-2zM18 15h2v1h-2z', 'M1 2h2v2h-2zM11 2h2v2h-2z', ''],
    ['M11 0h12v1h-12zM3 1h20v1h-20zM3 2h12v1h-12zM17 2h6v2h-6zM3 3h2v2h-2zM7 3h8v1h-8zM7 4h13v1h-13zM3 5h17v1h-17zM2 6h18v1h-18zM0 7h20v3h-20zM0 10h3v1h-3zM4 10h16v2h-16zM4 12h2v1h-2zM8 12h2v1h-2zM14 12h2v1h-2zM18 12h2v1h-2zM3 13h3v1h-3zM7 13h3v1h-3zM14 13h3v1h-3zM18 13h3v1h-3zM3 14h2v2h-2zM7 14h2v2h-2zM15 14h2v2h-2zM19 14h2v2h-2z', '', 'M15 2h2v2h-2zM5 3h2v2h-2z', ''],
    ['M13 -4h4v3h-4zM6 0h11v1h-11zM2 1h15v1h-15zM2 2h11v1h-11zM15 2h2v2h-2zM1 3h12v1h-12zM1 4h2v2h-2zM5 4h12v1h-12zM5 5h13v1h-13zM1 6h17v1h-17zM1 7h18v3h-18zM0 10h4v2h-4zM5 10h15v2h-15zM0 12h3v2h-3zM4 12h2v2h-2zM8 12h2v1h-2zM14 12h2v1h-2zM18 12h2v1h-2zM7 13h3v1h-3zM14 13h3v1h-3zM18 13h3v1h-3zM3 14h2v2h-2zM7 14h2v2h-2zM15 14h2v2h-2zM19 14h2v2h-2z', 'M13 -1h4v1h-4zM4 10h1v2h-1z', 'M13 2h2v2h-2zM3 4h2v2h-2z', ''],
    ['M12 -4h4v3h-4zM6 0h10v1h-10zM3 1h14v1h-14zM2 2h15v1h-15zM2 3h11v1h-11zM15 3h2v2h-2zM1 4h12v1h-12zM1 5h2v2h-2zM5 5h13v2h-13zM1 7h18v3h-18zM1 10h3v4h-3zM5 10h15v2h-15zM5 12h1v2h-1zM8 12h2v1h-2zM14 12h2v1h-2zM18 12h2v1h-2zM7 13h3v1h-3zM14 13h3v1h-3zM18 13h3v1h-3zM1 14h2v1h-2zM7 14h2v2h-2zM15 14h2v2h-2zM19 14h2v2h-2zM3 15h2v1h-2z', 'M12 -1h4v1h-4zM4 10h1v4h-1zM3 14h2v1h-2z', 'M13 3h2v2h-2zM3 5h2v2h-2z', ''],
    ['M12 -4h4v3h-4zM6 0h10v1h-10zM3 1h14v1h-14zM2 2h15v1h-15zM2 3h11v1h-11zM15 3h2v2h-2zM1 4h12v1h-12zM1 5h2v2h-2zM5 5h13v2h-13zM1 7h18v3h-18zM1 10h19v1h-19zM1 11h3v3h-3zM5 11h15v1h-15zM5 12h1v2h-1zM8 12h2v1h-2zM14 12h2v1h-2zM18 12h2v1h-2zM7 13h3v1h-3zM14 13h3v1h-3zM18 13h3v1h-3zM1 14h2v1h-2zM7 14h2v2h-2zM15 14h2v2h-2zM19 14h2v2h-2zM3 15h2v1h-2z', 'M12 -1h4v1h-4zM4 11h1v3h-1zM3 14h2v1h-2z', 'M13 3h2v2h-2zM3 5h2v2h-2z', ''],
    ['M1 0h12v1h-12zM1 1h20v1h-20zM1 2h6v2h-6zM9 2h12v1h-12zM9 3h8v1h-8zM19 3h2v2h-2zM4 4h13v1h-13zM4 5h17v1h-17zM4 6h18v1h-18zM4 7h20v3h-20zM4 10h16v2h-16zM21 10h3v1h-3zM4 12h2v1h-2zM8 12h2v1h-2zM14 12h2v1h-2zM18 12h2v1h-2zM3 13h3v1h-3zM7 13h3v1h-3zM14 13h3v1h-3zM18 13h3v1h-3zM3 14h2v2h-2zM7 14h2v2h-2zM15 14h2v2h-2zM19 14h2v2h-2z', '', 'M7 2h2v2h-2zM17 3h2v2h-2z', ''],
    ['M7 -4h4v3h-4zM7 0h11v1h-11zM7 1h15v1h-15zM7 2h2v2h-2zM11 2h11v1h-11zM11 3h12v1h-12zM7 4h12v1h-12zM21 4h2v2h-2zM6 5h13v1h-13zM6 6h17v1h-17zM5 7h18v3h-18zM4 10h15v2h-15zM20 10h4v2h-4zM4 12h2v1h-2zM8 12h2v1h-2zM14 12h2v1h-2zM18 12h2v2h-2zM21 12h3v2h-3zM3 13h3v1h-3zM7 13h3v1h-3zM14 13h3v1h-3zM3 14h2v2h-2zM7 14h2v2h-2zM15 14h2v2h-2zM19 14h2v2h-2z', 'M7 -1h4v1h-4zM19 10h1v2h-1z', 'M9 2h2v2h-2zM19 4h2v2h-2z', ''],
    ['M8 -4h4v3h-4zM8 0h10v1h-10zM7 1h14v1h-14zM7 2h15v1h-15zM7 3h2v2h-2zM11 3h11v1h-11zM11 4h12v1h-12zM6 5h13v2h-13zM21 5h2v2h-2zM5 7h18v3h-18zM4 10h19v1h-19zM4 11h15v1h-15zM20 11h3v3h-3zM4 12h2v1h-2zM8 12h2v1h-2zM14 12h2v1h-2zM18 12h1v2h-1zM3 13h3v1h-3zM7 13h3v1h-3zM14 13h3v1h-3zM3 14h2v2h-2zM7 14h2v2h-2zM15 14h2v2h-2zM21 14h2v1h-2zM19 15h2v1h-2z', 'M8 -1h4v1h-4zM19 11h1v3h-1zM19 14h2v1h-2z', 'M9 3h2v2h-2zM19 5h2v2h-2z', ''],
    ['M11 -1h9v1h-9zM4 0h16v1h-16zM4 1h12v1h-12zM18 1h2v2h-2zM4 2h2v2h-2zM8 2h8v1h-8zM8 3h16v1h-16zM0 4h24v3h-24zM0 7h20v1h-20zM4 8h16v3h-16zM4 11h7v1h-7zM14 11h2v1h-2zM18 11h3v2h-3zM4 12h2v1h-2zM8 12h2v1h-2zM14 12h3v1h-3zM3 13h3v1h-3zM7 13h3v1h-3zM15 13h2v1h-2zM19 13h2v1h-2zM3 14h2v2h-2zM7 14h2v2h-2z', '', 'M16 1h2v2h-2zM6 2h2v2h-2z', ''],
    ['M4 -1h8v1h-8zM4 0h16v1h-16zM4 1h2v2h-2zM8 1h12v1h-12zM8 2h8v1h-8zM18 2h2v2h-2zM0 3h16v1h-16zM0 4h24v3h-24zM4 7h20v1h-20zM4 8h16v3h-16zM4 11h2v1h-2zM8 11h2v1h-2zM12 11h8v1h-8zM3 12h3v1h-3zM7 12h3v1h-3zM14 12h2v4h-2zM18 12h2v4h-2zM3 13h2v1h-2zM7 13h2v1h-2z', '', 'M6 1h2v2h-2zM16 2h2v2h-2z', ''],
  ].map(Object.freeze));
  const GREET = Object.freeze([[0, 4], [1, 1], [2, 1], [1, 1], [2, 2], [3, 1], [4, 2], [5, 1], [6, 1], [7, 1], [8, 1], [9, 1], [10, 1], [11, 1], [12, 1], [10, 1], [11, 1], [12, 1], [10, 1], [11, 1], [12, 1], [10, 1], [11, 1], [12, 1], [10, 1], [11, 1], [12, 1], [10, 1], [13, 1], [14, 1], [15, 1], [16, 1], [17, 2], [18, 1], [19, 1], [0, 2]]);
  const SLEEP = Object.freeze([[0, 4], [20, 2], [21, 2], [22, 2], [23, 5], [24, 5], [25, 1], [26, 4], [27, 2], [23, 3], [24, 5], [25, 3], [26, 2], [27, 4], [23, 1], [24, 5], [25, 5]]);
  const WAKE = Object.freeze([[0, 1], [28, 2], [29, 2], [30, 3], [29, 2], [31, 3], [29, 2], [32, 2], [0, 2], [33, 2], [34, 2], [35, 3], [34, 2], [35, 3], [34, 2], [33, 2], [0, 2], [36, 1], [37, 2], [38, 2], [37, 2], [39, 2], [37, 2], [36, 2], [0, 2], [40, 1], [41, 2], [42, 2], [41, 2], [42, 2], [41, 2], [43, 1], [44, 1], [0, 7]]);
  /* GREET, SLEEP and WAKE are its moves: each step is a frame and the number of twelfths of a second it stays. The
     figure greets GREET_AFTER ms after it appears and whenever it is clicked. With the page focused and nothing pressed
     for SLEEP_AFTER ms it lies down and sleeps, repeating the steps from SLEEP_LOOP on; SLEEP_FOR ms later it holds the
     last one. A key or a press wakes it (WAKE). While the page is not focused it does not fall asleep, and a sleep
     under way stops where it is. */
  const SLEEP_LOOP = 4;
  const GREET_AFTER = 1600;
  const SLEEP_AFTER = 60000;
  const SLEEP_FOR = 120000;
  const TICK = 1000 / 12;

  /* Plays the box figure's moves on `svg` (its four paths) in page `doc`. o.timers: { set, clear } in place of the
     window's timers (the tests'). Gives back { end, now } (now: the move playing and its step). */
  function player(svg, doc, o = {}) {
    const win = doc.defaultView;
    const set = (o.timers && o.timers.set) || ((fn, ms) => win.setTimeout(fn, ms));
    const clear = (o.timers && o.timers.clear) || ((t) => win.clearTimeout(t));
    const paths = [...svg.querySelectorAll('path')];
    const focused = () => typeof doc.hasFocus !== 'function' || doc.hasFocus();
    let seq = null, at = 0, held = false, step = 0, idle = 0;
    const draw = () => {
      clear(step);
      const [frame, ticks] = (seq && seq[at]) || [0, 0];
      paths.forEach((p, i) => p.setAttribute('d', BOX_FRAMES[frame][i]));
      if (seq) step = set(next, ticks * TICK);
    };
    const play = (s) => { seq = s || null; at = 0; held = false; draw(); };
    function next() {
      at++;
      if (at < seq.length) draw();
      else if (seq !== SLEEP) play(null);
      else if (held) at--;
      else { at = SLEEP_LOOP; draw(); }
    }
    const arm = () => {
      clear(idle);
      if (!focused()) return;
      idle = seq === SLEEP ? set(() => { held = true; }, SLEEP_FOR) : set(() => { if (focused()) { play(SLEEP); arm(); } }, SLEEP_AFTER);
    };
    const press = () => { if (seq === SLEEP) play(WAKE); arm(); };
    const focus = () => {
      const f = focused();
      if (seq === WAKE && !f) play(null);
      else if (seq === SLEEP) { clear(step); if (f && !held) draw(); }
      arm();
    };
    const greet = set(() => play(GREET), GREET_AFTER);
    const click = () => { if (seq !== WAKE) { clear(greet); play(GREET); } };
    const keep = (e) => e.preventDefault();
    win.addEventListener('pointerdown', press, true);
    win.addEventListener('keydown', press, true);
    win.addEventListener('focus', focus);
    win.addEventListener('blur', focus);
    svg.addEventListener('mousedown', keep);
    svg.addEventListener('click', click);
    draw();
    arm();
    return {
      now: () => ({ seq: seq === GREET ? 'greet' : seq === SLEEP ? 'sleep' : seq === WAKE ? 'wake' : '', at, held }),
      end() {
        win.removeEventListener('pointerdown', press, true);
        win.removeEventListener('keydown', press, true);
        win.removeEventListener('focus', focus);
        win.removeEventListener('blur', focus);
        svg.removeEventListener('mousedown', keep);
        svg.removeEventListener('click', click);
        clear(greet);
        clear(idle);
        play(null);
        clear(step);
      },
    };
  }
  /* The box figure's element and its svg for page `doc`, drawn in its standing frame. */
  function makeBox(doc) {
    const el = doc.createElement('div');
    el.className = 'cc-perch-box';
    el.setAttribute('aria-hidden', 'true');
    el.dataset.perch = '';
    const svg = doc.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 16');
    svg.setAttribute('shape-rendering', 'crispEdges');
    BOX_FRAMES[0].forEach((d, i) => {
      const p = doc.createElementNS(SVG, 'path');
      p.setAttribute('d', d);
      const cls = ['', 'cc-perch-shade', 'cc-perch-eyes', 'cc-perch-things'][i];
      if (cls) p.setAttribute('class', cls);
      svg.append(p);
    });
    el.append(svg);
    return { el, svg };
  }
  /* Each message box's figure, keyed by its box, with the options it was last painted with. */
  const boxes = new Map();
  /* Whether motion is reduced on page `doc`: VS Code's setting (the body's vscode-reduce-motion) or the system's. */
  function stillOn(doc) {
    const win = doc.defaultView;
    if (doc.body && doc.body.classList.contains('vscode-reduce-motion')) return true;
    try { return !!(win && typeof win.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (_) { return false; }
  }
  /* Whether a request card on page `doc` has its figure: the box's figure gives way to it, as the panel's does to an
     open request. */
  const cardsOn = (doc) => [...perches.values()].some((s) => s.doc === doc);
  /* Lays the box figure out: its cell size; the message box's top and right edges, measured inside the edges of the
     figure's offset parent (which need not be the message box); and data-off while the log has less room over the box
     than the figure's height or something stands over the box. */
  function measureBox(box, s) {
    const win = s.doc.defaultView;
    const cell = cellOf(win && win.devicePixelRatio);
    const set = (k, v) => { if (s.el.style.getPropertyValue(k) !== v) s.el.style.setProperty(k, v); };
    set('--cc-cell', `${cell}px`);
    const cb = s.el.offsetParent;
    if (cb) {
      const c = cb.getBoundingClientRect(), b = box.getBoundingClientRect();
      set('--cc-perch-top', `${b.top - c.top - (cb.clientTop || 0)}px`);
      set('--cc-perch-right', `${c.left + (cb.clientLeft || 0) + cb.clientWidth - b.right}px`);
    }
    const log = s.doc.getElementById('log');
    const room = log ? box.getBoundingClientRect().top - log.getBoundingClientRect().top : Infinity;
    s.el.toggleAttribute('data-off', room < 8 * cell || overBox(box));
  }
  /* Whether something is shown over message box `box` in the bar it stands in (a line, a bar or a card before it): the
     figure would stand on it, where the panel hides its figure under its notices. */
  function overBox(box) {
    for (let e = box.previousElementSibling; e; e = e.previousElementSibling) {
      if (!e.hidden && !e.classList.contains('cc-perch') && e.getClientRects().length) return true;
    }
    return false;
  }
  /* Draws or takes away the figure on message box `box`. o: { on (the conversation has nothing in it yet), still
     (motion reduced), doc, timers (as player's) }. Not drawn while a request card has its figure. */
  function paintBox(box, o = {}) {
    if (!box) return null;
    const doc = o.doc || box.ownerDocument;
    let s = boxes.get(box);
    if (!o.on) { if (s) { hideBox(s); if (s.over) s.over.disconnect(); boxes.delete(box); } return null; }
    if (!s) {
      s = { ...makeBox(doc), doc, play: null };
      boxes.set(box, s);
      /* Watches the message box, which grows and moves with its line, attachments and text, and the figure's offset
         parent, which moves with what is over the box. */
      const R = doc.defaultView && doc.defaultView.ResizeObserver;
      if (typeof R === 'function') s.sizes = new R(() => { if (s.el.isConnected) measureBox(box, s); });
      /* Elements added to, removed from, shown or hidden in the box's parent, which may come to stand over the box. */
      const M = doc.defaultView && doc.defaultView.MutationObserver;
      if (typeof M === 'function' && box.parentNode) {
        s.over = new M(() => { if (s.el.isConnected) measureBox(box, s); });
        s.over.observe(box.parentNode, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
      }
    }
    s.o = o;
    watch(doc);
    /* While a request card shows its figure, the box figure is taken off but kept, so it comes back when the card
       goes. */
    if (cardsOn(doc)) { hideBox(s); return null; }
    if (s.el.parentNode !== box) {
      box.prepend(s.el);
      if (s.sizes) { s.sizes.disconnect(); s.sizes.observe(box); if (s.el.offsetParent) s.sizes.observe(s.el.offsetParent); }
    }
    const still = !!o.still || stillOn(doc);
    if (still && s.play) { s.play.end(); s.play = null; }
    if (!still && !s.play) s.play = player(s.svg, doc, o);
    measureBox(box, s);
    return s.el;
  }
  /* Removes box figure `s` from its box and stops its animation. */
  function hideBox(s) {
    if (s.play) s.play.end();
    s.play = null;
    if (s.sizes) s.sizes.disconnect();
    s.el.remove();
  }
  /* Repaints the box figures of page `doc` with their last options, after a request card's figure came or went or the
     page changed size. */
  function boxesAgain(doc) {
    for (const [box, s] of [...boxes]) if (s.doc === doc) paintBox(box, s.o);
  }
  /* The figure element of message box `box` and its player, or null. */
  const boxPerchOf = (box) => { const s = boxes.get(box); return s && s.el.isConnected ? { el: s.el, play: s.play } : null; };
  /* The figure of card `card`, or null. */
  const perchOf = (card) => (perches.has(card) ? perches.get(card).el : null);

  return { FIGURE, COLS, ROWS, CELL, LEAST_VIEW, IN_SIGHT, cellOf, pathOf, lateFor, offOf, make, paint, perchOf,
    BOX_FRAMES, GREET, SLEEP, WAKE, SLEEP_LOOP, GREET_AFTER, SLEEP_AFTER, SLEEP_FOR, player, makeBox, paintBox, boxPerchOf };
}));
