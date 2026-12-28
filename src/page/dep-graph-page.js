// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The dependency graph tab's page (src/dep-graph-view.js). The model is src/dep-graph.js viewOf. It is laid out in
 * columns, as the agent map view lays out its picture: the conversations this window shows in the middle; those
 * directly connected to them beside it, their supervisors and those that wait on them in the column on the left, those
 * they manage and those they wait on in the column on the right, a side with many cards in two columns half a row
 * apart. The rest are one box, "N more", under the right column, which shows them in a grid beyond it when clicked.
 *
 * Each conversation is a compact card (media/graph-cards.js): its agent's mark, its title, where it is, its status dot,
 * and small badges, "waits on you n" and "?: n" for rows waiting on a conversation they do not name, and at its bottom
 * right two sheets of paper and the number of conversations whose changes overlap its own, whose hover names them, where
 * each is and the files (GraphCards.overlapLines, the words the Supervisor panel's). The card's border
 * is the accent for this window, plain for another window, dashed for Agent Tower's background process and dotted for
 * a conversation nothing has open. A line is a wait, with the number of rows on it; red when two conversations wait on
 * each other; dashed and quiet from a supervisor to what it manages, dotted to what it only observes.
 *
 * A click on a box shows a card beside it: the latest line of its reply, what it waits on and how many sub-agents run in
 * it, with Open conversation and Show agent map; a double click opens it. The wheel zooms, a drag moves the picture.
 * Nothing is drawn while the tab is hidden; the model that came meanwhile is drawn when it shows again.
 *
 * A model that names a conversation in `focus` (a chat page's agent map view asked for it, src/dep-graph-view.js
 * show) has its card selected, as a click selects it, and moved to the middle of the view: at the zoom Fit gives a tab
 * drawn for the first time, at the zoom the view has in a tab already open. It stays in the middle as a new size of the
 * view fits the graph again, until the user moves the view, zooms, picks a card, presses Fit or changes what is shown.
 *
 * Every hover is the page's own tip (chat/media/claude-page-tip.js, which src/dep-graph-view.js loads): a card's says
 * all the model has of it (cardTip), the "N more" box's the titles folded into it (othersTip), a line's who waits on or
 * leads whom and the rows it stands for (edgeTips), and the bar's what each control does.
 *
 * layout(), centred() and the hovers' words are plain functions and are exported for the tests.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DepGraphPage = api;
}(typeof self !== 'undefined' ? self : this, (root) => {
  /* The cards' size, media/graph-cards.js CARD_W and CARD_H. */
  const W = 216;
  const H = 44;
  const GAP = 22;
  /* Between the window's own conversations, stacked in the middle: room for a line, its count and its arrow. */
  const CENTER_GAP = 44;
  const OTHERS = 'others';

  /* Which side of the centre a ring node goes on: 0 its supervisors and 3 those waiting on it, in the column on its
     left; 1 what it waits on and 2 what it manages and the rest, in the column on its right. */
  function sideOf(key, center, edges) {
    let side = 2, weight = -1;
    for (const e of edges) {
      const fromC = center.has(e.from), toC = center.has(e.to);
      if (e.from === key && toC) { const s = e.kind === 'wait' ? 3 : 0; const w = e.kind === 'wait' ? 10 + e.count : 1; if (w > weight) { side = s; weight = w; } }
      if (e.to === key && fromC) { const s = e.kind === 'wait' ? 1 : 2; const w = e.kind === 'wait' ? 10 + e.count : 1; if (w > weight) { side = s; weight = w; } }
    }
    return side;
  }

  /* Whether the straight line from `a` to `b` passes within `pad` of the box centred at `p`. */
  function crossesBox(a, b, p, pad) {
    const hx = W / 2 + pad, hy = H / 2 + pad;
    let t0 = 0, t1 = 1;
    const dx = b.x - a.x, dy = b.y - a.y;
    for (const [q, r] of [[-dx, a.x - (p.x - hx)], [dx, p.x + hx - a.x], [-dy, a.y - (p.y - hy)], [dy, p.y + hy - a.y]]) {
      if (q === 0) { if (r < 0) return false; continue; }
      const t = r / q;
      if (q < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
      if (t0 > t1) return false;
    }
    return true;
  }

  /* `list` (sorted by title) with the ones joined by a line among them one after another, each group where its first
     one comes, so that cards next to each other in a column are the ones whose lines are short. */
  function grouped(list, edges) {
    const keys = new Set(list.map((n) => n.key));
    const near = new Map(list.map((n) => [n.key, []]));
    for (const e of edges) if (keys.has(e.from) && keys.has(e.to) && e.from !== e.to) { near.get(e.from).push(e.to); near.get(e.to).push(e.from); }
    const byKey = new Map(list.map((n) => [n.key, n]));
    const out = [], seen = new Set();
    for (const n of list) {
      if (seen.has(n.key)) continue;
      const group = [], queue = [n.key];
      seen.add(n.key);
      while (queue.length) {
        const k = queue.shift();
        group.push(byKey.get(k));
        for (const j of near.get(k)) if (!seen.has(j)) { seen.add(j); queue.push(j); }
      }
      out.push(...group.sort((a, b) => a.title.localeCompare(b.title)));
    }
    return out;
  }

  /* The room between the middle column and a column beside it, where the lines between them turn: LANE_MIN, and
     LANE_STEP more for each line between them, up to LANE_MAX. */
  const LANE_MIN = 70;
  const LANE_STEP = 4;
  const LANE_MAX = 150;
  /* A side with many cards goes in two columns, the outer one PAIR_GAP beyond the inner one and half a row lower, a
     row PAIR_ROW high: a line into a card of the outer one runs level between two cards of the inner one, clear of
     each by PAIR_ROW / 2 - H / 2. */
  const PAIR_GAP = 28;
  const PAIR_ROW = 60;
  /* Between the two groups of one side: supervisors and those waiting on the middle; what it manages and what it
     waits on. */
  const SECTION_GAP = 26;
  /* Before the grid of the conversations Show all draws, beyond the right column, and between its columns. */
  const OUTER_LANE = 90;
  const OUTER_GAP = 40;
  /* Fit stops at this zoom (fit() below). */
  const MAX_ZOOM = 1.6;

  /*
   * One side's cards: its `groups` (lists of keys) one after another from the top, centred on y 0, in one column at x
   * `x0`, or with `pair` in two, the outer one `dir` of it (1 to the right, -1 to the left). Returns { at: Map key ->
   * { x, y }, bottom, edge }: the bottom of its last card and the x of its outermost cards' outer side.
   */
  function column(groups, x0, dir, pair) {
    const at = new Map();
    let y = 0, bottom = 0, outer = false;
    for (const keys of groups) {
      if (!keys.length) continue;
      if (at.size) y = bottom + SECTION_GAP;
      keys.forEach((k, i) => {
        const out = pair && i % 2 === 1;
        const cy = pair ? y + H / 2 + Math.floor(i / 2) * PAIR_ROW + (out ? PAIR_ROW / 2 : 0) : y + H / 2 + i * (H + GAP);
        at.set(k, { x: x0 + (out ? dir * (W + PAIR_GAP) : 0), y: cy });
        bottom = Math.max(bottom, cy + H / 2);
        outer = outer || out;
      });
    }
    const mid = bottom / 2;
    for (const p of at.values()) p.y -= mid;
    return { at, bottom: bottom - mid, edge: x0 + dir * ((outer ? W + PAIR_GAP : 0) + W / 2) };
  }

  /* The box around the cards at `at`, with a margin. */
  function boxAround(at) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [k, p] of at) { const h = k === OTHERS ? 22 : H; x0 = Math.min(x0, p.x - W / 2); y0 = Math.min(y0, p.y - h / 2); x1 = Math.max(x1, p.x + W / 2); y1 = Math.max(y1, p.y + h / 2); }
    if (!at.size) { x0 = -W; y0 = -H; x1 = W; y1 = H; }
    return { x: x0 - 24, y: y0 - 24, w: x1 - x0 + 48, h: y1 - y0 + 48 };
  }

  /*
   * Box centres for model `m`, in columns as the agent map view lays its picture out: { at: Map key -> { x, y },
   * bounds: { x, y, w, h } }. In the middle, the conversations the window shows; on the left their supervisors, then
   * the conversations waiting on them; on the right what they manage, then what they wait on; the `N more` box (key
   * 'others') under the right column; and the conversations Show all draws in a grid beyond it. A side with many cards
   * goes in two columns half a row apart, and the grid takes as many columns as make the drawing largest in a view
   * `width` wide and `aspect` times as high when it is fitted (up to MAX_ZOOM); of two choices as large, the one with
   * fewer columns.
   */
  function layout(m, { aspect = 0.6, width = 1200 } = {}) {
    const center = m.center || [];
    const edges = m.edges || [];
    const mid = new Map();
    /* The middle is a column, so that the lines to the sides reach each card without crossing another. */
    const cols = Math.max(1, Math.ceil(center.length / 4));
    const rows = Math.max(1, Math.ceil(center.length / cols));
    center.forEach((n, i) => {
      const c = i % cols, r = Math.floor(i / cols);
      mid.set(n.key, { x: (c - (cols - 1) / 2) * (W + GAP), y: (r - (rows - 1) / 2) * (H + CENTER_GAP) });
    });
    const centerKeys = new Set(center.map((n) => n.key));
    const halfW = ((cols - 1) * (W + GAP)) / 2 + W / 2;
    const sides = [[], [], [], []];
    for (const n of m.ring || []) sides[sideOf(n.key, centerKeys, edges)].push({ key: n.key, title: n.title || '' });
    const byTitle = (list) => list.slice().sort((a, b) => a.title.localeCompare(b.title)).map((x) => x.key);
    const leftGroups = [byTitle(sides[0]), byTitle(sides[3])], rightGroups = [byTitle(sides[2]), byTitle(sides[1])];
    const count = (groups) => groups.reduce((n, g) => n + g.length, 0);
    const outer = grouped((m.outer || []).map((n) => ({ key: n.key, title: n.title || '' })).sort((a, b) => a.title.localeCompare(b.title)), edges).map((n) => n.key);
    const others = !!(m.others && m.others.count > 0);
    const lines = (keys) => { const set = new Set(keys); return edges.filter((e) => (centerKeys.has(e.from) && set.has(e.to)) || (set.has(e.from) && centerKeys.has(e.to))).length; };
    const lane = (groups) => Math.min(LANE_MAX, LANE_MIN + LANE_STEP * lines(groups.flat()));
    const xl = -(halfW + lane(leftGroups) + W / 2), xr = halfW + lane(rightGroups) + W / 2;
    const scaleOf = (b) => Math.min(MAX_ZOOM, width / b.w, (width * aspect) / b.h);
    let best = null;
    for (const lp of count(leftGroups) > 3 ? [false, true] : [false]) {
      for (const rp of count(rightGroups) > 3 ? [false, true] : [false]) {
        const L = column(leftGroups, xl, -1, lp), R = column(rightGroups, xr, 1, rp);
        const base = new Map([...mid, ...L.at, ...R.at]);
        let right = R.at.size ? R.edge : halfW;
        if (others) {
          base.set(OTHERS, { x: xr, y: R.at.size ? R.bottom + GAP + 11 : 0 });
          right = Math.max(right, xr + W / 2);
        }
        const x0 = right + OUTER_LANE + W / 2;
        const choices = outer.length ? Array.from({ length: Math.min(outer.length, 3 * Math.ceil(Math.sqrt(outer.length))) }, (_, i) => i + 1) : [0];
        for (const oc of choices) {
          const at = new Map(base);
          if (oc) {
            const per = Math.ceil(outer.length / oc);
            outer.forEach((k, i) => {
              const c = Math.floor(i / per), r = i % per;
              at.set(k, { x: x0 + c * (W + OUTER_GAP), y: (r - (per - 1) / 2) * (H + GAP) });
            });
          }
          const bounds = boxAround(at), scale = scaleOf(bounds), cost = (lp ? 1 : 0) + (rp ? 1 : 0) + oc;
          if (!best || scale > best.scale * 1.001 || (scale >= best.scale * 0.999 && cost < best.cost)) best = { at, bounds, scale, cost };
        }
      }
    }
    return { at: best.at, bounds: best.bounds };
  }

  /* ---------- where each card stays ---------- */
  /* Cards moved by hand snap to this grid. */
  const GRID = 8;
  /* A press that moves less than this, in screen pixels, is a click, not a drag. */
  const DRAG_PX = 4;
  /* How near, in screen pixels, an edge or centre line must come to another card's to line up with it. */
  const ALIGN_PX = 6;
  /* The room kept between two cards, in the graph's own pixels. */
  const ROOM = 24;
  const snap = (v) => Math.round(v / GRID) * GRID;
  const sizeOf = (key) => ({ w: W, h: key === OTHERS ? 22 : H });
  /* Whether a card of `key` at `p` comes within `room` (ROOM unless given) of a card in `placed` (Map key -> { x, y })
     other than itself. */
  function clashes(key, p, placed, room = ROOM) {
    const a = sizeOf(key);
    for (const [k, q] of placed) {
      if (k === key) continue;
      const b = sizeOf(k);
      if (Math.abs(p.x - q.x) < (a.w + b.w) / 2 + room && Math.abs(p.y - q.y) < (a.h + b.h) / 2 + room) return true;
    }
    return false;
  }
  /* The room a new card needs at its place in the automatic layout, which keeps its columns' cards closer than ROOM. */
  const AUTO_ROOM = 8;
  /* The nearest spot to `p` on the grid where a card of `key` clashes with none of `placed`: rings of grid steps
     around it, the nearest first. */
  function freeSpot(key, p, placed) {
    const start = { x: snap(p.x), y: snap(p.y) };
    if (!clashes(key, start, placed)) return start;
    for (let r = 1; r < 400; r++) {
      let best = null, bestD = Infinity;
      for (let i = -r; i <= r; i++) {
        for (const [dx, dy] of [[i, -r], [i, r], [-r, i], [r, i]]) {
          const q = { x: start.x + dx * GRID, y: start.y + dy * GRID };
          const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
          if (d < bestD && !clashes(key, q, placed)) { best = q; bestD = d; }
        }
      }
      if (best) return best;
    }
    return start;
  }
  /*
   * The positions to draw `keys` at: a card moved by hand where it was put (`pinned`), a card already on the page
   * where it is (`kept`), and a new one at the automatic layout's place for it (`auto`) when that keeps AUTO_ROOM from
   * every card placed so far, else at the free spot nearest it, so that a refresh moves nothing that is already there.
   * Returns a new Map.
   */
  function settle(keys, auto, kept, pinned) {
    const out = new Map();
    for (const k of keys) if (pinned.has(k)) out.set(k, { x: pinned.get(k).x, y: pinned.get(k).y });
    for (const k of keys) if (!out.has(k) && kept.has(k)) out.set(k, { x: kept.get(k).x, y: kept.get(k).y });
    for (const k of keys) {
      if (out.has(k)) continue;
      const p = auto.get(k) || { x: 0, y: 0 };
      out.set(k, clashes(k, p, out, AUTO_ROOM) ? freeSpot(k, p, out) : { x: p.x, y: p.y });
    }
    return out;
  }
  /*
   * Where a card of `key` dragged to `p` lines up with the others in `placed`, as a drawing editor shows it: its
   * left edge, centre or right edge with another card's left edge, centre or right edge, and its top, middle or bottom
   * with another's top, middle or bottom, within `near` pixels. Returns { x, y, guides }: the position moved onto the
   * nearest such line in each direction, and the lines to draw, { x1, y1, x2, y2 }, each from the dragged card to the
   * card it lines up with.
   */
  function align(key, p, placed, near) {
    const a = sizeOf(key);
    let bx = null, by = null;
    for (const [k, q] of placed) {
      if (k === key) continue;
      const b = sizeOf(k);
      for (const [ma, mb] of [[-a.w / 2, -b.w / 2], [0, 0], [a.w / 2, b.w / 2], [-a.w / 2, b.w / 2], [a.w / 2, -b.w / 2]]) {
        const d = q.x + mb - (p.x + ma);
        if (Math.abs(d) <= near && (!bx || Math.abs(d) < Math.abs(bx.d))) bx = { d, line: q.x + mb, k };
      }
      for (const [ma, mb] of [[-a.h / 2, -b.h / 2], [0, 0], [a.h / 2, b.h / 2], [-a.h / 2, b.h / 2], [a.h / 2, -b.h / 2]]) {
        const d = q.y + mb - (p.y + ma);
        if (Math.abs(d) <= near && (!by || Math.abs(d) < Math.abs(by.d))) by = { d, line: q.y + mb, k };
      }
    }
    const x = bx ? p.x + bx.d : snap(p.x), y = by ? p.y + by.d : snap(p.y);
    const guides = [];
    if (bx) { const q = placed.get(bx.k), b = sizeOf(bx.k); guides.push({ x1: bx.line, y1: Math.min(y - a.h / 2, q.y - b.h / 2) - 10, x2: bx.line, y2: Math.max(y + a.h / 2, q.y + b.h / 2) + 10 }); }
    if (by) { const q = placed.get(by.k), b = sizeOf(by.k); guides.push({ x1: Math.min(x - a.w / 2, q.x - b.w / 2) - 10, y1: by.line, x2: Math.max(x + a.w / 2, q.x + b.w / 2) + 10, y2: by.line }); }
    return { x, y, guides };
  }
  /* The box around every card at `positions`, with a margin, for Fit. */
  function boundsOf(positions) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [k, p] of positions) { const s = sizeOf(k); x0 = Math.min(x0, p.x - s.w / 2); y0 = Math.min(y0, p.y - s.h / 2); x1 = Math.max(x1, p.x + s.w / 2); y1 = Math.max(y1, p.y + s.h / 2); }
    if (!positions.size) { x0 = -W; y0 = -H; x1 = W; y1 = H; }
    return { x: x0 - 24, y: y0 - 24, w: x1 - x0 + 48, h: y1 - y0 + 48 };
  }

  /* Cubic `c` as GraphCards.path gives a line: { d, mid, c }, `mid` the point `labelAt` along it. */
  const pointOf = (c, t) => { const u = 1 - t; return { x: u * u * u * c.p0.x + 3 * u * u * t * c.c1.x + 3 * u * t * t * c.c2.x + t * t * t * c.p3.x,
    y: u * u * u * c.p0.y + 3 * u * u * t * c.c1.y + 3 * u * t * t * c.c2.y + t * t * t * c.p3.y }; };
  const f1 = (v) => v.toFixed(1);
  const curveD = (c) => `M${f1(c.p0.x)},${f1(c.p0.y)} C${f1(c.c1.x)},${f1(c.c1.y)} ${f1(c.c2.x)},${f1(c.c2.y)} ${f1(c.p3.x)},${f1(c.p3.y)}`;
  const lineOf = (c, labelAt = 0.5) => ({ d: curveD(c), mid: pointOf(c, labelAt), c });

  /* A cubic from `p0` to `p3` that leaves and arrives level, its handles half the way across: the lines of a fan that
     span the same width bend in step and never cross. */
  const flat = (p0, p3) => { const h = (p3.x - p0.x) / 2; return { p0, c1: { x: p0.x + h, y: p0.y }, c2: { x: p3.x - h, y: p3.y }, p3 }; };
  const sameBox = (r, x) => Math.abs(r.x - x.x) < 0.5 && Math.abs(r.y - x.y) < 0.5;

  /*
   * A line from box `a` to box `b` (each { x, y, w, h }) when one end lies beyond a column of cards from the other, as a
   * card of the outer of a side's two columns does: level from the other end's side across the lane to that column's
   * near edge (flat), then straight between two of its cards into the end. `offset` { from, to } moves each end along
   * its side, as for any line. Returns { d, mid, c } as GraphCards.path does, `c` the cubic part, or null when there is
   * no such column or the way passes a box of `avoid`. `GC` is media/graph-cards.js.
   */
  function levelRoute(GC, a, b, offset = { from: 0, to: 0 }, avoid = [], labelAt = 0.5) {
    const others = (avoid || []).filter((r) => r && !sameBox(r, a) && !sameBox(r, b));
    for (const farIsTo of [true, false]) {
      const far = farIsTo ? b : a, near = farIsTo ? a : b;
      const dir = Math.sign(near.x - far.x);
      if (!dir) continue;
      const y = far.y + ((farIsTo ? offset.to : offset.from) || 0);
      const edge = far.x + dir * (far.w / 2 + 1);
      const nearSide = near.x - dir * (near.w / 2);
      const between = others.filter((r) => (dir > 0 ? r.x - r.w / 2 > edge && r.x + r.w / 2 < nearSide : r.x + r.w / 2 < edge && r.x - r.w / 2 > nearSide));
      if (!between.length) continue;
      const lane = dir > 0 ? Math.max(...between.map((r) => r.x + r.w / 2)) + 1 : Math.min(...between.map((r) => r.x - r.w / 2)) - 1;
      if ((nearSide - lane) * dir < 24) continue;
      const level = { p0: { x: edge, y }, c1: { x: edge, y }, c2: { x: lane, y }, p3: { x: lane, y } };
      if (GC.hits(level, others)) continue;
      const start = { x: near.x - dir * (near.w / 2 + 1), y: near.y + ((farIsTo ? offset.from : offset.to) || 0) };
      const turn = { x: lane, y };
      const c = farIsTo ? flat(start, turn) : flat(turn, start);
      if (GC.hits(c, others)) continue;
      const d = farIsTo ? `${curveD(c)} L${f1(edge)},${f1(y)}` : `M${f1(edge)},${f1(y)} L${curveD(c).slice(1)}`;
      return { d, mid: pointOf(c, labelAt), c };
    }
    return null;
  }

  /*
   * The line between two cards side by side, as a card of the middle column and one of a column beside it are: out of
   * the side of one facing the other, level across the lane (flat) and into the other's, as the agent map view's lines
   * go, when that keeps off every box of `avoid` and crosses none of `lines` (cubics); else a levelRoute. Null for two
   * cards not side by side, or when neither keeps off every box, for the cubic router to take.
   */
  function sideBySide(GC, a, b, offset = { from: 0, to: 0 }, avoid = [], labelAt = 0.5, lines = null) {
    if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 24) return null;
    const others = (avoid || []).filter((r) => r && !sameBox(r, a) && !sameBox(r, b));
    const dir = Math.sign(b.x - a.x);
    const c = flat({ x: a.x + dir * (a.w / 2 + 1), y: a.y + ((offset && offset.from) || 0) }, { x: b.x - dir * (b.w / 2 + 1), y: b.y + ((offset && offset.to) || 0) });
    if (!GC.hits(c, others) && !(lines && lines.length && GC.crossings(c, lines))) return lineOf(c, labelAt);
    return levelRoute(GC, a, b, offset, avoid, labelAt) || levelRoute(GC, a, b, { from: 0, to: 0 }, avoid, labelAt);
  }

  /* How long cubic `c` is, along sixteen chords. */
  function lengthOf(c) {
    let n = 0, at = c.p0;
    for (let i = 1; i <= 16; i++) { const q = pointOf(c, i / 16); n += Math.hypot(q.x - at.x, q.y - at.y); at = q; }
    return n;
  }
  /* A supervisor's line routed round a wait it would cross takes the way round only while that is at most DETOUR
     times as long as the line straight across the lane: a long way round reads worse than one crossing. */
  const DETOUR = 1.6;

  /* The view `view` ({ x, y, k }) moved so that the graph's point `p` is at the middle of a stage `w` by `h`, its zoom
     kept. */
  const centred = (view, p, w, h) => ({ k: view.k, x: w / 2 - p.x * view.k, y: h / 2 - p.y * view.k });

  /* ---------- the hovers ---------- */
  /* `t` with {n} and {y} filled in: the page's words (src/dep-graph-view.js wordsFor) are templates so. */
  const fill = (t, n, y) => String(t || '').replace('{n}', String(n)).replace('{y}', String(y));
  /* Words `k` of `w` for a count of `n`: the template for one where the words have one (<key>One), filled in. */
  const counted = (w, k, n) => fill((n === 1 && w[`${k}One`]) || w[k], n);
  const tipLines = (...parts) => parts.flat().filter(Boolean).join('\n');
  const p2 = (n) => (n < 10 ? '0' : '') + n;
  /* The time of `ms`: HH:MM, a day other than `now`'s with its MM/DD in front, another year's with the year too. */
  function clockOf(ms, now = Date.now()) {
    if (!(ms > 0)) return '';
    const d = new Date(ms), n = new Date(now);
    const t = `${p2(d.getHours())}:${p2(d.getMinutes())}`;
    if (d.toDateString() === n.toDateString()) return t;
    const md = `${p2(d.getMonth() + 1)}/${p2(d.getDate())}`;
    return `${d.getFullYear() === n.getFullYear() ? md : `${d.getFullYear()}/${md}`} ${t}`;
  }
  /* Where conversation `n` is, in the page's words `w`. */
  function placeOf(n, w) {
    const at = n.where || {};
    if (at.kind === 'here') return w.here;
    if (at.kind === 'window') return at.label ? fill(w.windowNamed, at.label) : w.window;
    if (at.kind === 'background') return w.background;
    return w.none;
  }
  /* With how many conversations its changes overlap, the first line of its overlap badge's own hover; '' for none. */
  const overlapCount = (n, w) => {
    const k = (n.overlaps || []).length;
    return !k ? '' : k === 1 ? w.overlapHeadOne || '' : fill(w.overlapHead, k);
  };
  /* A card's hover: its whole title, where it is, its state, its rows doing and waiting with the doing ones' titles,
     what each badge counts, how many rows of others wait on it, its subagents, whether it supervises, with how many
     conversations its changes overlap, and its latest line with its time. */
  function cardTip(n, w, now = Date.now()) {
    const rows = n.rows || [];
    const doing = rows.filter((r) => r.state === 'doing');
    const waiting = rows.filter((r) => r.state === 'waiting').length;
    const nDoing = n.doing > 0 ? n.doing : doing.length;
    return tipLines(n.title || n.sessionId, placeOf(n, w), (w.dots || {})[n.dot] || '', nDoing || waiting ? fill(w.rowsTip, nDoing, waiting) : '',
      doing.slice(0, 3).map((r) => `${r.number}. ${r.title}`), n.waitsUser > 0 ? counted(w, 'waitsYouTip', n.waitsUser) : '',
      n.waitsUnknown > 0 ? counted(w, 'unknownTip', n.waitsUnknown) : '', n.waitedBy > 0 ? counted(w, 'waitedByTip', n.waitedBy) : '',
      Number.isInteger(n.subagents) && n.subagents > 0 ? counted(w, 'subagentsTip', n.subagents) : '', n.supervisor ? w.supervisorTip : '',
      overlapCount(n, w), n.last ? (n.lastAt > 0 ? fill(w.latestTip, clockOf(n.lastAt, now), n.last) : `${w.last}: ${n.last}`) : '');
  }
  /* The "N more" box's words, and its hover: those words whole, what a click does, and the titles folded into it. */
  const othersText = (others, w) => fill(!others.waitsUser ? w.othersNoYou : (others.waitsUser === 1 && w.othersOneYou) || w.others, others.count, others.waitsUser);
  function othersTip(others, w) {
    const titles = others.titles || [];
    return tipLines(othersText(others, w), w.othersClick, titles.length ? [w.foldedTip, ...titles] : [], others.count > titles.length && titles.length ? '\u2026' : '');
  }
  /* A line's hover and its count's: who waits on whom or leads whom, by name (`titleOf(key)`), and the rows it stands for. */
  function edgeTips(e, titleOf, w) {
    const rows = (e.rows || []).map((r) => `${r.number}. ${r.title}`);
    if (e.kind === 'manage') return { tip: fill(e.lead ? w.leadsTip : w.observesTip, titleOf(e.from), titleOf(e.to)), countTip: '' };
    const tip = tipLines(fill(e.mutual ? w.mutualTip : w.waitTip, titleOf(e.from), titleOf(e.to)), rows);
    return { tip, countTip: tipLines(counted(w, 'rowsWaitTip', e.count), rows) };
  }

  const api = { layout, levelRoute, sideBySide, lengthOf, DETOUR, sideOf, crossesBox, settle, freeSpot, clashes, align, boundsOf, snap, centred, W, H, OTHERS, GRID, DRAG_PX, ROOM, MAX_ZOOM, PAIR_ROW,
    clockOf, cardTip, othersTip, othersText, edgeTips };
  const doc = root && root.document;
  if (!doc || !doc.getElementById('graph')) return api;

  /* ---------- the page ---------- */
  const GC = root.GraphCards;
  const vscode = typeof root.acquireVsCodeApi === 'function' ? root.acquireVsCodeApi() : { postMessage() {}, getState() { return null; }, setState() {} };
  let words = {};
  try { words = JSON.parse(doc.getElementById('words').textContent || '{}'); } catch (_) { words = {}; }
  const NS = 'http://www.w3.org/2000/svg';
  const $ = (id) => doc.getElementById(id);
  const svg = $('graph');
  const stage = $('stage');
  const pop = $('pop');
  const fmt = (t, n, y) => String(t || '').replace('{n}', String(n)).replace('{y}', String(y));
  const el = (name, attrs = {}, parent = null) => {
    const e = doc.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    if (parent) parent.append(e);
    return e;
  };
  const html = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

  $('heading').textContent = words.title || '';
  $('allWords').textContent = words.showAll || '';
  $('manageWords').textContent = words.supervisors || '';
  $('fit').textContent = words.fit || 'Fit';
  /* The bar's hovers, which the page's tip (claude-page-tip.js) draws: what each does; the heading's own words, shown
     while a narrow tab cuts them. */
  $('heading').title = words.title || '';
  for (const [id, tip] of [['all', words.allTip], ['manage', words.manageTip]]) { const label = $(id).closest('label'); if (label && tip) label.title = tip; }
  if (words.fitTip) $('fit').title = words.fitTip;
  if (words.resetTip) $('reset').title = words.resetTip;
  const legendBox = $('legend');
  const legendItems = (m) => {
    const kinds = new Set((m.edges || []).map((e) => (e.kind === 'manage' ? (e.lead ? 'manage' : 'observe') : e.mutual ? 'mutual' : 'wait')));
    const nodes = [...(m.center || []), ...(m.ring || []), ...(m.outer || [])];
    const places = new Set(nodes.map((n) => (n.where && n.where.kind) || 'none'));
    const L = words.legendItems || {};
    return [
      ...['here', 'window', 'background', 'none'].filter((k) => places.has(k)).map((k) => ({ kind: k, text: L[k] || k })),
      ...(nodes.some((n) => n.waitsUser > 0) ? [{ kind: 'youBadge', text: L.you || 'waits on you' }] : []),
      ...['wait', 'mutual', 'manage', 'observe'].filter((k) => kinds.has(k)).map((k) => ({ kind: k, text: L[k] || k })),
      ...(nodes.some((n) => n.waitsUnknown > 0) ? [{ kind: 'text', text: L.unknown || '?: n' }] : []),
    ];
  };

  let model = null;
  let pending = null;
  /* Where each card is drawn now (key -> { x, y } in the graph's own pixels), and the cards moved by hand, which the
     extension keeps for this workspace. */
  let placed = new Map();
  let pinned = new Map();
  /* The drag under way: { key, id, sx, sy, from, moved, at }. */
  let dragging = null;
  let justDragged = false;
  let view = { x: 0, y: 0, k: 1 };
  let fitted = false;
  let selected = '';
  /* The card the extension asked to select (a model's `focus`), until a model with it is drawn; and that card once
     drawn, kept in the middle of the view as it is fitted again, until the user moves the view. */
  let wanted = '';
  let keep = '';
  const state = vscode.getState() || {};
  $('all').checked = state.all === true;
  $('manage').checked = state.manage !== false;
  /* Showing more or fewer conversations fits the graph to the view again when the model for those options comes; a
     model for the options before, still on its way, neither fits it for good nor puts the boxes back. */
  let asked = null;
  const tellOptions = () => {
    fitted = false;
    keep = '';
    asked = { all: $('all').checked, manage: $('manage').checked };
    vscode.setState({ all: $('all').checked, manage: $('manage').checked });
    vscode.postMessage({ type: 'options', all: $('all').checked, manage: $('manage').checked });
  };
  $('all').addEventListener('change', tellOptions);
  $('manage').addEventListener('change', tellOptions);
  $('fit').addEventListener('click', () => { fitted = false; keep = ''; apply(); });
  /* Reset layout: every card back to the automatic layout, the positions kept for this workspace forgotten. */
  $('reset').textContent = words.resetLayout || 'Reset layout';
  $('reset').addEventListener('click', () => {
    keep = '';
    pinned = new Map();
    placed = new Map();
    vscode.postMessage({ type: 'resetPositions' });
    fitted = false;
    paint();
  });

  const placeWords = (n) => placeOf(n, words);
  /* A card's second line: where it is and how many rows are under way; for this window's own, whose border says where
     it is, the rows alone. */
  const shortPlace = (n) => {
    const w = n.where || {};
    if (w.kind === 'window') return w.label || words.window;
    if (w.kind === 'background') return words.backgroundShort;
    return placeWords(n);
  };
  const metaOf = (n) => {
    const doing = n.doing > 0 ? fmt(words.doingN, n.doing) : '';
    if (n.where && n.where.kind === 'here') return doing || placeWords(n);
    const dot = ' \u00b7 ';
    return [[placeWords(n), doing].filter(Boolean).join(dot), [shortPlace(n), doing].filter(Boolean).join(dot), shortPlace(n)];
  };
  const byKey = new Map();

  function drawNode(g, n, p) {
    const badges = [];
    if (n.waitsUser > 0) badges.push({ kind: 'you', text: `${words.waitsYou} ${n.waitsUser}` });
    if (n.waitsUnknown > 0) badges.push({ kind: 'unknown', text: `?: ${n.waitsUnknown}` });
    if (n.overlaps && n.overlaps.length) badges.push({ kind: 'overlap', text: String(n.overlaps.length), tip: GC.overlapLines(n.overlaps, words).join('\n') });
    const card = GC.card(g, { x: p.x, y: p.y, w: W, h: H, title: n.title || n.sessionId.slice(0, 8), meta: metaOf(n), engine: n.sourceId,
      dot: n.dot || '', badges, place: (n.where && n.where.kind) || 'none', steward: !!n.supervisor, key: n.key,
      cls: selected === n.key ? 'gc-selected' : '', tip: cardTip(n, words) });
    card.addEventListener('click', (e) => { e.stopPropagation(); if (justDragged) return; select(n.key); });
    card.addEventListener('dblclick', (e) => { e.stopPropagation(); open(n, 'open'); });
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(n, 'open'); if (e.key === ' ') { e.preventDefault(); select(n.key); } });
  }

  function drawOthers(g, p) {
    const chip = GC.chip(g, { x: p.x, y: p.y, text: othersText(model.others, words), kind: 'more', w: W, tip: othersTip(model.others, words) });
    chip.addEventListener('click', (e) => { e.stopPropagation(); $('all').checked = true; tellOptions(); });
  }

  const boxOf = (k) => { const p = placed.get(k); const z = sizeOf(k); return p ? { x: p.x, y: p.y, w: z.w, h: z.h } : null; };
  /*
   * The lines of the model between cards at `placed`, each with what GraphCards.edge needs: where they meet each card,
   * how far their handles reach, the pairs drawn as two parallel lines.
   */
  function edgeSpecs() {
    const avoid = [...placed.keys()].map(boxOf);
    const waitPairs = new Set((model.edges || []).filter((e) => e.kind === 'wait').flatMap((e) => [`${e.from}\u0000${e.to}`, `${e.to}\u0000${e.from}`]));
    /* A supervisor's lines into the folded box add nothing the box does not say, and would cross the whole graph; a
       supervisor that also waits on a conversation it manages is joined to it by the wait alone. */
    const drawn = (model.edges || []).filter((e) => placed.has(e.from) && placed.has(e.to) && !(e.kind === 'manage' && (e.from === OTHERS || e.to === OTHERS))
      && !(e.kind === 'manage' && waitPairs.has(`${e.from}\u0000${e.to}`)));
    /* The lines that meet a card spread along its side in the order of where their other ends are, and of those that
       go up the one to the highest card turns first, of those that go down the one to the lowest: a bunch of lines
       fans out without crossing. */
    const spread = new Map(), reach = new Map(), gaps = new Map();
    /* A pair that waits on each other takes one place on each card's side, three lines wide, its lead line (from the
       key that sorts first) standing for both. */
    const pairKey = (e) => [e.from, e.to].sort().join('\u0000');
    const leadOf = (e) => !e.mutual || e.from < e.to;
    for (const k of placed.keys()) {
      const here = placed.get(k);
      const mine = drawn.filter((e) => (e.from === k || e.to === k) && leadOf(e));
      const other = (e) => placed.get(e.from === k ? e.to : e.from);
      mine.sort((x, y) => other(x).y - other(y).y || other(x).x - other(y).x);
      const width = (e) => (e.mutual ? 3 : 1);
      const total = mine.reduce((n, e) => n + width(e), 0);
      const step = Math.min(9, (H - 16) / Math.max(1, total - 1));
      let cursor = -(total - 1) / 2 * step;
      for (const e of mine) {
        const at = total > 1 ? cursor + (width(e) - 1) / 2 * step : 0;
        cursor += width(e) * step;
        if (e.mutual) { spread.set(`${k}\u0000${pairKey(e)}`, at); gaps.set(pairKey(e), Math.min(gaps.get(pairKey(e)) || 8, step)); }
        else spread.set(`${k}\u0000${model.edges.indexOf(e)}`, at);
      }
      for (const dir of [-1, 1]) {
        const side = mine.filter((e) => !e.mutual && (other(e).x >= here.x) === (dir > 0));
        const up = side.filter((e) => other(e).y < here.y - H / 2).sort((x, y) => other(x).y - other(y).y);
        const down = side.filter((e) => other(e).y > here.y + H / 2).sort((x, y) => other(y).y - other(x).y);
        for (const group of [up, down]) group.forEach((e, r) => reach.set(`${k}\u0000${model.edges.indexOf(e)}`, 0.5 + 0.35 * r));
      }
    }
    /* A pair that waits on each other shares one route, its two lines drawn apart on either side of it. */
    const pairs = new Map();
    for (const e of drawn) {
      if (!e.mutual) continue;
      const id = [e.from, e.to].sort().join('\u0000');
      if (pairs.has(id)) continue;
      const [x, y] = [e.from, e.to].sort();
      const [there, back] = GC.pair(boxOf(x), boxOf(y), gaps.get(id) || 8, avoid, { from: spread.get(`${x}\u0000${id}`) || 0, to: spread.get(`${y}\u0000${id}`) || 0 });
      pairs.set(id, { [`${x}\u0000${y}`]: there, [`${y}\u0000${x}`]: back });
    }
    const titleOf = (k) => (k === OTHERS ? othersText({ ...model.others, waitsUser: 0 }, words) : (byKey.get(k) || {}).title || k);
    const specs = drawn.map((e) => {
      const i = model.edges.indexOf(e);
      const tips = edgeTips(e, titleOf, words);
      return { e, spec: { from: boxOf(e.from), to: boxOf(e.to), kind: e.kind === 'manage' ? (e.lead ? 'manage' : 'observe') : e.mutual ? 'mutual' : 'wait',
        label: e.kind === 'wait' ? e.count : '', geometry: e.mutual ? pairs.get([e.from, e.to].sort().join('\u0000'))[`${e.from}\u0000${e.to}`] : null,
        offset: { from: spread.get(`${e.from}\u0000${i}`) || 0, to: spread.get(`${e.to}\u0000${i}`) || 0 },
        reach: { from: reach.get(`${e.from}\u0000${i}`) || 1, to: reach.get(`${e.to}\u0000${i}`) || 1 },
        labelAt: 0.75, fromKey: e.from, toKey: e.to, avoid, tip: tips.tip, countTip: tips.countTip } };
    });
    /* The waits are routed first; a supervisor's line then takes the way that crosses the fewest of them. Between two
       cards side by side a line goes out of one's facing side into the other's (sideBySide); the cubic router takes
       the rest, and the side-by-side lines it cannot keep off every card. */
    for (const { spec } of specs) {
      if (spec.geometry || spec.kind === 'manage' || spec.kind === 'observe') continue;
      spec.geometry = sideBySide(GC, spec.from, spec.to, spec.offset, avoid, spec.labelAt) || GC.path(spec.from, spec.to, spec.offset, 0, spec.labelAt, avoid, spec.reach);
    }
    const waits = specs.filter(({ spec }) => spec.kind === 'wait' || spec.kind === 'mutual').map(({ spec }) => spec.geometry.c).filter(Boolean);
    for (const { spec } of specs) {
      if (spec.kind !== 'manage' && spec.kind !== 'observe') continue;
      spec.geometry = sideBySide(GC, spec.from, spec.to, spec.offset, avoid, spec.labelAt, waits);
      if (spec.geometry) continue;
      const round = GC.path(spec.from, spec.to, spec.offset, 0, spec.labelAt, avoid, spec.reach, waits);
      const across = sideBySide(GC, spec.from, spec.to, spec.offset, avoid, spec.labelAt);
      spec.geometry = across && lengthOf(round.c) > DETOUR * lengthOf(across.c) ? across : round;
    }
    return specs;
  }
  /* Draws the lines, or with `key` only those that meet that card, the others left as they are. */
  function drawEdges(key) {
    const lines = svg.querySelector('g.edges'), labels = svg.querySelector('g.labels');
    if (!lines || !labels) return;
    const touches = (el) => !key || el.dataset.from === key || el.dataset.to === key;
    for (const el of [...lines.children, ...labels.children]) if (touches(el)) el.remove();
    for (const { e, spec } of edgeSpecs()) {
      if (key && e.from !== key && e.to !== key) continue;
      GC.edge(lines, e.kind === 'wait' ? labels : null, spec);
    }
    dimLines();
  }
  /* The lines that do not meet the selected card faded, none with no card selected. */
  function dimLines() {
    for (const p of svg.querySelectorAll('.gc-edge')) p.classList.toggle('gc-dim', !!selected && p.dataset.from !== selected && p.dataset.to !== selected);
  }

  /* What the graph on the page was drawn from: where its cards are, its lines, and what each card shows. A model with
     its cards where they are has only the cards whose words changed drawn again, each in its place, and its lines drawn
     again only when they changed: another conversation's latest line changes that card's hover, and the card under the
     pointer, its hover and the lines stay. */
  let drawnAt = '';
  let drawnLines = '';
  const drawnCards = new Map();
  let legendSig = '';
  const cardSig = (k, p) => JSON.stringify(k === OTHERS ? [k, p, model.others, words.others, words.othersNoYou] : [k, p, byKey.get(k)]);
  /* Draws the card of `k` at `p` into `parent`. */
  function drawCard(parent, k, p) {
    if (k === OTHERS) { drawOthers(parent, p); return; }
    const n = byKey.get(k);
    if (n) drawNode(parent, n, p);
  }
  function paint() {
    if (!model) return;
    if (doc.hidden) { pending = model; return; }
    const sr = stage.getBoundingClientRect();
    /* The layout's shape follows the view's: a view not laid out yet is drawn when it has a size. */
    if (sr.width < 40 || sr.height < 40) { pending = model; return; }
    byKey.clear();
    for (const n of [...(model.center || []), ...(model.ring || []), ...(model.outer || [])]) byKey.set(n.key, n);
    const auto = layout(model, { aspect: sr.width > 0 ? sr.height / sr.width : 0.6, width: sr.width }).at;
    /* A refresh during a drag redraws the card being dragged with its new words where the pointer has it. */
    const held = dragging && dragging.moved ? new Map([...pinned, [dragging.key, dragging.at]]) : pinned;
    placed = settle([...auto.keys()], auto, placed, held);
    /* The card asked for is selected before the cards are drawn, so that it is drawn so. */
    const focused = wanted && !(dragging && dragging.moved) && byKey.has(wanted) && placed.has(wanted) ? wanted : '';
    if (wanted && !(dragging && dragging.moved)) wanted = '';
    if (focused) selected = focused;
    const at = JSON.stringify([...placed]);
    /* The lines' hovers name their ends: a title changed draws them again. */
    const lines = JSON.stringify([at, model.edges || [], [...byKey].map(([k, n]) => [k, n.title]), model.others]);
    const boxes = svg.querySelector('g.boxes');
    if (boxes && at === drawnAt && !(dragging && dragging.moved)) {
      if (lines !== drawnLines) { drawnLines = lines; drawEdges(''); }
      const holder = el('g', {});
      for (const [k, p] of placed) {
        const sig = cardSig(k, p);
        if (drawnCards.get(k) === sig) continue;
        drawnCards.set(k, sig);
        const old = [...boxes.children].find((g) => (k === OTHERS ? g.classList.contains('gc-chip') : g.dataset.key === k));
        drawCard(holder, k, p);
        const g = holder.lastChild;
        if (old && g) old.replaceWith(g); else if (g) boxes.append(g);
      }
    } else {
      drawnAt = at;
      drawnLines = lines;
      drawnCards.clear();
      svg.replaceChildren();
      GC.defs(svg);
      const world = el('g', { id: 'world' }, svg);
      el('g', { class: 'edges' }, world);
      const layer = el('g', { class: 'boxes' }, world);
      /* The counts above the cards, so that a line passing behind a card keeps its number in sight. */
      el('g', { class: 'labels' }, world);
      el('g', { class: 'guides' }, world);
      drawEdges('');
      for (const [k, p] of placed) { drawCard(layer, k, p); drawnCards.set(k, cardSig(k, p)); }
    }
    /* Fit takes in the lines too: one that goes round the cards may reach past them. */
    const bounds = boundsOf(placed);
    try {
      const e = svg.querySelector('g.edges').getBBox();
      if (e.width > 0 || e.height > 0) {
        const x0 = Math.min(bounds.x, e.x - 12), y0 = Math.min(bounds.y, e.y - 12);
        const x1 = Math.max(bounds.x + bounds.w, e.x + e.width + 12), y1 = Math.max(bounds.y + bounds.h, e.y + e.height + 12);
        Object.assign(bounds, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
      }
    } catch (_) { /* not drawn yet */ }
    const b = JSON.stringify(bounds);
    if (svg.dataset.bounds !== b) svg.dataset.bounds = b;
    if ($('empty').hidden !== placed.size > 0) $('empty').hidden = placed.size > 0;
    if ($('empty').textContent !== (words.empty || '')) $('empty').textContent = words.empty || '';
    const items = legendItems(model);
    const sig = JSON.stringify([items, model.more]);
    if (sig !== legendSig) {
      legendSig = sig;
      GC.legend(legendBox, items);
      if (model.more > 0) legendBox.append(html('span', 'gc-legend-item', fmt(words.more, model.more)));
    }
    if (dragging && dragging.moved) {
      const g = svg.querySelector(`.gc-card[data-key="${CSS.escape(dragging.key)}"]`);
      if (g) g.classList.add('gc-dragging');
      apply();
      return;
    }
    if (focused) keep = focused;
    if (!fitted) fit(bounds);
    else if (focused) { const r = stage.getBoundingClientRect(); view = centred(view, placed.get(focused), r.width, r.height); }
    apply();
    if (focused) light();
    else if (selected && byKey.has(selected)) showPop(selected); else hidePop();
  }

  /* ---------- dragging a card ---------- */
  const toWorld = (dx, dy) => ({ x: dx / view.k, y: dy / view.k });
  function moveCard(key, p) {
    const g = svg.querySelector(`.gc-card[data-key="${CSS.escape(key)}"]`);
    if (g) g.setAttribute('transform', `translate(${(p.x - W / 2).toFixed(1)},${(p.y - H / 2).toFixed(1)})`);
  }
  function drawGuides(list) {
    const layer = svg.querySelector('g.guides');
    if (!layer) return;
    layer.replaceChildren();
    for (const l of list || []) el('line', { class: 'gc-guide', x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2 }, layer);
  }
  /* Lines follow the card at most once a frame. */
  let frame = 0;
  const redrawSoon = (key) => {
    if (frame) return;
    frame = root.requestAnimationFrame(() => { frame = 0; if (dragging) drawEdges(key); });
  };
  function dragStart(e, key) {
    if (e.button !== 0 || !placed.has(key)) return;
    e.stopPropagation();
    /* No text selection starts with the press; the card still takes its click and its focus. */
    e.preventDefault();
    const g = e.target.closest && e.target.closest('.gc-card');
    if (g && typeof g.focus === 'function') g.focus({ preventScroll: true });
    /* No capture yet: a press that does not move is a click, and a captured pointer's click would go to the page
       rather than the card. */
    dragging = { key, id: e.pointerId, sx: e.clientX, sy: e.clientY, from: { ...placed.get(key) }, moved: false, at: { ...placed.get(key) } };
  }
  function dragMove(e) {
    const d = dragging;
    if (!d || e.pointerId !== d.id) return false;
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < DRAG_PX) return true;
    if (!d.moved) {
      d.moved = true;
      keep = '';
      try { svg.setPointerCapture(d.id); } catch (_) { /* the pointer is gone */ }
      hidePop();
      const g = svg.querySelector(`.gc-card[data-key="${CSS.escape(d.key)}"]`);
      if (g) g.classList.add('gc-dragging');
    }
    const w = toWorld(e.clientX - d.sx, e.clientY - d.sy);
    const lined = align(d.key, { x: d.from.x + w.x, y: d.from.y + w.y }, placed, ALIGN_PX / view.k);
    d.at = { x: lined.x, y: lined.y };
    placed.set(d.key, d.at);
    moveCard(d.key, d.at);
    drawGuides(lined.guides);
    redrawSoon(d.key);
    return true;
  }
  function dragEnd(e) {
    const d = dragging;
    if (!d || e.pointerId !== d.id) return false;
    dragging = null;
    if (frame) { root.cancelAnimationFrame(frame); frame = 0; }
    drawGuides([]);
    if (!d.moved) return true;
    /* Dropped onto another card, or too near one, it moves to the nearest free spot. */
    const others = new Map([...placed].filter(([k]) => k !== d.key));
    const spot = clashes(d.key, d.at, others) ? freeSpot(d.key, d.at, others) : { x: d.at.x, y: d.at.y };
    placed.set(d.key, spot);
    pinned.set(d.key, spot);
    vscode.postMessage({ type: 'pin', key: d.key, x: spot.x, y: spot.y });
    justDragged = true;
    setTimeout(() => { justDragged = false; }, 0);
    paint();
    return true;
  }

  /* The whole graph centred and filling the view, up to MAX_ZOOM times its size. */
  function fit(bounds) {
    const r = stage.getBoundingClientRect();
    /* A view not laid out yet, or folded away, is fitted when it has a size: its resize comes then. */
    if (r.width < 40 || r.height < 40) return;
    const k = Math.min(MAX_ZOOM, Math.max(0.35, Math.min(r.width / bounds.w, r.height / bounds.h)));
    view = { k, x: r.width / 2 - (bounds.x + bounds.w / 2) * k, y: r.height / 2 - (bounds.y + bounds.h / 2) * k };
    if (keep && placed.has(keep)) view = centred(view, placed.get(keep), r.width, r.height);
    fitted = true;
  }
  function apply() {
    if (!fitted && svg.dataset.bounds) fit(JSON.parse(svg.dataset.bounds));
    const w = $('world');
    const t = `translate(${view.x.toFixed(1)},${view.y.toFixed(1)}) scale(${view.k.toFixed(4)})`;
    if (w && w.getAttribute('transform') !== t) w.setAttribute('transform', t);
    if (selected) showPop(selected);
  }

  /* A click selects a card, or with a second click no card. */
  function select(key) {
    selected = selected === key ? '' : key;
    keep = '';
    light();
  }
  /* The selected card outlined, the lines that do not meet it faded, and its popover beside it. */
  function light() {
    for (const b of svg.querySelectorAll('.gc-card')) b.classList.toggle('gc-selected', b.dataset.key === selected);
    dimLines();
    if (selected) showPop(selected); else hidePop();
  }
  /* What the popover shows, to tell whether a new one says anything else. */
  let popSig = '';
  function hidePop() { if (!pop.hidden || pop.firstChild) { pop.hidden = true; pop.replaceChildren(); popSig = ''; } }
  function showPop(key) {
    const n = byKey.get(key);
    const g = svg.querySelector(`.gc-card[data-key="${CSS.escape(key)}"]`);
    if (!n || !g) { hidePop(); return; }
    /* Its words built aside and put in only where they differ from those it shows: a model that changes nothing in it,
       or a move of the view, leaves its buttons under the pointer. */
    const box = html('div');
    const top = html('div', 'pop-head');
    top.append(html('span', `pop-mark pop-mark-${GC.ENGINES[n.sourceId] || 'other'}`), html('span', 'pop-title', n.title || n.sessionId));
    box.append(top);
    box.append(html('div', 'pop-place', [placeWords(n), n.supervisor ? words.supervisor : ''].filter(Boolean).join(' \u00b7 ')));
    const row = (label, text, cls = '') => { const d = html('div', 'pop-row'); d.append(html('span', 'pop-label', label), html('span', `pop-text ${cls}`, text)); box.append(d); };
    row(words.last, n.last || '\u2014');
    /* What it waits on, one line each, `[words, whole]`: a long title is cut, and the line's hover has it whole. */
    const waits = [];
    if (n.waitsUser) waits.push([`${words.you} \u00b7 ${n.waitsUser}`, '']);
    for (const e of model.edges || []) if (e.kind === 'wait' && e.from === key) {
      const t = e.to === OTHERS ? fmt(words.othersNoYou, model.others.count, 0) : ((byKey.get(e.to) || {}).title || e.to);
      const cut = GC.fit(t, 190, '12px ' + (getComputedStyle(doc.body).fontFamily || 'sans-serif'));
      waits.push([`${cut} \u00b7 ${e.count}`, cut === t ? '' : `${t} \u00b7 ${e.count}`]);
    }
    if (n.waitsUnknown) waits.push([`${words.unnamed} \u00b7 ${n.waitsUnknown}`, '']);
    row(words.waitingFor, waits.length ? '' : words.nothing);
    if (waits.length) {
      const text = box.lastChild.lastChild;
      waits.forEach(([said, whole], i) => {
        if (i) text.append('\n');
        const line = html('span', 'pop-line', said);
        if (whole) line.title = whole;
        text.append(line);
      });
    }
    row(words.subagents, Number.isInteger(n.subagents) ? String(n.subagents) : words.unknownCount);
    const doing = (n.rows || []).filter((r) => r.state === 'doing').slice(0, 3).map((r) => `${r.number}. ${r.title}`);
    if (doing.length) row(words.doing, doing.join('\n'));
    const btns = html('div', 'pop-buttons');
    const b1 = html('button', 'primary', words.open);
    const b2 = html('button', 'secondary', words.openMap);
    b1.type = b2.type = 'button';
    b1.addEventListener('click', () => open(n, 'open'));
    b2.addEventListener('click', () => open(n, 'openMap'));
    btns.append(b1, b2);
    box.append(btns);
    const sig = `${key}\u0000${box.innerHTML}`;
    if (sig !== popSig) { popSig = sig; pop.replaceChildren(...box.childNodes); }
    if (pop.hidden) pop.hidden = false;
    /* Beside the card, where it covers no other card: right, left, below, above, each slid along to stay in the
       view; the first that covers none, else the one that covers least. */
    const r = g.getBoundingClientRect(), s = stage.getBoundingClientRect();
    const pw = pop.offsetWidth || 320, ph = pop.offsetHeight || 180;
    const cards = [...svg.querySelectorAll('.gc-card, .gc-chip')].filter((c) => c !== g).map((c) => c.getBoundingClientRect())
      .map((b) => ({ x: b.left - s.left, y: b.top - s.top, w: b.width, h: b.height }));
    const me = { x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height };
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const inView = (x, y) => ({ x: clamp(x, 6, Math.max(6, s.width - pw - 6)), y: clamp(y, 6, Math.max(6, s.height - ph - 6)) });
    const xs = [me.x + me.w + 10, me.x - pw - 10, me.x, me.x + me.w - pw];
    const ys = [me.y, me.y + me.h - ph, me.y + me.h + 10, me.y - ph - 10];
    const meets = (p, b) => p.x < b.x + b.w && p.x + pw > b.x && p.y < b.y + b.h && p.y + ph > b.y;
    const tries = xs.flatMap((x) => ys.map((y) => inView(x, y))).filter((p) => !meets(p, me));
    if (!tries.length) tries.push(inView(me.x + me.w + 10, me.y));
    const covered = (p) => cards.reduce((sum, b) => sum + Math.max(0, Math.min(p.x + pw, b.x + b.w) - Math.max(p.x, b.x)) * Math.max(0, Math.min(p.y + ph, b.y + b.h) - Math.max(p.y, b.y)), 0);
    let best = tries.map((p) => ({ p, c: covered(p) })).reduce((a, b) => (b.c < a.c ? b : a));
    /* No room beside the card: the free place in the view nearest to it, if there is one. */
    if (best.c > 0) {
      let near = null, nearD = Infinity;
      for (let y = 6; y <= Math.max(6, s.height - ph - 6); y += 12) {
        for (let x = 6; x <= Math.max(6, s.width - pw - 6); x += 12) {
          const p = { x, y };
          if (meets(p, me) || covered(p) > 0) continue;
          const d = (x + pw / 2 - me.x - me.w / 2) ** 2 + (y + ph / 2 - me.y - me.h / 2) ** 2;
          if (d < nearD) { near = p; nearD = d; }
        }
      }
      if (near) best = { p: near, c: 0 };
    }
    if (pop.style.left !== `${best.p.x}px`) pop.style.left = `${best.p.x}px`;
    if (pop.style.top !== `${best.p.y}px`) pop.style.top = `${best.p.y}px`;
  }
  /* Its buttons, and a double click, act for the card and close the popover. */
  function open(n, type) {
    vscode.postMessage({ type, sourceId: n.sourceId, sessionId: n.sessionId, title: n.title || '' });
    if (selected) select(selected);
  }

  stage.addEventListener('click', (e) => { if (!pop.contains(e.target)) { if (selected) select(selected); } });
  doc.addEventListener('keydown', (e) => { if (e.key === 'Escape' && selected) select(selected); });
  let drag = null;
  svg.addEventListener('pointerdown', (e) => {
    const card = e.target.closest && e.target.closest('.gc-card');
    if (card && card.dataset.key) { dragStart(e, card.dataset.key); return; }
    if (e.target.closest && e.target.closest('.gc-chip')) return;
    drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
    keep = '';
    svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener('pointermove', (e) => {
    if (dragMove(e)) return;
    if (!drag) return;
    view.x = drag.vx + e.clientX - drag.x; view.y = drag.vy + e.clientY - drag.y; apply();
  });
  svg.addEventListener('pointerup', (e) => { if (dragEnd(e)) return; drag = null; });
  svg.addEventListener('pointercancel', (e) => { if (dragging && e.pointerId === dragging.id) { placed.set(dragging.key, dragging.from); dragging = null; drawGuides([]); paint(); } drag = null; });
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    keep = '';
    const s = stage.getBoundingClientRect();
    const mx = e.clientX - s.left, my = e.clientY - s.top;
    const k = Math.min(2.5, Math.max(0.2, view.k * Math.exp(-e.deltaY * 0.0015)));
    view = { k, x: mx - ((mx - view.x) * k) / view.k, y: my - ((my - view.y) * k) / view.k };
    apply();
  }, { passive: false });
  /* A new size of the view fits the graph again; no card moves. */
  root.addEventListener('resize', () => {
    fitted = false;
    if (pending && !doc.hidden) { model = pending; pending = null; paint(); return; }
    apply();
  });
  doc.addEventListener('visibilitychange', () => { if (!doc.hidden && pending) { model = pending; pending = null; paint(); } });

  root.addEventListener('message', (ev) => {
    const msg = ev.data;
    if (!msg || msg.type !== 'graph') return;
    const first = !model;
    model = msg.model;
    if (msg.pinned && typeof msg.pinned === 'object') {
      pinned = new Map(Object.entries(msg.pinned).filter(([, p]) => p && Number.isFinite(p.x) && Number.isFinite(p.y)).map(([k, p]) => [k, { x: p.x, y: p.y }]));
    }
    if (msg.opts) {
      const all = msg.opts.all === true, manage = msg.opts.manage !== false;
      if (asked && asked.all === all && asked.manage === manage) { asked = null; fitted = false; }
      if (!asked) { $('all').checked = all; $('manage').checked = manage; }
    }
    if (typeof msg.focus === 'string' && msg.focus) wanted = msg.focus;
    const t = new Date(msg.at || Date.now());
    const said = `${words.updated} ${t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    if ($('updated').textContent !== said) $('updated').textContent = said;
    const full = fill(words.updatedTip, t.toLocaleString());
    if ($('updated').getAttribute('data-tip') !== full && $('updated').title !== full) $('updated').title = full;
    if (first) fitted = false;
    paint();
  });
  vscode.postMessage({ type: 'ready' });
  if (state.all === true || state.manage === false) tellOptions();
  return api;
}));
