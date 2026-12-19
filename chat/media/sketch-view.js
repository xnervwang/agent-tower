// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Sketch editor's canvas: it takes the pointer for the editor (media/sketch-editor.js) and draws the drawing, and
 * it makes the picture that is attached. Two canvases are stacked: the lower holds the drawing, drawn again whenever it
 * changes, and the upper the line or shape being drawn, the eraser's ring and the dashed box round words being typed,
 * drawn at most once a frame. The drawing's units are the canvas's CSS pixels as they were when the editor opened; if
 * the editor's box changes size later, the canvas is scaled to fit it and the units stay. While the eraser is down its
 * path is shown cut out of the drawing below, words left as they are; the lines and shapes are cut once it is lifted.
 *
 * Shapes are drawn as Codex's Sketch draws them, their outlines in round-ended, round-cornered lines, an arrow with a
 * solid head, and a shape of no size as a dot. Words are drawn in the page's own font, laid out by media/sketch-text.js
 * at 24 pixels and made as large as their size, each line where the field they were typed in shows it; while words are
 * typed that field is over the canvas at their box (sketch-text.js overlay) and the words under it are not drawn.
 *
 * Each pointer move takes every point the browser gathered since the last one (getCoalescedEvents), as Codex's
 * editor does, so a fast line keeps its shape; Shift held as it moves keeps a shape square or a line at 45 degrees.
 *
 * The object picked is marked as Codex's Sketch marks it, over the drawing: a dashed blue box round it (a dashed line
 * along a line or an arrow) and its handles, small white squares edged in blue, 10 screen pixels across; the box of
 * words being typed has them too. While an object is dragged it is drawn where it goes, unmarked, and words moved show
 * the lines they line up on: dashed for a start, a middle or an end, plain with short ends across for an even gap. The
 * pointer over the select tool's canvas shows what a press does there: a hand over an object, the way a handle drags
 * over it. A double click on words with the select tool opens them to type in, their words selected.
 *
 *   create({ editor, surface, size, background, doc, text })   the canvas in element `surface`, `size` { width, height };
 *                                                               `text` lays words out (sketch-text.js layouter)
 *   exportDrawing(doc, { background, padding, text, … })         { kind: 'success', blob, width, height, bounds } or
 *                                                               { kind: 'empty' | 'unavailable' }
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./sketch-doc.js') : root.ChatSketchDoc, node ? require('./sketch-text.js') : root.ChatSketchText);
  if (node) module.exports = api;
  else root.ChatSketchView = api;
}(typeof self !== 'undefined' ? self : this, (D, T) => {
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
  const dot = (ctx, p, w) => { ctx.beginPath(); ctx.arc(p.x, p.y, w / 2, 0, 2 * Math.PI); ctx.fill(); };
  function segment(ctx, a, b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  /* A shape's outline, in its colour and width with round ends and corners; one of no size a dot. */
  function drawShape(ctx, o) {
    const w = o.style.width;
    if (!(w > 0)) return;
    ctx.strokeStyle = o.style.color;
    ctx.fillStyle = o.style.color;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (o.kind === 'line' || o.kind === 'arrow') {
      if (o.from.x === o.to.x && o.from.y === o.to.y) { dot(ctx, o.from, w); return; }
      if (o.kind === 'line') { segment(ctx, o.from, o.to); return; }
      const h = D.arrowHead(o);
      segment(ctx, o.from, h.base);
      ctx.beginPath();
      ctx.moveTo(o.to.x, o.to.y);
      ctx.lineTo(h.left.x, h.left.y);
      ctx.lineTo(h.right.x, h.right.y);
      ctx.closePath();
      ctx.fill();
      return;
    }
    const b = D.norm(o.bounds);
    if (b.width === 0 && b.height === 0) { dot(ctx, b, w); return; }
    if (o.kind === 'rectangle') { ctx.strokeRect(b.x, b.y, b.width, b.height); return; }
    ctx.beginPath();
    if (o.kind === 'ellipse') ctx.ellipse(b.x + b.width / 2, b.y + b.height / 2, b.width / 2, b.height / 2, 0, 0, 2 * Math.PI);
    else (D.shapePoints(o.kind, b, o) || []).forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.stroke();
  }
  /* Words in their box: laid out at T.BASE and drawn as large as their size, each line's words sitting in it as the
     page sets a line's words in its height, nothing outside the box. */
  function drawText(ctx, o, L) {
    if (!o.text) return;
    const b = D.norm(o.bounds), k = o.style.size / T.BASE;
    if (!(k > 0)) return;
    const lines = L.lines(o.text, b.width, o.style.size);
    ctx.beginPath();
    ctx.rect(b.x, b.y, b.width, b.height);
    ctx.clip();
    ctx.transform(k, 0, 0, k, b.x + T.PADDING, b.y + T.PADDING);
    ctx.font = L.font(T.BASE);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.direction = 'ltr';
    ctx.fillStyle = o.style.color;
    const lh = T.lineHeight(T.BASE), m = L.metrics();
    const first = (lh - m.ascent - m.descent) / 2 + m.ascent;
    lines.forEach((line, i) => ctx.fillText(line, 0, first + i * lh));
  }
  let roughLayout = null;
  const layoutOf = (opts) => (opts && opts.text) || (roughLayout = roughLayout || T.rough());
  /* ---------- what marks the object picked ---------- */

  const MARK = '#2563eb';
  /* Object `o` marked as picked, `k` screen pixels a unit: its dashed box (or line) and its handles (sketch-doc.js
     handles), a side's left out on a box no longer than 28 screen pixels that way. */
  function drawPicked(ctx, o, k) {
    const b = D.bounds(o);
    if (!b) return;
    const lw = 1.5 / k, n = 10 / k;
    ctx.save();
    ctx.strokeStyle = MARK;
    ctx.fillStyle = '#ffffff';
    ctx.lineWidth = lw;
    ctx.setLineDash([6 * lw, 4 * lw]);
    if (o.kind === 'line' || o.kind === 'arrow') segment(ctx, o.from, o.to);
    else ctx.strokeRect(b.x, b.y, b.width, b.height);
    ctx.setLineDash([]);
    for (const { point } of D.handles(o, 28 / k)) { ctx.beginPath(); ctx.rect(point.x - n / 2, point.y - n / 2, n, n); ctx.fill(); ctx.stroke(); }
    ctx.restore();
  }
  /* The lines words being moved line up on (sketch-editor.js snap), `k` screen pixels a unit. */
  function drawGuides(ctx, guides, k) {
    if (!guides || !guides.length) return;
    const lw = 1.25 / k, i = lw / 1.25;
    ctx.save();
    ctx.strokeStyle = MARK;
    ctx.lineWidth = lw;
    ctx.globalAlpha = 0.72;
    ctx.lineCap = 'round';
    ctx.setLineDash([6 * i, 5 * i]);
    for (const g of guides) {
      if (g.kind !== 'alignment') continue;
      ctx.beginPath();
      if (g.axis === 'x') { ctx.moveTo(g.coordinate, g.start - 6 * i); ctx.lineTo(g.coordinate, g.end + 6 * i); } else { ctx.moveTo(g.start - 6 * i, g.coordinate); ctx.lineTo(g.end + 6 * i, g.coordinate); }
      ctx.stroke();
    }
    ctx.globalAlpha = 0.92;
    ctx.lineCap = 'butt';
    ctx.setLineDash([]);
    const tick = 4 * i;
    const along = (g, a, b) => { ctx.beginPath(); if (g.axis === 'x') { ctx.moveTo(a, g.coordinate); ctx.lineTo(b, g.coordinate); } else { ctx.moveTo(g.coordinate, a); ctx.lineTo(g.coordinate, b); } ctx.stroke(); };
    const end = (g, at) => { ctx.beginPath(); if (g.axis === 'x') { ctx.moveTo(at, g.coordinate - tick); ctx.lineTo(at, g.coordinate + tick); } else { ctx.moveTo(g.coordinate - tick, at); ctx.lineTo(g.coordinate + tick, at); } ctx.stroke(); };
    for (const g of guides) {
      if (g.kind !== 'equal-gap') continue;
      const ends = new Set();
      for (const [a, b] of [[g.firstStart, g.firstEnd], [g.secondStart, g.secondEnd]]) { ends.add(a); ends.add(b); if (Math.abs(b - a) >= tick) along(g, a, b); }
      for (const at of ends) end(g, at);
    }
    ctx.restore();
  }

  function drawObject(ctx, o, opts) {
    ctx.save();
    try {
      if (o.kind === 'stroke') drawLine(ctx, o.points, o.style);
      else if (o.kind === 'ink') drawInk(ctx, o);
      else if (D.isShape(o.kind)) drawShape(ctx, o);
      else if (o.kind === 'text') drawText(ctx, o, layoutOf(opts));
    } finally { ctx.restore(); }
  }
  /* Every object of `doc` but the one `skip` names (words being typed again), the one `swap` names ({ id, object }, an
     object being moved or resized) drawn as it is going to be. */
  const drawAll = (ctx, doc, opts) => {
    for (const o of doc.objects) {
      if (opts && o.id === opts.skip) continue;
      drawObject(ctx, opts && opts.swap && o.id === opts.swap.id ? opts.swap.object : o, opts);
    }
  };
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
  async function exportDrawing(doc, { background = '#ffffff', padding = 36, scale = 1, maxSide = 2048, maxPixels = 4e6, page = typeof document !== 'undefined' ? document : null, text = null } = {}) {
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
    drawAll(c1, doc, { text });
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

  function create({ editor, surface, size, background, doc: page = document, win = window, label = 'Sketch canvas', text = null }) {
    const L = text || editor.layout || T.rough();
    const dpr = Math.max(1, Number(win.devicePixelRatio) || 1);
    const base = page.createElement('canvas');
    const over = page.createElement('canvas');
    base.className = 'sketch-layer sketch-base';
    over.className = 'sketch-layer sketch-over';
    over.setAttribute('aria-hidden', 'true');
    /* The canvas is what the keyboard lands on in the editor, as Codex's is an application for a screen reader. */
    base.setAttribute('role', 'application');
    base.setAttribute('aria-label', label);
    /* The keys it takes, as Codex's canvas lists them. */
    base.setAttribute('aria-keyshortcuts', 'Meta+C Control+C Meta+V Control+V Meta+Z Control+Z Meta+Shift+Z Control+Shift+Z Control+Y Enter Space Delete Escape ArrowUp ArrowDown ArrowLeft ArrowRight');
    base.tabIndex = 0;
    const box = { x: 0, y: 0, width: size.width, height: size.height };
    for (const c of [base, over]) {
      c.width = Math.max(1, Math.round(size.width * dpr));
      c.height = Math.max(1, Math.round(size.height * dpr));
    }
    surface.style.background = background;
    /* Where the field words are typed in goes, over the canvas. */
    const words = page.createElement('div');
    words.className = 'sketch-text-layer';
    surface.append(base, over, words);
    const bctx = base.getContext('2d');
    const octx = over.getContext('2d');
    let scale = 1;
    /* The canvas scaled to fit `frame`, which holds it, keeping its shape, in the middle. */
    function fit(frame) {
      const fw = frame.clientWidth, fh = frame.clientHeight;
      if (!(fw > 0) || !(fh > 0)) return;
      scale = Math.min(fw / size.width, fh / size.height);
      editor.setSurface(box, scale);
      Object.assign(surface.style, { width: `${size.width * scale}px`, height: `${size.height * scale}px`,
        left: `${(fw - size.width * scale) / 2}px`, top: `${(fh - size.height * scale) / 2}px` });
      const t = editor.getSnapshot().textEdit;
      if (field && t) field.update(t, scale);
    }

    let hover = null;
    let frame = 0;
    let erasedBase = null;
    /* The drawing is drawn again in the next frame: an object being moved or resized is drawn where it goes. */
    let baseDue = false;
    /* The words being typed again are left off the canvas: the field shows them. */
    const skipOf = (s) => (s.textEdit && !s.readOnly ? s.textEdit.objectId : null);
    function paintBase() {
      const s = editor.getSnapshot();
      bctx.setTransform(1, 0, 0, 1, 0, 0);
      bctx.clearRect(0, 0, base.width, base.height);
      bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const g = s.gesture;
      drawAll(bctx, s.document, { text: L, skip: skipOf(s), swap: g && g.preview ? { id: g.id, object: g.preview } : null });
    }
    function paintOver() {
      frame = 0;
      if (baseDue) { baseDue = false; paintBase(); }
      const s = editor.getSnapshot();
      octx.setTransform(1, 0, 0, 1, 0, 0);
      octx.clearRect(0, 0, over.width, over.height);
      octx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const g = s.gesture;
      if (g && g.tool === 'pen') drawLine(octx, g.points, g.style);
      if (g && g.shape) drawObject(octx, g.shape, { text: L });
      if (g && g.tool === 'eraser') {
        /* The drawing but its words as it was when the eraser went down, with the path cut out of it, and over it the
           words the path has not gone over: those it has go whole, as they will once it is lifted. */
        if (!erasedBase) {
          erasedBase = page.createElement('canvas');
          erasedBase.width = base.width;
          erasedBase.height = base.height;
          const ectx = erasedBase.getContext('2d');
          ectx.setTransform(dpr, 0, 0, dpr, 0, 0);
          drawAll(ectx, { objects: s.document.objects.filter((o) => o.kind !== 'text') }, { text: L });
        }
        bctx.setTransform(1, 0, 0, 1, 0, 0);
        bctx.clearRect(0, 0, base.width, base.height);
        bctx.drawImage(erasedBase, 0, 0);
        bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        cutOut(bctx, g.points, g.style.width);
        for (const o of s.document.objects) if (o.kind === 'text' && !T.erasedBy(o, g.points, g.style.width, L)) drawObject(bctx, o, { text: L });
      }
      if (g && g.guides.length) drawGuides(octx, g.guides, scale);
      /* The box of the words being typed, and the object picked, marked as Codex's Sketch marks them; an object being
         moved or resized (but words, whose size changes with their box) is not marked until it is let go. */
      if (s.textEdit && !s.readOnly) drawPicked(octx, { kind: 'text', text: s.textEdit.text, bounds: s.textEdit.bounds, style: s.textEdit.style }, scale);
      else if (s.selection && !(g && (g.kind === 'move' || (g.kind === 'resize' && s.selection.kind !== 'text')))) {
        drawPicked(octx, g && g.kind === 'resize' && g.preview ? g.preview : s.selection, scale);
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
    /* ---- the field words are typed in ---- */
    let field = null;
    let fieldKey = null;
    function syncText(s) {
      const t = s.readOnly ? null : s.textEdit;
      if (!t) {
        if (!field) return;
        /* The words put on the canvas some other way than by leaving the field: the focus it had goes to the canvas. */
        const had = page.activeElement === field.field;
        field.destroy();
        field = null;
        fieldKey = null;
        if (had) base.focus({ preventScroll: true });
        return;
      }
      if (field && fieldKey === t.key) { field.update(t, scale); return; }
      if (field) field.destroy();
      field = T.overlay({ page, win, host: words, family: L.family, label,
        onText: (v, o) => editor.setText(v, o),
        onDone: ({ focusCanvas }) => { editor.commitText(); if (focusCanvas) base.focus({ preventScroll: true }); } });
      fieldKey = t.key;
      field.update(t, scale);
      field.focus(t.selectAll);
    }
    /* What the pointer looks like over the canvas: what a press of the select tool does where it is (sketch-editor.js
       cursorAt), or the tool's own. */
    let hoverType = 'mouse';
    function cursorOf(s) {
      if (s.readOnly) return 'default';
      const c = editor.cursorAt(hover, hoverType);
      if (c) return c;
      return s.activeTool === 'eraser' ? 'none' : s.activeTool === 'text' ? 'text' : s.activeTool === 'select' ? 'default' : 'crosshair';
    }

    let lastDoc = null;
    let lastSkip = null;
    let wasErasing = false;
    let hadPreview = false;
    let wasUndone = false;
    const off = editor.subscribe(() => {
      const s = editor.getSnapshot();
      const erasingNow = !!(s.gesture && s.gesture.tool === 'eraser') || s.erasing;
      const preview = !!(s.gesture && s.gesture.preview);
      /* An eraser's path undone while it is being cut leaves the drawing as it was. */
      if (s.erasingUndone && !wasUndone) { erasedBase = null; baseDue = false; paintBase(); }
      else if (s.document !== lastDoc || skipOf(s) !== lastSkip || (wasErasing && !erasingNow) || (hadPreview && !preview)) {
        lastDoc = s.document;
        lastSkip = skipOf(s);
        if (!erasingNow || !s.erasing) { erasedBase = null; baseDue = false; paintBase(); }
      } else if (preview) baseDue = true;
      hadPreview = preview;
      wasErasing = erasingNow;
      wasUndone = !!s.erasingUndone;
      base.style.cursor = cursorOf(s);
      syncText(s);
      soon();
    });
    lastDoc = editor.getSnapshot().document;
    editor.setSurface(box, scale);
    paintBase();
    base.style.cursor = cursorOf(editor.getSnapshot());

    /* A pointer event's place in the drawing's units, with what the pressure model reads. */
    function at(e) {
      const r = base.getBoundingClientRect();
      const k = r.width > 0 ? size.width / r.width : 1;
      return { pointerId: e.pointerId, x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k, client: { x: e.clientX, y: e.clientY },
        time: Number.isFinite(e.timeStamp) ? e.timeStamp : null, pointerType: e.pointerType || 'mouse', pressure: e.pressure, shiftKey: e.shiftKey === true,
        altKey: e.altKey === true };
    }
    const listeners = [];
    const on = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); listeners.push(() => t.removeEventListener(ev, fn, o)); };
    const capture = (id) => { try { base.setPointerCapture(id); } catch (_) { /* the pointer went already */ } };
    /* A press on the canvas, or on the box of words being typed round their field. While words are typed it puts them on
       the canvas (the select tool picked then) and goes on as a press of that tool, as one in Codex's Sketch does, but on
       a handle of an empty new box, which resizes it, the field keeping the focus. */
    function press(e) {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const s = editor.getSnapshot();
      if (s.textEdit && !s.readOnly) {
        e.preventDefault();
        const got = editor.down(at(e), box, scale);
        const g = editor.getSnapshot().gesture;
        if (g && g.kind === 'draft') { capture(e.pointerId); return; }
        if (got !== 'text') base.focus({ preventScroll: true });
        if (got && got !== 'text' && got !== 'picked') capture(e.pointerId);
        return;
      }
      base.focus({ preventScroll: true });
      const got = editor.down(at(e), box, scale);
      if (!got) return;
      e.preventDefault();
      if (got === 'text' || got === 'picked') return;
      capture(e.pointerId);
    }
    on(base, 'pointerdown', press);
    on(words, 'pointerdown', (e) => { if (!(e.target && typeof e.target.closest === 'function' && e.target.closest('textarea'))) press(e); });
    on(base, 'pointermove', (e) => {
      hover = e.pointerType === 'touch' ? null : at(e);
      hoverType = e.pointerType || 'mouse';
      const s = editor.getSnapshot();
      if (!s.hasActiveGesture) { base.style.cursor = cursorOf(s); if (s.activeTool === 'eraser') soon(); return; }
      const list = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
      for (const c of list.length ? list : [e]) editor.move({ ...at(c), pointerId: e.pointerId });
    });
    /* A double click on words with the select tool opens them to type in, all their words selected. */
    on(base, 'dblclick', (e) => {
      const s = editor.getSnapshot();
      if (s.readOnly || s.hasActiveGesture || s.textEdit || s.activeTool !== 'select') return;
      const o = editor.targetAt(at(e));
      if (!o || o.kind !== 'text') return;
      e.preventDefault();
      editor.select(o.id);
      editor.editPicked({ selectAll: true });
    });
    const lift = (e) => { if (editor.up(e.pointerId, at(e))) e.preventDefault(); };
    on(base, 'pointerup', lift);
    on(base, 'lostpointercapture', (e) => editor.up(e.pointerId));
    on(base, 'pointercancel', () => editor.cancel());
    on(base, 'pointerleave', () => { hover = null; base.style.cursor = cursorOf(editor.getSnapshot()); soon(); });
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
      if (field) { field.destroy(); field = null; }
      if (frame) win.cancelAnimationFrame(frame);
      erasedBase = null;
      /* The pixels the canvases hold are let go at once, not when the page next collects. */
      for (const c of [base, over]) { c.width = 0; c.height = 0; }
    }
    return { canvas: base, fit, screenRect, destroy, textField: () => (field ? field.field : null), get scale() { return scale; } };
  }

  return { drawObject, drawAll, drawShape, drawPicked, drawGuides, pictureScale, inkedBox, exportDrawing, create };
}));
