// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Sketch editor's drawing as data (media/sketch.js opens the editor): a document is { objects }, each object one
 * thing drawn, in the order drawn. A document and its objects are never changed in place; a change makes a new document
 * that shares the objects it leaves as they were, so that the editor's history holds only what each step changed.
 *
 *   stroke  { id, kind: 'stroke', points: [{ x, y, pressure?, breakBefore? }], style: { color, width } }
 *           A pen line. Points are in the canvas's CSS pixels as they were when the editor opened. `pressure` (0.08–1)
 *           narrows the line where it is under 1; `breakBefore` starts a new piece of the line, where the pen left the
 *           canvas and came back.
 *   ink     { id, kind: 'ink', polygons: [[[x, y], …], …], style: { color }, bounds }
 *           What the eraser left of a line or a shape: filled polygons, the first ring of each its edge and the others
 *           its holes.
 *   line, arrow  { id, kind, from: { x, y }, to: { x, y }, style: { color, width } }
 *           A straight line, and one with a solid three-cornered head at `to`.
 *   rectangle, ellipse, triangle, diamond, star, heart  { id, kind, bounds: { x, y, width, height }, style: { color, width } }
 *           A shape's outline, drawn and never filled, in `bounds`; the triangle, the diamond, the star and the heart
 *           fill the box their outline is drawn in, the box the pointer was dragged over.
 *   text    { id, kind: 'text', text, bounds: { x, y, width, height }, style: { color, size } }
 *           Words in a box `width` wide that they wrap in (media/sketch-text.js lays them out), `size` the font's.
 *
 * It also holds how the pen's pressure is read and, for a mouse or a finger, made up from the speed, as Codex's sketch
 * engine does both: a pen's own pressure where it reports one, else a line that thins as it moves faster.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatSketchDoc = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The width ranges and first widths of the pen and the eraser, in CSS pixels, as Codex's Sketch has them. A range takes
     in a width outside it that an object already has. */
  const PEN = Object.freeze({ min: 2, max: 48, width: 12 });
  const ERASER = Object.freeze({ min: 4, max: 96, width: 32 });
  /* The pressure a pen's line starts at and the least it goes down to. */
  const START_PRESSURE = 0.58;
  const LEAST_PRESSURE = 0.08;
  /* A point closer than this to the one before it (in CSS pixels at the editor's scale) is not a new point. */
  const MIN_STEP = 0.5;
  /* The shapes, in the order Codex's Sketch lists them, and those drawn in a box rather than between two points. */
  const SHAPES = Object.freeze(['line', 'arrow', 'rectangle', 'ellipse', 'triangle', 'diamond', 'star', 'heart']);
  const BOXED = Object.freeze(['rectangle', 'ellipse', 'triangle', 'diamond', 'star', 'heart']);
  const isShape = (kind) => SHAPES.includes(kind);
  const isBoxed = (kind) => BOXED.includes(kind);
  /* A shape smaller than this on the screen when it is let go is not drawn: a click with a shape draws nothing. */
  const LEAST_SHAPE = 2;

  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  let seq = 0;
  /* An id for a new object, unique on the page. */
  const newId = () => `s${Date.now().toString(36)}${(++seq).toString(36)}`;

  const empty = () => Object.freeze({ objects: Object.freeze([]) });
  const withObjects = (objects) => Object.freeze({ objects: Object.freeze(objects.slice()) });

  /* ---------- pressure ---------- */

  /* A pen's own pressure in `sample` ({ pointerType, pressure }), held between LEAST_PRESSURE and 1, or null where the
     pointer is not a pen or reports none. A pen that reports exactly 0.5 as its first pressure reports no pressure at
     all, as browsers do for a pen without it; `taken` says the line already takes the pen's pressure, when 0.5 is real. */
  function stylusPressure(sample, taken) {
    const p = sample ? sample.pressure : null;
    if (!sample || sample.pointerType !== 'pen' || typeof p !== 'number' || !Number.isFinite(p) || p <= 0) return null;
    if (!taken && Math.abs(p - 0.5) < 0.001) return null;
    return clamp(p, LEAST_PRESSURE, 1);
  }
  /* The pressure state as a line starts at `sample` ({ x, y, time, pointerType, pressure }): where it is, when, its
     speed (none yet), its pressure and whether that comes from the pen ('stylus') or the speed ('speed'). */
  function startPressure(sample) {
    const own = stylusPressure(sample, false);
    return { x: sample.x, y: sample.y, time: Number.isFinite(sample.time) ? sample.time : null, velocity: null,
      pressure: own == null ? START_PRESSURE : own, source: own == null ? 'speed' : 'stylus' };
  }
  const settle = (dt, tau) => 1 - Math.exp(-dt / tau);
  /*
   * The pressure state after `prev` once the pointer is at `sample`, for a line `width` pixels wide on the screen.
   * With a pen's pressure the line follows it, smoothed over 18 ms. Without, the speed is smoothed (24 ms as it
   * rises, 48 as it falls) and makes the pressure: 1 at rest, down to a floor that is 0.08 for a line of 8 pixels or
   * less and 0.35 for one of 32 or more; the pressure goes down over 22 ms and back up over 72, and a step changes it
   * by no more than the distance moved allows, so that a quick jitter does not show.
   */
  function nextPressure(prev, sample, width) {
    const time = Number.isFinite(sample.time) ? sample.time : null;
    if (time != null && prev.time === time && sample.x === prev.x && sample.y === prev.y) return prev;
    const dt = prev.time == null || time == null ? 16 : clamp(time - prev.time, 4, 50);
    const moved = Math.hypot(sample.x - prev.x, sample.y - prev.y);
    const speed = moved / dt;
    const velocity = prev.velocity == null ? speed : prev.velocity + (speed - prev.velocity) * settle(dt, speed > prev.velocity ? 24 : 48);
    const own = stylusPressure(sample, prev.source === 'stylus');
    const source = prev.source === 'stylus' || own != null ? 'stylus' : 'speed';
    let want;
    if (source === 'stylus') want = own == null ? prev.pressure : own;
    else {
      const fast = clamp((velocity - 0.06) / 1.54, 0, 1);
      const floor = LEAST_PRESSURE + (0.35 - LEAST_PRESSURE) * clamp((width - 8) / 24, 0, 1);
      want = clamp(1 - Math.sqrt(fast), floor, 1);
    }
    const eased = clamp(prev.pressure + (want - prev.pressure) * settle(dt, source === 'stylus' ? 18 : want < prev.pressure ? 22 : 72), LEAST_PRESSURE, 1);
    const down = clamp(moved / 40, 0, 0.275);
    const up = Math.min(down, moved / Math.max(40, 4 * width));
    const pressure = source === 'speed' ? clamp(eased, prev.pressure - down, prev.pressure + up) : eased;
    return { x: sample.x, y: sample.y, time, velocity, pressure, source };
  }
  /* The width of a line `width` wide at point `p`: the full width at pressure 1, down to 42% of it at pressure 0. */
  const widthAt = (p, width) => (p.pressure == null ? width : width * (0.42 + 0.58 * Math.sin(clamp(p.pressure, 0, 1) * Math.PI / 2)));

  /* ---------- points ---------- */

  /* `p` held inside `box` ({ x, y, width, height }); as it is with no box. */
  function inside(p, box) {
    if (!box) return p;
    return { ...p, x: clamp(p.x, box.x, box.x + box.width), y: clamp(p.y, box.y, box.y + box.height) };
  }
  const isIn = (p, box) => !box || (p.x >= box.x && p.x <= box.x + box.width && p.y >= box.y && p.y <= box.y + box.height);
  /* The points split where a new piece starts (breakBefore). */
  function pieces(points) {
    const out = [];
    for (const p of points) {
      if (!out.length || p.breakBefore === true) out.push([p]);
      else out[out.length - 1].push(p);
    }
    return out;
  }
  const samePressure = (a, b) => (a.pressure == null ? 1 : a.pressure) === (b.pressure == null ? 1 : b.pressure);
  /* `b` lies on the segment from `a` to `c`, its pressure too. */
  function between(a, b, c) {
    const dx = c.x - a.x, dy = c.y - a.y, dp = (c.pressure == null ? 1 : c.pressure) - (a.pressure == null ? 1 : a.pressure);
    const bx = b.x - a.x, by = b.y - a.y, bp = (b.pressure == null ? 1 : b.pressure) - (a.pressure == null ? 1 : a.pressure);
    const most = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dp));
    if (most === 0) return bx === 0 && by === 0 && bp === 0;
    const t = most === Math.abs(dx) ? bx / dx : most === Math.abs(dy) ? by / dy : bp / dp;
    const eps = 16 * Number.EPSILON;
    return t >= 0 && t <= 1 && Math.abs(bx - t * dx) <= eps * Math.max(1, Math.abs(dx)) && Math.abs(by - t * dy) <= eps * Math.max(1, Math.abs(dy))
      && Math.abs(bp - t * dp) <= eps;
  }
  /* A line's points without those that add nothing: a point where the one before it is, with the same pressure, and a
     point on the straight run between its neighbours. A piece's first point stays. */
  function tidy(points) {
    const out = [];
    for (const p of points) {
      const last = out[out.length - 1];
      if (last && p.breakBefore !== true && last.x === p.x && last.y === p.y && samePressure(last, p)) continue;
      const before = out[out.length - 2];
      if (before && last && last.breakBefore !== true && p.breakBefore !== true && between(before, last, p)) out.pop();
      out.push(p);
    }
    return out;
  }

  /*
   * The points a line is drawn through, as Codex's engine draws a pen line: each point pulled towards the middle of its
   * neighbours by up to half the line's width, then a quadratic curve through the middles between them, cut into as
   * many short segments as its bend needs (at most 512). Kept per point list and width.
   */
  const drawn = new WeakMap();
  function pulled(points, i, width) {
    const p = points[i], a = points[i - 1], b = points[i + 1];
    if (!p || p.breakBefore === true || !a || !b || b.breakBefore === true) return p;
    const dx = (a.x - 2 * p.x + b.x) / 4, dy = (a.y - 2 * p.y + b.y) / 4;
    const len = Math.hypot(dx, dy);
    const k = len > width / 2 ? width / 2 / len : 1;
    return { ...p, x: p.x + dx * k, y: p.y + dy * k };
  }
  function middle(a, b) {
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (a.pressure != null || b.pressure != null) m.pressure = ((a.pressure == null ? 1 : a.pressure) + (b.pressure == null ? 1 : b.pressure)) / 2;
    return m;
  }
  function curveAt(points, i, width) {
    const p = pulled(points, i, width);
    if (!p) return [];
    const a = p.breakBefore === true ? null : pulled(points, i - 1, width);
    const nx = pulled(points, i + 1, width);
    const b = nx && nx.breakBefore === true ? null : nx;
    if (!a && !b) return [p];
    const from = a ? middle(a, p) : p;
    const to = b ? middle(p, b) : p;
    const hasP = from.pressure != null || p.pressure != null || to.pressure != null;
    const pf = from.pressure == null ? 1 : from.pressure, pp = p.pressure == null ? 1 : p.pressure, pt = to.pressure == null ? 1 : to.pressure;
    const bend = Math.hypot(from.x - 2 * p.x + to.x, from.y - 2 * p.y + to.y);
    const pBend = Math.abs(pf - 2 * pp + pt);
    const steps = between(from, p, to) ? 1 : Math.min(512, Math.max(1, Math.ceil(Math.sqrt(Math.max(bend / 0.1, pBend / 0.04)))));
    const out = a ? [] : [p];
    for (let s = 1; s < steps; s++) {
      const t = s / steps, u = (1 - t) ** 2, v = 2 * (1 - t) * t, w = t ** 2;
      out.push({ x: u * from.x + v * p.x + w * to.x, y: u * from.y + v * p.y + w * to.y, ...(hasP ? { pressure: u * pf + v * pp + w * pt } : {}) });
    }
    out.push(to);
    return out;
  }
  function smooth(points, width) {
    const kept = drawn.get(points);
    const last = points[points.length - 1];
    if (kept && kept.width === width && kept.count === points.length && kept.last === last) return kept.out;
    const out = [];
    for (let i = 0; i < points.length; i++) {
      const part = curveAt(points, i, width);
      if (points[i] && points[i].breakBefore === true && part.length) part[0] = { ...part[0], breakBefore: true };
      out.push(...part);
    }
    drawn.set(points, { width, count: points.length, last, out });
    return out;
  }

  /* ---------- bounds ---------- */

  function boxOfPoints(points, pad) {
    if (!points.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of points) {
      const r = typeof pad === 'function' ? pad(p) : pad;
      x0 = Math.min(x0, p.x - r); y0 = Math.min(y0, p.y - r); x1 = Math.max(x1, p.x + r); y1 = Math.max(y1, p.y + r);
    }
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }
  function polygonsBox(polygons) {
    const pts = [];
    for (const poly of polygons || []) for (const [x, y] of (poly && poly[0]) || []) pts.push({ x, y });
    return boxOfPoints(pts, 0);
  }
  /* What object `o` covers, its line's width taken in; null for one that draws nothing. A pen line's is the box of the
     points it is drawn through (smooth) and their widths, a shape's its outline's box and half its line's width round
     it, an arrow's its line's and its head's, a text's its box. It is the box a picked object's handles are on. */
  function bounds(o) {
    if (!o) return null;
    if (o.kind === 'stroke') return boxOfPoints(smooth(o.points || [], o.style.width), (p) => widthAt(p, o.style.width) / 2);
    if (o.kind === 'ink') return o.bounds || polygonsBox(o.polygons);
    if (o.kind === 'line') return boxOfPoints([o.from, o.to], o.style.width / 2);
    if (o.kind === 'arrow') {
      const h = arrowHead(o);
      return union(boxOfPoints([o.from, h.base], o.style.width / 2), boxOfPoints([o.to, h.left, h.right], 0));
    }
    if (isBoxed(o.kind)) {
      const pts = o.kind === 'rectangle' || o.kind === 'ellipse' ? null : shapePoints(o.kind, o.bounds, o);
      return grow((pts && boxOfPoints(pts, 0)) || norm(o.bounds), o.style.width / 2);
    }
    if (o.kind === 'text') return norm(o.bounds);
    return null;
  }
  function union(a, b) {
    if (!a) return b;
    if (!b) return a;
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
  }
  const meets = (a, b) => !!a && !!b && a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;
  /* What the whole document covers, null when it draws nothing. */
  function documentBounds(doc) {
    let box = null;
    for (const o of (doc && doc.objects) || []) box = union(box, bounds(o));
    return box;
  }

  /* Whether two documents hold the same drawing: the same objects, or objects of the same content. */
  function same(a, b) {
    if (a === b) return true;
    if (!a || !b || a.objects.length !== b.objects.length) return false;
    return a.objects.every((o, i) => o === b.objects[i] || JSON.stringify(o) === JSON.stringify(b.objects[i]));
  }

  /* A finished pen line, as it is kept: its points tidied, and a line of a single point from a mouse or a finger at
     pressure 1, a round dot of the full width. */
  function finishStroke({ id, points, style, speed }) {
    let pts = tidy(points);
    if (pts.length === 1 && speed) pts = [{ ...pts[0], pressure: 1 }];
    return Object.freeze({ id: id || newId(), kind: 'stroke', points: Object.freeze(pts.map(Object.freeze)), style: Object.freeze({ color: style.color, width: style.width }) });
  }

  /* ---------- shapes ---------- */

  /* A box with its width and height made positive, the corner it is measured from moved to match. */
  const norm = (b) => ({ x: Math.min(b.x, b.x + b.width), y: Math.min(b.y, b.y + b.height), width: Math.abs(b.width), height: Math.abs(b.height) });
  /* A box made `r` larger on every side. */
  const grow = (b, r) => { const n = norm(b), k = Number.isFinite(r) ? Math.max(r, 0) : 0; return { x: n.x - k, y: n.y - k, width: n.width + 2 * k, height: n.height + 2 * k }; };
  /* A box made `w` smaller in each direction, half on each side, as far as it goes: where a line `w` wide can be drawn
     inside it without its edge leaving it. */
  function inset(b, w) {
    if (!b) return null;
    const n = norm(b), h = w / 2;
    return { x: n.x + Math.min(h, n.width / 2), y: n.y + Math.min(h, n.height / 2), width: Math.max(0, n.width - w), height: Math.max(0, n.height - w) };
  }
  /* The star's ten corners in a box of 1 by 1, from its top, every other one 0.45 of the way in. */
  const STAR = Object.freeze(Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 === 0 ? 1 : 0.45;
    return Object.freeze({ x: 0.5 + 0.5 * Math.cos(a) * r, y: 0.5 + 0.5 * Math.sin(a) * r });
  }));
  /* The heart's outline in a box of 1 by 1, as Codex's Sketch draws it: from its point at the bottom up its left side, over
     its two lobes and down its right side, each curve cut into 16 straight steps. */
  const HEART = (() => {
    const start = { x: 12, y: 20.25 };
    const parts = [{ to: { x: 4.73, y: 13.5 } },
      { c1: { x: 1.5, y: 10.5 }, c2: { x: 3.65, y: 5.25 }, to: { x: 7.5, y: 5.25 } },
      { c1: { x: 9.55, y: 5.25 }, c2: { x: 11.04, y: 6.32 }, to: { x: 12, y: 7.75 } },
      { c1: { x: 12.96, y: 6.32 }, c2: { x: 14.45, y: 5.25 }, to: { x: 16.5, y: 5.25 } },
      { c1: { x: 20.35, y: 5.25 }, c2: { x: 22.5, y: 10.5 }, to: { x: 19.27, y: 13.5 } }];
    const pts = [start];
    let at = start;
    for (const part of parts) {
      if (!part.c1) { pts.push(part.to); at = part.to; continue; }
      for (let i = 1; i <= 16; i++) {
        const t = i / 16, u = 1 - t, a = u ** 3, b = 3 * u * u * t, c = 3 * u * t * t, d = t ** 3;
        pts.push({ x: at.x * a + part.c1.x * b + part.c2.x * c + part.to.x * d, y: at.y * a + part.c1.y * b + part.c2.y * c + part.to.y * d });
      }
      at = part.to;
    }
    const box = boxOfPoints(pts, 0);
    return Object.freeze(pts.map((p) => Object.freeze({ x: (p.x - box.x) / box.width, y: (p.y - box.y) / box.height })));
  })();
  /* The corners of a triangle, a diamond, a star or a heart drawn in `b`, in order round it, turned over side to side or
     top to bottom where shape `o` was resized past its other side (flipX, flipY). */
  function shapePoints(kind, b, o = null) {
    const pts = cornersOf(kind, b);
    if (!pts || !o || (o.flipX !== true && o.flipY !== true)) return pts;
    return pts.map((p) => ({ x: o.flipX === true ? 2 * b.x + b.width - p.x : p.x, y: o.flipY === true ? 2 * b.y + b.height - p.y : p.y }));
  }
  function cornersOf(kind, b) {
    const x0 = b.x, y0 = b.y, x1 = b.x + b.width, y1 = b.y + b.height, cx = x0 + b.width / 2, cy = y0 + b.height / 2;
    const unit = (pts) => pts.map((p) => ({ x: x0 + p.x * b.width, y: y0 + p.y * b.height }));
    if (kind === 'triangle') return [{ x: cx, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
    if (kind === 'diamond') return [{ x: cx, y: y0 }, { x: x1, y: cy }, { x: cx, y: y1 }, { x: x0, y: cy }];
    if (kind === 'star') return unit(STAR);
    if (kind === 'heart') return unit(HEART);
    return null;
  }
  /* The bounds a shape of `kind` is drawn in so that its outline fills box `drag`: the star's outline does not reach
     the bottom and the sides of its own bounds, so they are made larger than the box dragged. `o` is turned over as the
     shape is (shapePoints). */
  function boxFor(kind, drag, o = null) {
    const own = kind === 'rectangle' || kind === 'ellipse' ? null : boxOfPoints(shapePoints(kind, { x: 0, y: 0, width: 1, height: 1 }, o) || [], 0);
    if (!own || !(own.width > 0) || !(own.height > 0)) return norm(drag);
    const sx = drag.width / own.width, sy = drag.height / own.height;
    return norm({ x: drag.x - own.x * sx, y: drag.y - own.y * sy, width: sx, height: sy });
  }
  /* How far from `t` there is to go in direction `dir` before leaving [lo, hi]. */
  const room = (t, dir, lo, hi) => Math.max(dir >= 0 ? hi - t : t - lo, 0);
  /*
   * Where a shape dragged from `a` to `b` ends with Shift held, as Codex's Sketch keeps it: a shape in a box is a square
   * (so a circle for the ellipse) as large as the longer way dragged, a line or an arrow is turned to the nearest of the
   * eight directions every 45 degrees and keeps its length; both stop at the edge of `within` where it is given.
   */
  function constrain(a, b, kind, within) {
    const dx = b.x - a.x, dy = b.y - a.y, box = within ? norm(within) : null;
    if (isBoxed(kind)) {
      const sx = Math.sign(dx || 1), sy = Math.sign(dy || 1);
      let side = Math.max(Math.abs(dx), Math.abs(dy));
      if (box) side = Math.min(side, room(a.x, sx, box.x, box.x + box.width), room(a.y, sy, box.y, box.y + box.height));
      return { x: a.x + sx * side, y: a.y + sy * side };
    }
    const turn = Math.PI / 4 * Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
    const c = Math.cos(turn), s = Math.sin(turn);
    let len = Math.hypot(dx, dy);
    if (box) {
      const lim = [];
      if (Math.abs(c) > Number.EPSILON) lim.push(room(a.x, c, box.x, box.x + box.width) / Math.abs(c));
      if (Math.abs(s) > Number.EPSILON) lim.push(room(a.y, s, box.y, box.y + box.height) / Math.abs(s));
      len = Math.min(len, lim.length ? Math.min(...lim) : 0);
    }
    return { x: a.x + c * len, y: a.y + s * len };
  }
  /* An arrow's head, as Codex's Sketch draws it: its two back corners 30 degrees either side of the line, three times
     the line's width back from the point (12 at the least, and no more than 0.6 of the arrow's length), and `base`, the
     middle between them, where the line itself stops. */
  function arrowHead(o) {
    const a = Math.atan2(o.to.y - o.from.y, o.to.x - o.from.x), len = dist(o.from, o.to);
    const r = Math.min(Math.max(3 * Math.max(o.style.width, 0), 12), 0.6 * len), w = Math.PI / 6;
    const left = { x: o.to.x - Math.cos(a - w) * r, y: o.to.y - Math.sin(a - w) * r };
    const right = { x: o.to.x - Math.cos(a + w) * r, y: o.to.y - Math.sin(a + w) * r };
    return { left, right, base: { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 } };
  }
  /* An arrow in `surface`: its point moved back along it until the whole arrow, its head too, fits, then the arrow moved
     to lie inside; null where a line that wide does not fit at all. */
  function fitArrow(o, surface) {
    if (!surface) return o;
    const n = norm(surface);
    if (o.style.width > n.width || o.style.width > n.height) return null;
    let b = bounds(o);
    let out = o;
    if (b.width > n.width || b.height > n.height) {
      out = { ...o, to: { ...o.from } };
      b = bounds(out) || b;
      let lo = 0, hi = 1;
      for (let i = 0; i < 16; i++) {
        const t = (lo + hi) / 2;
        const tried = { ...o, to: { x: o.from.x + (o.to.x - o.from.x) * t, y: o.from.y + (o.to.y - o.from.y) * t } };
        const tb = bounds(tried);
        if (tb.width <= n.width && tb.height <= n.height) { lo = t; out = tried; b = tb; } else hi = t;
      }
    }
    const mx = clamp(b.x, n.x, n.x + n.width - b.width) - b.x, my = clamp(b.y, n.y, n.y + n.height - b.height) - b.y;
    if (!mx && !my) return out;
    return { ...out, from: { x: out.from.x + mx, y: out.from.y + my }, to: { x: out.to.x + mx, y: out.to.y + my } };
  }
  /*
   * The shape a drag makes, as Codex's Sketch makes it while it is dragged: `start` where it went down, `current` where
   * the pointer is, Shift held or not (constrain), `surface` the canvas, which the shape and its line stay inside. A
   * shape whose line is wider than the canvas is none (null). `kind`, or the editor's `tool`, is which shape.
   */
  function shapeFrom({ id, kind: named, tool, start, current, shift = false, style }, surface = null) {
    const kind = named || tool;
    if (surface) { const n = norm(surface); if (style.width > n.width || style.width > n.height) return null; }
    const inner = inset(surface, style.width);
    const a = inside(start, inner);
    if (kind === 'arrow') {
      const e = inside({ x: current.x + (a.x - start.x), y: current.y + (a.y - start.y) }, surface);
      const to = shift ? constrain(a, e, 'arrow', surface) : e;
      return fitArrow({ id, kind, from: { x: a.x, y: a.y }, to: { x: to.x, y: to.y }, style }, surface);
    }
    const b = inside(current, inner);
    const e = shift ? constrain(a, b, kind, inner) : b;
    if (kind === 'line') return { id, kind, from: { x: a.x, y: a.y }, to: { x: e.x, y: e.y }, style };
    return { id, kind, bounds: boxFor(kind, norm({ x: a.x, y: a.y, width: e.x - a.x, height: e.y - a.y })), style };
  }
  /* Whether shape `o` is too small to keep, `least` across on the screen in its units: a line or an arrow shorter, a
     shape in a box narrower or lower. */
  function tooSmall(o, least = LEAST_SHAPE) {
    if (o.kind === 'line' || o.kind === 'arrow') return dist(o.from, o.to) < least;
    return !(o.bounds.width >= least && o.bounds.height >= least);
  }
  /* A finished shape, as it is kept. */
  function finishShape(o) {
    const style = Object.freeze({ color: o.style.color, width: o.style.width });
    if (o.kind === 'line' || o.kind === 'arrow') return Object.freeze({ id: o.id || newId(), kind: o.kind, from: Object.freeze({ x: o.from.x, y: o.from.y }), to: Object.freeze({ x: o.to.x, y: o.to.y }), style });
    return Object.freeze({ id: o.id || newId(), kind: o.kind, bounds: Object.freeze(norm(o.bounds)), style });
  }
  /* ---------- picking, moving and resizing an object ---------- */

  /* The distance from `p` to the segment from `a` to `b`. */
  function toSegment(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    if (dx === 0 && dy === 0) return dist(p, a);
    const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy), 0, 1);
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  }
  /* Whether `p` is within `r` of the line through `points`, piece by piece; a piece of one point is a disc. */
  function nearLine(points, p, r) {
    for (const piece of pieces(points)) {
      if (piece.length === 1) { if (dist(piece[0], p) <= r) return true; continue; }
      for (let i = 1; i < piece.length; i++) if (toSegment(p, piece[i - 1], piece[i]) <= r) return true;
    }
    return false;
  }
  /* Whether `p` is inside ring `ring` ([[x, y], …]), even-odd. */
  function inRing(p, ring) {
    let inner = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > p.y) !== (yj > p.y) && p.x < (xj - xi) * (p.y - yi) / (yj - yi) + xi) inner = !inner;
    }
    return inner;
  }
  const side = (a, b, c) => (a.x - c.x) * (b.y - c.y) - (b.x - c.x) * (a.y - c.y);
  /* Whether `p` is inside the triangle a, b, c (not one of no area). */
  function inTriangle(p, a, b, c) {
    if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) === 0) return false;
    const r = side(p, a, b), s = side(p, b, c), t = side(p, c, a);
    return !((r < 0 || s < 0 || t < 0) && (r > 0 || s > 0 || t > 0));
  }
  /* How far `p` is from the outline of the ellipse round (cx, cy) of radii rx, ry: its nearest point found by the angle,
     as Codex's Sketch finds it. */
  function toEllipse(p, cx, cy, rx, ry) {
    const x = Math.abs(p.x - cx), y = Math.abs(p.y - cy);
    const sq = (a) => (rx * Math.cos(a) - x) ** 2 + (ry * Math.sin(a) - y) ** 2;
    let lo = 0, hi = Math.PI / 2;
    for (let i = 0; i < 32; i++) { const third = (hi - lo) / 3; if (sq(lo + third) <= sq(hi - third)) hi -= third; else lo += third; }
    return Math.sqrt(sq((lo + hi) / 2));
  }
  /*
   * Whether `p` is on object `o` within `tol`, as Codex's Sketch picks an object: a pen line, a line or an outline within
   * half its width, an arrow's line or inside its head, an ink inside it or at its edge, words inside their box (the
   * editor looks at where their letters are too, sketch-text.js onWords).
   */
  function hits(o, p, tol = 0) {
    const t = Math.max(Number.isFinite(tol) ? tol : 0, 0), b = bounds(o);
    if (!b || !isIn(p, grow(b, t))) return false;
    const r = (o.style && Number.isFinite(o.style.width) ? o.style.width / 2 : 0) + t;
    if (o.kind === 'ink') {
      return o.polygons.some((poly) => (poly[0] && inRing(p, poly[0]) && !poly.slice(1).some((h) => inRing(p, h)))
        || poly.some((ring) => ring.some((pt, i) => i > 0 && toSegment(p, { x: ring[i - 1][0], y: ring[i - 1][1] }, { x: pt[0], y: pt[1] }) <= t + 1e-9)));
    }
    if (o.kind === 'stroke') return nearLine(smooth(o.points, o.style.width), p, r);
    if (o.kind === 'line') return toSegment(p, o.from, o.to) <= r;
    if (o.kind === 'arrow') {
      const h = arrowHead(o);
      return toSegment(p, o.from, h.base) <= r || inTriangle(p, o.to, h.left, h.right);
    }
    if (o.kind === 'text') return isIn(p, grow(o.bounds, t));
    const v = norm(o.bounds);
    if (o.kind === 'rectangle') return !isIn(p, v) || Math.min(p.x - v.x, v.x + v.width - p.x, p.y - v.y, v.y + v.height - p.y) <= r;
    if (o.kind === 'ellipse') {
      const rx = v.width / 2, ry = v.height / 2;
      if (rx === 0 || ry === 0) return toSegment(p, { x: v.x, y: v.y }, { x: v.x + v.width, y: v.y + v.height }) <= r;
      return toEllipse(p, v.x + rx, v.y + ry, rx, ry) <= r;
    }
    const pts = shapePoints(o.kind, v, o) || [];
    return nearLine(pts, p, r) || (pts.length > 1 && toSegment(p, pts[pts.length - 1], pts[0]) <= r);
  }

  /* Whether box `inner` lies inside box `outer`. */
  function contains(outer, inner) {
    const a = norm(outer), b = norm(inner);
    return b.x >= a.x && b.y >= a.y && b.x + b.width <= a.x + a.width && b.y + b.height <= a.y + a.height;
  }
  /*
   * The handles of a picked object, as Codex's Sketch puts them: a line's and an arrow's two ends ('start', 'end'),
   * else the corners and the middles of the sides of its box (bounds), nw, n, ne, e, se, s, sw, w; the middle of a side
   * is left out where the box is no longer than `spacing` along it, so that a small object keeps its corners apart.
   */
  function handles(o, spacing = 0) {
    if (!o) return [];
    if (o.kind === 'line' || o.kind === 'arrow') return [{ handle: 'start', point: o.from }, { handle: 'end', point: o.to }];
    const b = bounds(o);
    if (!b) return [];
    const x0 = b.x, y0 = b.y, x1 = b.x + b.width, y1 = b.y + b.height, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    const c = Math.max(Number.isFinite(spacing) ? spacing : 0, 0);
    return [{ handle: 'nw', point: { x: x0, y: y0 } }, { handle: 'n', point: { x: mx, y: y0 } }, { handle: 'ne', point: { x: x1, y: y0 } },
      { handle: 'e', point: { x: x1, y: my } }, { handle: 'se', point: { x: x1, y: y1 } }, { handle: 's', point: { x: mx, y: y1 } },
      { handle: 'sw', point: { x: x0, y: y1 } }, { handle: 'w', point: { x: x0, y: my } }]
      .filter(({ handle: h }) => c === 0 || (h === 'n' || h === 's' ? b.width > c : h !== 'e' && h !== 'w' ? true : b.height > c));
  }
  /* The handle of `o` nearest `p` within `tol`, or null. */
  function handleAt(o, p, tol, spacing = 0) {
    let best = null, near = Math.max(tol, 0);
    for (const h of handles(o, spacing)) { const d = dist(h.point, p); if (d <= near && (best == null || d < near)) { best = h.handle; near = d; } }
    return best;
  }
  /* Where handle `h` of `o` is. */
  const handlePoint = (o, h) => { const got = handles(o).find((x) => x.handle === h); return got ? got.point : null; };
  /* Which handle `h` has become once a resize has turned the box over (a box of negative width or height). */
  function turned(h, box) {
    if (!box || h === 'start' || h === 'end') return h;
    const n = h.includes('n') !== (box.height < 0), w = h.includes('w') !== (box.width < 0);
    if (h.length === 2) return n ? (w ? 'nw' : 'ne') : (w ? 'sw' : 'se');
    return h === 'n' || h === 's' ? (n ? 'n' : 's') : (w ? 'w' : 'e');
  }

  /* `o` moved by `d` ({ x, y }). */
  function moved(o, d) {
    if (!d || (!d.x && !d.y)) return o;
    const by = (p) => ({ ...p, x: p.x + d.x, y: p.y + d.y });
    if (o.kind === 'stroke') return { ...o, points: o.points.map(by) };
    if (o.kind === 'line' || o.kind === 'arrow') return { ...o, from: by(o.from), to: by(o.to) };
    const b = { ...o.bounds, x: o.bounds.x + d.x, y: o.bounds.y + d.y };
    if (o.kind === 'ink') return { ...o, bounds: b, polygons: o.polygons.map((poly) => poly.map((ring) => ring.map(([x, y]) => [x + d.x, y + d.y]))) };
    return { ...o, bounds: b };
  }
  /* Move `d` of `o` made as much smaller as keeps it inside `surface`, as Codex's Sketch keeps an object it moves: one
     larger than the canvas way covers it that way; one already partly off the canvas is not pulled back. */
  function keptIn(o, d, surface) {
    const r = surface ? bounds(o) : null;
    if (!r) return d;
    const a = norm(surface);
    const axis = (t, at, len, from, room) => {
      const end = at + len, edge = from + room;
      return clamp(t, len <= room ? Math.min(from - at, 0) : edge - end, len <= room ? Math.max(edge - end, 0) : from - at);
    };
    return { x: axis(d.x, r.x, r.width, a.x, a.width), y: axis(d.y, r.y, r.height, a.y, a.height) };
  }
  /* Where a copy of `o` pasted goes from it, `d` ({ x, y }, 12 screen pixels each way): that way, else back the other
     way, else not at all, on each axis, whichever keeps it inside `surface`. */
  function pasteShift(o, d, surface) {
    const r = surface ? bounds(o) : null;
    if (!r) return d;
    const s = norm(surface);
    const axis = (at, len, from, room, by) => { const ok = (v) => at + v >= from && at + len + v <= from + room; return ok(by) ? by : ok(-by) ? -by : 0; };
    return { x: axis(r.x, r.width, s.x, s.width, d.x), y: axis(r.y, r.height, s.y, s.height, d.y) };
  }

  /* A pen line of one point, which is a dot: its size is what a resize changes. */
  const isDot = (o) => o.kind === 'stroke' && !(o.resizeBasis && (o.resizeBasis.x != null || o.resizeBasis.y != null))
    && o.points.length > 0 && o.points.every((p) => p.x === o.points[0].x && p.y === o.points[0].y);
  /* The box a resize scales: a pen line's points' (a dot's bounds), a line's or an arrow's two ends', an ink's, a
     rectangle's or an ellipse's bounds, the other shapes' corners'. */
  function geomBox(o) {
    if (o.kind === 'stroke') return isDot(o) ? bounds(o) : boxOfPoints(o.points, 0);
    if (o.kind === 'line' || o.kind === 'arrow') return boxOfPoints([o.from, o.to], 0);
    if (o.kind === 'ink' || o.kind === 'rectangle' || o.kind === 'ellipse') return norm(o.bounds);
    if (isBoxed(o.kind)) return boxOfPoints(shapePoints(o.kind, o.bounds, o), 0);
    return null;
  }
  /*
   * Box `t` with handle `h` dragged to `p`, as Codex's Sketch scales one: a corner keeps the box's shape, `p` taken along
   * its diagonal, and a side moves that side alone; past the other side the box turns over (a negative width or height).
   * `within` holds the moved corner or side.
   */
  function scaleBox(t, h, p, within = null) {
    const w = h.includes('w'), n = h.includes('n');
    const ax = t.x + (w ? t.width : 0), ay = t.y + (n ? t.height : 0);
    const l = inside(p, within);
    if (h.length !== 2 || t.width === 0 || t.height === 0) {
      const x = w ? l.x : t.x, y = n ? l.y : t.y;
      return { x, y, width: (h.includes('e') ? l.x : t.x + t.width) - x, height: (h.includes('s') ? l.y : t.y + t.height) - y };
    }
    const u = w ? ax - p.x : p.x - ax, v = n ? ay - p.y : p.y - ay;
    let c = (u * t.width + v * t.height) / (t.width ** 2 + t.height ** 2);
    if (within) {
      const fx = w !== c < 0, fy = n !== c < 0;
      const lx = fx ? ax - within.x : within.x + within.width - ax, ly = fy ? ay - within.y : within.y + within.height - ay;
      c = Math.sign(c) * Math.min(Math.abs(c), lx / t.width, ly / t.height);
    }
    const dx = t.width * c, dy = t.height * c;
    return { x: w ? ax - dx : ax, y: n ? ay - dy : ay, width: dx, height: dy };
  }
  /* The box `o` is scaled to (geomBox's) with handle `h`, which is on its bounds, dragged to `p`; a dot stays round. */
  function resizeBox(o, h, p, within = null) {
    const r = geomBox(o), s = bounds(o);
    if (!r || !s) return null;
    if (isDot(o)) {
      const t = scaleBox(s, h, p, null), across = h === 'e' || h === 'w', down = h === 'n' || h === 's';
      const l = down ? t.height : t.width, u = Math.max(Math.min(s.width, 1), Math.abs(l)), k = l < 0 ? -u : u;
      return { x: down ? s.x + (s.width - u) / 2 : h.includes('w') ? s.x + s.width - k : s.x,
        y: across ? s.y + (s.height - u) / 2 : h.includes('n') ? s.y + s.height - k : s.y, width: down ? u : k, height: across ? u : k };
    }
    const at = { x: p.x + r.x - s.x + (h.includes('w') ? 0 : r.width - s.width), y: p.y + r.y - s.y + (h.includes('n') ? 0 : r.height - s.height) };
    return scaleBox(r, h, at, o.kind === 'ink' ? within : o.kind === 'stroke' || !within ? null : inset(within, o.style.width));
  }
  /* A pen line scaled from box `was` to `r`: its points move, its width stays; a dot is made larger. A line made flat
     one way keeps where its points were along that way (resizeBasis), so that it can be made wide again. */
  function resizeStroke(o, was, r) {
    if (isDot(o)) {
      return { ...o, style: { ...o.style, width: o.style.width * Math.abs(r.width) / was.width },
        points: o.points.map((p) => ({ ...p, x: r.x + r.width / 2, y: r.y + r.height / 2 })) };
    }
    const basis = o.resizeBasis || {};
    const canX = was.width > 0 || basis.x != null, canY = was.height > 0 || basis.y != null;
    const sx = canX && (r.x !== was.x || r.width !== was.width), sy = canY && (r.y !== was.y || r.height !== was.height);
    if (!sx && !sy) return o;
    const at = (axis, p, i) => (axis === 'x'
      ? (was.width === 0 ? (basis.x && basis.x[i] != null ? basis.x[i] : 0) : (p.x - was.x) / was.width)
      : (was.height === 0 ? (basis.y && basis.y[i] != null ? basis.y[i] : 0) : (p.y - was.y) / was.height));
    const fx = o.points.map((p, i) => at('x', p, i)), fy = o.points.map((p, i) => at('y', p, i));
    const bx = r.width === 0 && canX ? fx : undefined, by = r.height === 0 && canY ? fy : undefined;
    const out = { ...o, points: o.points.map((p, i) => ({ ...p, x: sx ? r.x + r.width * fx[i] : p.x, y: sy ? r.y + r.height * fy[i] : p.y })) };
    if (bx || by) out.resizeBasis = { x: bx, y: by }; else delete out.resizeBasis;
    return out;
  }
  /* An ink scaled from box `was` to `r`, turned over where `r` is. */
  function resizeInk(o, was, r) {
    const kx = was.width > 0 ? r.width / was.width : 0, ky = was.height > 0 ? r.height / was.height : 0;
    return { ...o, bounds: norm(r), polygons: o.polygons.map((poly) => poly.map((ring) => ring.map(([x, y]) => [r.x + (x - was.x) * kx, r.y + (y - was.y) * ky]))) };
  }
  /*
   * `o` (not words: sketch-text.js resize) with handle `h` dragged to `p`, as Codex's Sketch resizes an object: a line's
   * or an arrow's end moves, held in the canvas with its width; a pen line's points or an ink are scaled; a shape's box is
   * scaled and the shape turned over where it is dragged past its other side. All of it stays inside `surface` and where
   * `o` already was: past that, as far towards `p` as keeps it there.
   */
  function resized(o, h, p, surface = null) {
    const q = bounds(o);
    if (!q) return o;
    const within = surface ? union(norm(surface), q) : null;
    const two = o.kind === 'line' || o.kind === 'arrow';
    const apply = (pt) => {
      if (two) {
        if (h !== 'start' && h !== 'end') return o;
        const key = h === 'start' ? 'from' : 'to';
        const at = inside(pt, within ? inset(within, o.kind === 'arrow' && h === 'end' ? 0 : o.style.width) : null);
        return at.x === o[key].x && at.y === o[key].y ? o : { ...o, [key]: { x: at.x, y: at.y } };
      }
      if (h === 'start' || h === 'end') return o;
      const was = geomBox(o), r = resizeBox(o, h, pt, within);
      if (!was || !r || (r.x === was.x && r.y === was.y && r.width === was.width && r.height === was.height)) return o;
      if (o.kind === 'stroke') return resizeStroke(o, was, r);
      if (o.kind === 'ink') return resizeInk(o, was, r);
      const next = { ...o };
      delete next.flipX;
      delete next.flipY;
      if ((o.flipX === true) !== (r.width < 0)) next.flipX = true;
      if ((o.flipY === true) !== (r.height < 0)) next.flipY = true;
      next.bounds = boxFor(o.kind, norm(r), next);
      return next;
    };
    const fits = (x) => { const b = within ? bounds(x) : null; return !b || contains(within, b); };
    const first = apply(p);
    if (fits(first)) return first;
    const from = two ? (h === 'start' ? o.from : o.to) : { x: q.x + (h.includes('w') ? 0 : q.width), y: q.y + (h.includes('n') ? 0 : q.height) };
    let best = o, lo = 0, hi = 1;
    for (let i = 0; i < 24; i++) {
      const t = (lo + hi) / 2;
      const got = apply({ x: from.x + (p.x - from.x) * t, y: from.y + (p.y - from.y) * t });
      if (fits(got)) { lo = t; best = got; } else hi = t;
    }
    return best;
  }
  /* The handle `h` of `o` has turned into, dragged to `p`: what the pointer looks like while it drags. */
  const resizedHandle = (o, h, p) => turned(h, o.kind === 'line' || o.kind === 'arrow' ? null : resizeBox(o, h, p));

  /* Whether `p` is inside text object `o`'s box. */
  const onText = (o, p) => !!o && o.kind === 'text' && isIn(p, norm(o.bounds));

  return { PEN, ERASER, START_PRESSURE, LEAST_PRESSURE, MIN_STEP, SHAPES, BOXED, LEAST_SHAPE, STAR, HEART, clamp, dist, newId, empty, withObjects, stylusPressure,
    startPressure, nextPressure, widthAt, inside, isIn, pieces, tidy, smooth, bounds, union, meets, documentBounds, polygonsBox, same, finishStroke,
    isShape, isBoxed, norm, grow, inset, shapePoints, boxFor, constrain, arrowHead, fitArrow, shapeFrom, tooSmall, finishShape, onText,
    toSegment, inRing, hits, contains, handles, handleAt, handlePoint, turned, moved, keptIn, pasteShift, isDot, geomBox, scaleBox, resizeBox, resized,
    resizedHandle };
}));
