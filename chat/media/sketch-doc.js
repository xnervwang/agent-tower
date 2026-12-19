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
 *           What the eraser left of a line: filled polygons, the first ring of each its edge and the others its holes.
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
  /* What object `o` covers, its line's width taken in; null for one that draws nothing. */
  function bounds(o) {
    if (!o) return null;
    if (o.kind === 'stroke') return boxOfPoints(o.points || [], (p) => widthAt(p, o.style.width) / 2);
    if (o.kind === 'ink') return o.bounds || polygonsBox(o.polygons);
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

  return { PEN, ERASER, START_PRESSURE, LEAST_PRESSURE, MIN_STEP, clamp, dist, newId, empty, withObjects, stylusPressure, startPressure, nextPressure, widthAt,
    inside, isIn, pieces, tidy, smooth, bounds, union, meets, documentBounds, polygonsBox, same, finishStroke };
}));
