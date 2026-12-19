// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Sketch editor's eraser does to the drawing, as Codex's Sketch erases: the lines and the shapes it passes
 * over are cut, not wiped as pixels; words are taken away whole, not cut (sketch-text.js erasedBy, which the editor
 * asks for them). Each object it touches is made into its filled outline, the
 * eraser's path is taken out of that outline, and each piece left is an object of its own (an `ink` of
 * media/sketch-doc.js), so a line erased through its middle is two lines. polygon-clipping
 * (node_modules/polygon-clipping, packed with the page) does the cutting; its difference gives each piece as a polygon
 * of its own. A line's outline is the round-ended band its points are drawn as, each of its segments the outline of the
 * two discs at its ends, the curves cut into short straight steps. A shape's is the band its outline is drawn as, round
 * at its corners as it is drawn: a rectangle's four sides, an ellipse cut into at least 32 straight steps, the corners
 * of the others in turn, and an arrow's line with its solid head.
 *
 *   outline(o)                       an object's area as polygon-clipping's polygons: [[[x, y], …], …]
 *   eraserArea(points, width)        the area the eraser's path covers
 *   eraseOne(o, area, areaBox)       the objects left of `o`: null when the eraser missed it, [] when nothing is left
 */
(function (root, factory) {
  const doc = typeof module === 'object' && module.exports ? require('./sketch-doc.js') : root.ChatSketchDoc;
  const clip = () => (typeof module === 'object' && module.exports ? require('polygon-clipping') : root.polygonClipping);
  const api = factory(doc, clip);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatSketchErase = api;
}(typeof self !== 'undefined' ? self : this, (D, clip) => {
  /* A disc of radius r is cut into this many straight steps per half circle: enough that no step is more than about a
     pixel and a half long, at least 8. */
  const steps = (r) => Math.max(8, Math.min(32, Math.ceil(r * Math.PI / 1.5)));

  /* The points of the half circle round `c` of radius `r` from angle `from`, both ends taken. */
  function half(c, r, from) {
    const n = steps(r);
    const out = [];
    for (let i = 0; i <= n; i++) {
      const a = from + (i / n) * Math.PI;
      out.push([c.x + r * Math.cos(a), c.y + r * Math.sin(a)]);
    }
    return out;
  }
  /* The points round a disc at `c` of radius `r`. */
  const ring = (c, r) => [...half(c, r, 0), ...half(c, r, Math.PI)];
  /* The points round a segment's band from `a` to `b`: the half circle ahead of `b` and the one behind `a`, so that the
     band's sides lie at the full half widths. */
  function capsule(a, b, ra, rb) {
    const t = Math.atan2(b.y - a.y, b.x - a.x);
    return [...half(b, rb, t - Math.PI / 2), ...half(a, ra, t + Math.PI / 2)];
  }
  /* The convex hull of `pts`, counter-clockwise, closed (its first point again at its end), as polygon-clipping takes a
     ring. */
  function hull(pts) {
    const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (p.length < 3) return null;
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [];
    for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
    const upper = [];
    for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
    const h = lower.slice(0, -1).concat(upper.slice(0, -1));
    if (h.length < 3) return null;
    return [...h, h[0]];
  }
  /* The area a band of points covers, `radius(p)` its half width at each: one polygon per segment, the hull of the discs
     at its two ends, and one disc for a piece of a single point; joined. */
  function band(points, radius) {
    const polys = [];
    for (const piece of D.pieces(points)) {
      if (piece.length === 1) { const h = hull(ring(piece[0], radius(piece[0]))); if (h) polys.push([h]); continue; }
      for (let i = 1; i < piece.length; i++) {
        const a = piece[i - 1], b = piece[i];
        if (a.x === b.x && a.y === b.y && radius(a) === radius(b)) continue;
        const h = hull(capsule(a, b, radius(a), radius(b)));
        if (h) polys.push([h]);
      }
    }
    if (!polys.length) return [];
    return polys.length === 1 ? [polys[0]] : clip().union(...polys);
  }
  /* The points round a shape's outline, its first again at its end: an ellipse in as many steps as keep each about 4
     long, 32 at the least. */
  function loop(o) {
    const b = D.norm(o.bounds);
    let pts;
    if (o.kind === 'rectangle') pts = [{ x: b.x, y: b.y }, { x: b.x + b.width, y: b.y }, { x: b.x + b.width, y: b.y + b.height }, { x: b.x, y: b.y + b.height }];
    else if (o.kind === 'ellipse') {
      const rx = b.width / 2, ry = b.height / 2;
      const n = Math.max(32, Math.ceil(Math.PI * (rx + ry) / 2));
      pts = Array.from({ length: n }, (_, i) => ({ x: b.x + rx + rx * Math.cos(2 * Math.PI * i / n), y: b.y + ry + ry * Math.sin(2 * Math.PI * i / n) }));
    } else pts = D.shapePoints(o.kind, b, o) || [];
    return pts.length ? [...pts, pts[0]] : pts;
  }
  /* An object's area: a line's band as it is drawn (its smoothed points, sketch-doc.js smooth), a shape's outline's band,
     an ink's own polygons; nothing for words. */
  function outline(o) {
    if (!o) return [];
    if (o.kind === 'ink') return o.polygons;
    if (o.kind === 'stroke') return band(D.smooth(o.points, o.style.width), (p) => D.widthAt(p, o.style.width) / 2);
    const r = () => o.style.width / 2;
    if (o.kind === 'line') return band([o.from, o.to], r);
    if (o.kind === 'arrow') {
      const h = D.arrowHead(o);
      const shaft = band([o.from, h.base], r);
      const head = hull([[o.to.x, o.to.y], [h.left.x, h.left.y], [h.right.x, h.right.y]]);
      if (!head) return shaft;
      return shaft.length ? clip().union(shaft, [[head]]) : [[head]];
    }
    if (D.isBoxed(o.kind)) {
      const b = D.norm(o.bounds);
      if (b.width === 0 && b.height === 0) return band([{ x: b.x, y: b.y }], r);
      return band(loop(o), r);
    }
    return [];
  }
  const eraserArea = (points, width) => band(points, () => width / 2);

  function area(polygons) {
    let sum = 0;
    for (const poly of polygons) {
      for (let r = 0; r < poly.length; r++) {
        const ringPts = poly[r];
        let s = 0;
        for (let i = 0; i + 1 < ringPts.length; i++) s += ringPts[i][0] * ringPts[i + 1][1] - ringPts[i + 1][0] * ringPts[i][1];
        sum += r === 0 ? Math.abs(s) / 2 : -Math.abs(s) / 2;
      }
    }
    return sum;
  }
  /* The objects left of `o` once `eraser` (eraserArea) is taken out of it: null when the eraser does not reach it or `o`
     is words (which sketch-text.js erasedBy answers for), [] when nothing of it is left, else an ink for each piece, in
     `o`'s colour. `box` is the eraser area's bounds. */
  function eraseOne(o, eraser, box) {
    if (!o || (o.kind !== 'stroke' && o.kind !== 'ink' && !D.isShape(o.kind)) || !eraser.length) return null;
    if (!D.meets(D.bounds(o), box)) return null;
    const shape = outline(o);
    if (!shape.length) return null;
    const hit = clip().intersection(shape, eraser);
    if (!hit.length || area(hit) <= 1e-6) return null;
    const left = clip().difference(shape, eraser);
    return left.filter((poly) => area([poly]) > 1e-6).map((poly) => Object.freeze({ id: D.newId(), kind: 'ink', polygons: Object.freeze([poly]),
      style: Object.freeze({ color: o.style.color }), bounds: D.polygonsBox([poly]) }));
  }
  /* The box of an area. */
  const areaBox = (polygons) => D.polygonsBox(polygons);

  return { outline, eraserArea, eraseOne, areaBox, area, hull, loop };
}));
