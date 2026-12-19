// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Sketch editor's canvas: it takes the pointer for the editor (media/sketch-editor.js) and draws the drawing, and
 * it makes the picture that is attached. Two canvases are stacked: the lower holds the drawing, drawn again whenever it
 * changes, and the upper the line being drawn and the eraser's ring, drawn at most once a frame while the pointer is
 * down. The drawing's units are the canvas's CSS pixels as they were when the editor opened; if the editor's box changes
 * size later, the canvas is scaled to fit it and the units stay. While the eraser is down its path is shown cut out of
 * the drawing below; the lines are cut once it is lifted.
 *
 * Each pointer move takes every point the browser gathered since the last one (getCoalescedEvents), as Codex's
 * editor does, so a fast line keeps its shape.
 *
 *   create({ editor, surface, size, background, doc })   the canvas in element `surface`, `size` { width, height }
 *   exportDrawing(doc, { background, padding, … })         { kind: 'success', blob, width, height, bounds } or
 *                                                           { kind: 'empty' | 'unavailable' }
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./sketch-doc.js') : root.ChatSketchDoc);
  if (node) module.exports = api;
  else root.ChatSketchView = api;
}(typeof self !== 'undefined' ? self : this, (D) => {
  /* ---------- drawing an object ---------- */

  /* A segment of a line from `a` to `b` as the trapezoid between their widths, and a point as its disc (Codex's way of
     drawing a line whose width changes along it). */
  function trapezoid(ctx, a, b, w) {
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    if (len < 1e-4) return;
    const nx = -dy / len, ny = dx / len, ra = D.widthAt(a, w) / 2, rb = D.widthAt(b, w) / 2;
    ctx.moveTo(a.x + nx * ra, a.y + ny * ra);
    ctx.lineTo(b.x + nx * rb, b.y + ny * rb);
    ctx.lineTo(b.x - nx * rb, b.y - ny * rb);
    ctx.lineTo(a.x - nx * ra, a.y - ny * ra);
    ctx.closePath();
  }
  function disc(ctx, p, w) {
    const r = D.widthAt(p, w) / 2;
    ctx.moveTo(p.x + r, p.y);
    ctx.arc(p.x, p.y, r, 0, 2 * Math.PI);
  }
  /* A line's points, smoothed, drawn: with pressure as trapezoids and discs, else as a round-ended path. */
  function drawLine(ctx, points, style) {
    const w = style.width;
    const pts = D.smooth(points, w);
    ctx.fillStyle = style.color;
    ctx.strokeStyle = style.color;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const pressed = pts.some((p) => p.pressure != null);
    for (const piece of D.pieces(pts)) {
      if (piece.length === 1 || !pressed) {
        if (piece.length === 1) { ctx.beginPath(); disc(ctx, piece[0], w); ctx.fill(); continue; }
        ctx.beginPath();
        ctx.moveTo(piece[0].x, piece[0].y);
        for (let i = 1; i < piece.length; i++) ctx.lineTo(piece[i].x, piece[i].y);
        ctx.stroke();
        continue;
      }
      ctx.beginPath();
      for (let i = 1; i < piece.length; i++) trapezoid(ctx, piece[i - 1], piece[i], w);
      ctx.fill();
      ctx.beginPath();
      for (const p of piece) disc(ctx, p, w);
      ctx.fill();
    }
  }
  function drawInk(ctx, o) {
    ctx.fillStyle = o.style.color;
    ctx.beginPath();
    for (const poly of o.polygons) for (const ringPts of poly) {
      ringPts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
    }
    ctx.fill('evenodd');
  }
  function drawObject(ctx, o) {
    ctx.save();
    try {
      if (o.kind === 'stroke') drawLine(ctx, o.points, o.style);
      else if (o.kind === 'ink') drawInk(ctx, o);
    } finally { ctx.restore(); }
  }
  const drawAll = (ctx, doc) => { for (const o of doc.objects) drawObject(ctx, o); };
  /* The eraser's path cut out of what is drawn under it. */
  function cutOut(ctx, points, width) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    drawLine(ctx, points.map((p) => ({ x: p.x, y: p.y, ...(p.breakBefore ? { breakBefore: true } : {}) })), { color: '#000', width });
    ctx.restore();
  }

  /* ---------- the picture attached ---------- */

  /*
   * The scale the picture is drawn at, as Codex's export finds it: `scale` itself when a drawing `w` by `h` with its
   * margins then fits within `maxSide` on each side and `maxPixels` in all, else the largest that does, searched for.
   */
  function fits(w, h, s, maxSide, maxPixels) {
    const W = Math.max(1, Math.ceil(w * s)), H = Math.max(1, Math.ceil(h * s));
    return W <= maxSide && H <= maxSide && W * H <= maxPixels;
  }
  function pictureScale(w, h, scale = 1, maxSide = 2048, maxPixels = 4e6) {
    const W = Math.max(1, Math.ceil(w * scale)), H = Math.max(1, Math.ceil(h * scale));
    const first = scale * Math.min(1, maxSide / W, maxSide / H, Math.sqrt(maxPixels / (W * H)));
    if (fits(w, h, first, maxSide, maxPixels)) return first;
    let lo = 0, hi = first;
    for (let i = 0; i < 53; i++) { const mid = (lo + hi) / 2; if (fits(w, h, mid, maxSide, maxPixels)) lo = mid; else hi = mid; }
    return lo;
  }
  /* The box of the pixels drawn in RGBA `data` of `width` by `height`: those not fully transparent; null for none. */
  function inkedBox(data, width, height) {
    let x0 = width, y0 = height, x1 = -1, y1 = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4 + 3] !== 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
    }
    return x1 < x0 || y1 < y0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
  }
  /*
   * The drawing as a PNG, as Codex attaches a sketch: cut to what is drawn with `padding` (36) round it, on `background`,
   * at `scale` (1), made smaller where it would be longer than `maxSide` (2048) on a side or have more than `maxPixels`
   * (4,000,000). `bounds` is what it shows, in the drawing's units.
   */
  async function exportDrawing(doc, { background = '#ffffff', padding = 36, scale = 1, maxSide = 2048, maxPixels = 4e6, page = typeof document !== 'undefined' ? document : null } = {}) {
    const box = D.documentBounds(doc);
    if (!box) return { kind: 'empty' };
    if (!page) return { kind: 'unavailable' };
    const w = box.width + 2 * padding, h = box.height + 2 * padding;
    const s = pictureScale(w, h, scale, maxSide, maxPixels);
    const W = Math.max(1, Math.ceil(w * s)), H = Math.max(1, Math.ceil(h * s));
    if (!(s > 0) || W > maxSide || H > maxSide || W * H > maxPixels) return { kind: 'unavailable' };
    const first = page.createElement('canvas');
    first.width = W; first.height = H;
    const c1 = first.getContext('2d');
    if (!c1) return { kind: 'unavailable' };
    c1.setTransform(s, 0, 0, s, (padding - box.x) * s, (padding - box.y) * s);
    drawAll(c1, doc);
    const inked = inkedBox(c1.getImageData(0, 0, W, H).data, W, H);
    if (!inked) return { kind: 'empty' };
    const m = Math.ceil(padding * s);
    const x0 = Math.max(inked.x - m, 0), y0 = Math.max(inked.y - m, 0);
    const x1 = Math.min(inked.x + inked.width + m, W), y1 = Math.min(inked.y + inked.height + m, H);
    const out = page.createElement('canvas');
    out.width = x1 - x0; out.height = y1 - y0;
    const c2 = out.getContext('2d');
    if (!c2) return { kind: 'unavailable' };
    c2.fillStyle = background;
    c2.fillRect(0, 0, out.width, out.height);
    c2.drawImage(first, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    first.width = 0; first.height = 0;
    const blob = await new Promise((resolve) => { if (typeof out.toBlob !== 'function') resolve(null); else out.toBlob(resolve, 'image/png'); });
    const result = { width: out.width, height: out.height, bounds: { x: box.x + x0 / s - padding, y: box.y + y0 / s - padding, width: out.width / s, height: out.height / s } };
    out.width = 0; out.height = 0;
    return blob ? { kind: 'success', blob, ...result } : { kind: 'unavailable' };
  }

  /* ---------- the canvas on the page ---------- */

  function create({ editor, surface, size, background, doc: page = document, win = window, label = 'Sketch canvas' }) {
    const dpr = Math.max(1, Number(win.devicePixelRatio) || 1);
    const base = page.createElement('canvas');
    const over = page.createElement('canvas');
    base.className = 'sketch-layer sketch-base';
    over.className = 'sketch-layer sketch-over';
    over.setAttribute('aria-hidden', 'true');
    /* The canvas is what the keyboard lands on in the editor, as Codex's is an application for a screen reader. */
    base.setAttribute('role', 'application');
    base.setAttribute('aria-label', label);
    base.tabIndex = 0;
    const box = { x: 0, y: 0, width: size.width, height: size.height };
    for (const c of [base, over]) {
      c.width = Math.max(1, Math.round(size.width * dpr));
      c.height = Math.max(1, Math.round(size.height * dpr));
    }
    surface.style.background = background;
    surface.append(base, over);
    const bctx = base.getContext('2d');
    const octx = over.getContext('2d');
    let scale = 1;
    /* The canvas scaled to fit `frame`, which holds it, keeping its shape, in the middle. */
    function fit(frame) {
      const fw = frame.clientWidth, fh = frame.clientHeight;
      if (!(fw > 0) || !(fh > 0)) return;
      scale = Math.min(fw / size.width, fh / size.height);
      Object.assign(surface.style, { width: `${size.width * scale}px`, height: `${size.height * scale}px`,
        left: `${(fw - size.width * scale) / 2}px`, top: `${(fh - size.height * scale) / 2}px` });
    }

    let hover = null;
    let frame = 0;
    let erasedBase = null;
    function paintBase() {
      const s = editor.getSnapshot();
      bctx.setTransform(1, 0, 0, 1, 0, 0);
      bctx.clearRect(0, 0, base.width, base.height);
      bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawAll(bctx, s.document);
    }
    function paintOver() {
      frame = 0;
      const s = editor.getSnapshot();
      octx.setTransform(1, 0, 0, 1, 0, 0);
      octx.clearRect(0, 0, over.width, over.height);
      octx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const g = s.gesture;
      if (g && g.tool === 'pen') drawLine(octx, g.points, g.style);
      if (g && g.tool === 'eraser') {
        /* The drawing as it was when the eraser went down, with the path cut out of it. */
        if (!erasedBase) { erasedBase = page.createElement('canvas'); erasedBase.width = base.width; erasedBase.height = base.height; erasedBase.getContext('2d').drawImage(base, 0, 0); }
        bctx.setTransform(1, 0, 0, 1, 0, 0);
        bctx.clearRect(0, 0, base.width, base.height);
        bctx.drawImage(erasedBase, 0, 0);
        bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        cutOut(bctx, g.points, g.style.width);
      }
      const ring = s.activeTool === 'eraser' && !s.readOnly && hover ? hover : null;
      if (ring) {
        octx.beginPath();
        octx.arc(ring.x, ring.y, s.eraserSizePx / scale / 2, 0, 2 * Math.PI);
        octx.lineWidth = 1 / scale;
        octx.strokeStyle = 'rgba(128, 128, 128, 0.9)';
        octx.stroke();
      }
    }
    const soon = () => { if (!frame) frame = win.requestAnimationFrame(paintOver); };
    let lastDoc = null;
    let wasErasing = false;
    const off = editor.subscribe(() => {
      const s = editor.getSnapshot();
      const erasingNow = !!(s.gesture && s.gesture.tool === 'eraser') || s.erasing;
      if (s.document !== lastDoc || (wasErasing && !erasingNow)) {
        lastDoc = s.document;
        if (!erasingNow || !s.erasing) { erasedBase = null; paintBase(); }
      }
      wasErasing = erasingNow;
      base.style.cursor = s.readOnly ? 'default' : s.activeTool === 'eraser' ? 'none' : 'crosshair';
      soon();
    });
    lastDoc = editor.getSnapshot().document;
    paintBase();
    base.style.cursor = 'crosshair';

    /* A pointer event's place in the drawing's units, with what the pressure model reads. */
    function at(e) {
      const r = base.getBoundingClientRect();
      const k = r.width > 0 ? size.width / r.width : 1;
      return { pointerId: e.pointerId, x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k, client: { x: e.clientX, y: e.clientY },
        time: Number.isFinite(e.timeStamp) ? e.timeStamp : null, pointerType: e.pointerType || 'mouse', pressure: e.pressure };
    }
    const listeners = [];
    const on = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); listeners.push(() => t.removeEventListener(ev, fn, o)); };
    on(base, 'pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      base.focus({ preventScroll: true });
      if (!editor.down(at(e), box, scale)) return;
      e.preventDefault();
      try { base.setPointerCapture(e.pointerId); } catch (_) { /* the pointer went already */ }
    });
    on(base, 'pointermove', (e) => {
      hover = e.pointerType === 'touch' ? null : at(e);
      const s = editor.getSnapshot();
      if (!s.hasActiveGesture) { if (s.activeTool === 'eraser') soon(); return; }
      const list = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
      for (const c of list.length ? list : [e]) editor.move({ ...at(c), pointerId: e.pointerId });
    });
    const lift = (e) => { if (editor.up(e.pointerId)) e.preventDefault(); };
    on(base, 'pointerup', lift);
    on(base, 'lostpointercapture', (e) => editor.up(e.pointerId));
    on(base, 'pointercancel', () => editor.cancel());
    on(base, 'pointerleave', () => { hover = null; soon(); });
    on(base, 'contextmenu', (e) => e.preventDefault());

    /* Where a box of the drawing (its units) is on the screen, for the attached picture's flight from it. */
    function screenRect(b) {
      const r = base.getBoundingClientRect();
      const k = r.width / size.width;
      return { left: r.left + b.x * k, top: r.top + b.y * k, width: b.width * k, height: b.height * k };
    }
    function destroy() {
      for (const offIt of listeners) offIt();
      off();
      if (frame) win.cancelAnimationFrame(frame);
      erasedBase = null;
      /* The pixels the canvases hold are let go at once, not when the page next collects. */
      for (const c of [base, over]) { c.width = 0; c.height = 0; }
    }
    return { canvas: base, fit, screenRect, destroy, get scale() { return scale; } };
  }

  return { drawObject, drawAll, pictureScale, inkedBox, exportDrawing, create };
}));
