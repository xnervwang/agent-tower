// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Sketch editor's state, apart from the page: the drawing (media/sketch-doc.js), the tool and its style, the line
 * or shape being drawn, the object picked and how it is being moved or resized, the words being typed and the history,
 * as Codex's sketch engine keeps them. media/sketch-view.js feeds it the pointer and draws what it holds;
 * media/sketch-ui.js puts the buttons and the keys on it.
 *
 * The pen and the eraser are drawn with the pointer. A pointer that leaves the canvas while drawing stops adding to the
 * line, and where it comes back the line goes on in a new piece; points are held inside the canvas. A pen line ends as
 * one step of the history; an eraser's path is taken out of the lines and shapes it crossed once it is lifted
 * (sketch-erase.js), one at a time with the page's turn given back between them, and words whose letters it went over
 * are taken away whole (sketch-text.js erasedBy), as Codex's eraser takes them; that is one step too.
 *
 * A shape (sketch-doc.js SHAPES) is dragged from one corner, or one end, to the other, inside the canvas with its line;
 * with Shift held as the pointer moves it is a square, a circle or a line at a multiple of 45 degrees (constrain). One
 * smaller than 2 screen pixels when it is let go is not drawn. Once drawn, the select tool is picked and the shape with
 * it, as Codex's square editor does; its drawer has no select tool and keeps the shape's tool (`selectAfter` false).
 *
 * The select tool picks what is under the pointer, as Codex's does: the picked object's handles first, then the picked
 * object itself (anywhere in its box), then the topmost words near their letters, then the topmost other object near
 * what it draws (sketch-doc.js hits); a press on nothing lets the object go. Dragging the object moves it and dragging
 * a handle resizes it (sketch-doc.js resized, sketch-text.js resizeOn for words), each one step, the object kept on the
 * canvas. Words moved line up with other words' starts, middles and ends and with the gaps between them, within 6
 * screen pixels, unless Alt is held. A press that moves less than 2 screen pixels moves nothing. The picked object's
 * colour is the colour picked, and a colour picked, or a width set, while an object is picked is that object's, one
 * step; an ink (what the eraser left) has no width to set. The arrow keys move it a pixel, ten with Shift, a run of
 * them one step (`group`); Delete takes it away; Copy and Paste make a copy of it 12 screen pixels off, picked.
 *
 * The text tool's press puts a box there to type in (media/sketch-text.js newBox); a press on words already there
 * picks them with the select tool, as Codex's does, and Enter or a double click opens them to type in again. What is
 * typed is held apart from the drawing until it is put on the canvas, as one step of the history: by a press on the
 * canvas, Esc, another tool, Undo or Redo, attaching, or the field losing the focus; then the select tool is picked and
 * the words with it. Words with nothing in them are not kept. The colour and the text size picked while typing are the
 * words' own at once. The handles of an empty new box resize it, its text size with it; those of a box with words in it
 * put the words on the canvas and resize them.
 *
 * The pen and the shapes share a width (2–48, 12 first), the text its size (8–128, 24 first) and the eraser its size
 * (4–96, 32 first), as Codex's Sketch has them; one colour is shared by all.
 *
 * The history has every step's drawing before and after it, and what was picked and the style (the colour and the
 * width) before and after it, given back by Undo and Redo while the select tool is picked, as Codex's history gives
 * them back. A step of a named group (`group`) that follows the last step of the same group, with nothing undone in
 * between, joins it, so that a run of changes made as one (a colour picked in one go of the colour picker) undoes at
 * once. Nothing is left out of the history however long it gets: a step keeps only the objects it changed, the others
 * shared with the drawing before it. Undo while a line, a shape, a move or a resize is being drawn calls it off and
 * undoes nothing more, and Redo calls it off before it redoes, as in Codex's; an eraser's path undone while it is still
 * being cut is kept for Redo.
 *
 *   create({ color, wait, text, selectAfter })   the editor of a new drawing, its line `color` (#rrggbb); `text` lays
 *                                                words out (sketch-text.js layouter; rough widths where none is given)
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./sketch-doc.js') : root.ChatSketchDoc, node ? require('./sketch-erase.js') : root.ChatSketchErase,
    node ? require('./sketch-text.js') : root.ChatSketchText);
  if (node) module.exports = api;
  else root.ChatSketchEditor = api;
}(typeof self !== 'undefined' ? self : this, (D, E, T) => {
  const TOOLS = Object.freeze(['select', 'pen', 'text', ...D.SHAPES, 'eraser']);
  const TEXT = Object.freeze({ min: T.SIZE.min, max: T.SIZE.max, width: T.SIZE.size });
  /* The range a tool's width slider takes, taking in a width outside it (sketch-ui.js): the pen's and the shapes', the
     text's or the eraser's. */
  const rangeOf = (tool) => (tool === 'eraser' ? D.ERASER : tool === 'text' ? TEXT : D.PEN);
  function widthRange(tool, width) {
    const r = rangeOf(tool);
    return { min: Math.min(r.min, width), max: Math.max(r.max, width) };
  }
  /* How near the pointer picks, in screen pixels, as Codex's Sketch has it: an object within 10, a handle within 7 (14
     for a finger), a side's handle there on a box longer than 28 that way, words moved lining up within 6. A press
     that moves less than a fifth of the first is not a move. Paste puts the copy 12 off. */
  const PICK = Object.freeze({ object: 10, handle: 7, touch: 14, spacing: 28, snap: 6, still: 0.2, paste: 12 });
  /* The pointer over a handle, by where the handle is. */
  function handleCursor(h) {
    if (h === 'n' || h === 's') return 'ns-resize';
    if (h === 'e' || h === 'w') return 'ew-resize';
    if (h === 'ne' || h === 'sw') return 'nesw-resize';
    if (h === 'nw' || h === 'se') return 'nwse-resize';
    return h === 'start' || h === 'end' ? 'crosshair' : null;
  }

  /* ---------- words moved line up ---------- */

  const other = (a) => (a === 'x' ? 'y' : 'x');
  const lo = (b, a) => (a === 'x' ? b.x : b.y);
  const len = (b, a) => (a === 'x' ? b.width : b.height);
  const hi = (b, a) => lo(b, a) + len(b, a);
  const at3 = (b, a, k) => (k === 'start' ? lo(b, a) : k === 'center' ? lo(b, a) + len(b, a) / 2 : hi(b, a));
  /* Whether boxes `m` and `n` overlap across axis `a`, within `t`. */
  const across = (a, m, n, t) => lo(m, other(a)) - t <= hi(n, other(a)) && lo(n, other(a)) - t <= hi(m, other(a));
  /* The middle of what boxes `bs` share across axis `a`, or null. */
  const shared = (a, ...bs) => { const o = other(a); const i = Math.max(...bs.map((b) => lo(b, o))), r = Math.min(...bs.map((b) => hi(b, o))); return i <= r ? (i + r) / 2 : null; };
  const nearer = (gap, line) => (gap == null ? line : line == null || gap.distance < line.distance || (gap.even === true && gap.distance <= line.distance + 0.25) ? gap : line);
  /* The nearest of the other boxes' starts, middles and ends along `a` that `m`'s own is within `tol` of. */
  function alignTo(a, m, boxes, tol) {
    let r = null;
    for (const s of boxes) {
      for (const k of ['start', 'center', 'end']) {
        const offset = at3(s, a, k) - at3(m, a, k), distance = Math.abs(offset);
        if (distance > tol || (r && distance >= r.distance)) continue;
        const o = other(a);
        r = { offset, distance, guide: { kind: 'alignment', axis: a, coordinate: at3(m, a, k) + offset, start: Math.min(lo(m, o), lo(s, o)), end: Math.max(hi(m, o), hi(s, o)) } };
      }
    }
    return r;
  }
  /* Whether another box than `s0` and `s1` lies in the gap from `from` to `to` along `a`, across from `m`. */
  const blocked = (a, m, from, to, boxes, s0, s1) => boxes.some((r) => r !== s0 && r !== s1 && across(a, m, r, 0) && from <= hi(r, a) && lo(r, a) <= to);
  /* The nearest place along `a`, within `tol`, where `m` makes an even gap: between two boxes in the middle, or before
     the first or after the last of a row of them as far from it as they are from each other. */
  function gapTo(a, m, boxes, tol) {
    let r = null;
    const s = lo(m, a), end = hi(m, a), size = len(m, a);
    const row = boxes.filter((n) => across(a, m, n, 0)).sort((p, q) => lo(p, a) - lo(q, a));
    const index = new Map();
    row.forEach((b, i) => { if (!index.has(b)) index.set(b, i); });
    const offer = (start, guide, even = false) => {
      const offset = start - s, distance = Math.abs(offset);
      if (distance > tol || (r && distance >= r.distance)) return;
      r = { offset, distance, guide: { kind: 'equal-gap', axis: a, ...guide }, even };
    };
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const first = lo(boxes[i], a) <= lo(boxes[j], a) ? boxes[i] : boxes[j], second = first === boxes[i] ? boxes[j] : boxes[i];
        if (!(across(a, m, first, 2 * tol) && across(a, m, second, 2 * tol))) continue;
        const w = lo(first, a), b = hi(first, a), S = lo(second, a), M = hi(second, a);
        const k = shared(a, first, second);
        const middle = (b0) => (a === 'x' ? b0.y + b0.height / 2 : b0.x + b0.width / 2);
        const coordinate = k != null ? k : (middle(first) + middle(second)) / 2;
        const I = (b + S - size) / 2, P = I + size;
        if (I >= b && P <= S) offer(I, { coordinate, firstStart: b, firstEnd: I, secondStart: P, secondEnd: S }, true);
        const gap = S - b, O = index.has(first) ? index.get(first) : -1, J = index.has(second) ? index.get(second) : -1;
        if (gap <= 0 || O < 0 || J !== O + 1 || k == null) continue;
        const z = w - gap, A = z - size;
        if (O === 0 && end <= w + tol && !blocked(a, m, A, z, boxes, first, second)) offer(A, { coordinate: k, firstStart: z, firstEnd: w, secondStart: b, secondEnd: S });
        const N = M + gap;
        if (J === row.length - 1 && s >= M - tol && !blocked(a, m, N, N + size, boxes, first, second)) offer(N, { coordinate: k, firstStart: b, firstEnd: S, secondStart: M, secondEnd: N });
      }
    }
    return r;
  }
  /*
   * Words `object` moved by `delta`, lined up with the other words of `objects` as Codex's Sketch lines them up: on each
   * axis the nearest within `tolerance` of a start, a middle or an end of another's box, or of an even gap between them,
   * the move made that much more; `suppress` leaves an axis alone. Gives { delta, guides }, the lines that show it.
   */
  function snap({ objects, object, delta, tolerance, suppress = { x: false, y: false } }) {
    const t = Number.isFinite(tolerance) ? Math.max(tolerance, 0) : 0;
    if (t === 0) return { delta, guides: [] };
    const m = D.norm({ ...object.bounds, x: object.bounds.x + delta.x, y: object.bounds.y + delta.y });
    const boxes = objects.filter((o) => o.kind === 'text' && o.id !== object.id).map((o) => D.norm(o.bounds));
    if (!boxes.length) return { delta, guides: [] };
    const x = suppress.x ? null : nearer(gapTo('x', m, boxes, t), alignTo('x', m, boxes, t));
    const y = suppress.y ? null : nearer(gapTo('y', m, boxes, t), alignTo('y', m, boxes, t));
    return { delta: { x: delta.x + (x ? x.offset : 0), y: delta.y + (y ? y.offset : 0) }, guides: [x && x.guide, y && y.guide].filter(Boolean) };
  }

  function create({ color = '#000000', wait = (fn) => setTimeout(fn, 0), text = null, selectAfter = true } = {}) {
    const L = text || T.rough();
    let doc = D.empty();
    let tool = 'pen';
    let style = { color: String(color), width: D.PEN.width };
    let eraserSize = D.ERASER.width;
    let textSize = TEXT.width;
    let readOnly = false;
    const past = [];
    const future = [];
    let gesture = null;
    /* An eraser's path being taken out of the drawing, from its lift until each object it crossed is cut. */
    let erasing = null;
    /* The words being typed: { key, objectId, id, text, kept, bounds, style, surface, scale, selectAll }. `kept` is what
       was last made to fit, which an input method's composing does not change; `objectId` the words being typed in again. */
    let draft = null;
    let drafts = 0;
    /* The object picked, by its id. */
    let selectionId = null;
    /* The canvas's box and how many screen pixels a unit is, as the view last gave them. */
    let surface = null;
    let scale = 1;
    const subs = new Set();
    let snap0 = null;

    const changed = () => { snap0 = null; for (const fn of [...subs]) { try { fn(); } catch (_) { /* one listener's error stays its own */ } } };
    const frozenDraft = (d) => Object.freeze({ key: d.key, objectId: d.objectId, id: d.id, text: d.text, selectAll: !!d.selectAll,
      bounds: Object.freeze({ ...d.bounds }), style: Object.freeze({ ...d.style }) });
    const picked = () => (selectionId == null ? null : doc.objects.find((o) => o.id === selectionId) || null);
    /* The words being typed as a text object, for their box's handles. */
    const draftObject = () => (draft ? { id: draft.id, kind: 'text', text: draft.text, bounds: draft.bounds, style: draft.style } : null);
    const resizeAny = (o, h, p, box) => (o.kind === 'text' ? T.resizeOn(o, h, p, box, L) : D.resized(o, h, p, box));
    const handleOf = (g) => ({ x: g.current.x - g.offset.x, y: g.current.y - g.offset.y });
    /* What a move or a resize being dragged makes of its object. */
    function previewOf(g) {
      if (g.kind === 'move') return D.moved(g.object, { x: g.current.x - g.start.x, y: g.current.y - g.start.y });
      if (g.kind === 'resize') return g.moved ? resizeAny(g.object, g.handle, handleOf(g), g.box) : g.object;
      return null;
    }
    function snapshot() {
      if (snap0) return snap0;
      const g = gesture;
      const shape = g && D.isShape(g.tool) ? D.shapeFrom(g, g.box) : null;
      const preview = g && (g.kind === 'move' || g.kind === 'resize') ? previewOf(g) : null;
      const o = picked();
      snap0 = Object.freeze({ document: doc, activeTool: tool, style: Object.freeze({ ...style }), drawingWidthPx: style.width, eraserSizePx: eraserSize, textSizePx: textSize,
        canUndo: erasing ? !erasing.undone : past.length > 0 || !!draft || !!g, canRedo: erasing ? !!erasing.undone : !g && future.length > 0, hasActiveGesture: !!g, erasing: !!erasing, erasingUndone: !!erasing && erasing.undone, readOnly,
        hasPendingTextEdit: !!draft, textEdit: draft ? frozenDraft(draft) : null, selectionId: o ? o.id : null, selection: o, scale,
        selectionWidthPx: !o || o.kind === 'ink' ? null : o.kind === 'text' ? o.style.size * scale : o.style.width * scale,
        gesture: g ? Object.freeze({ tool: g.tool, kind: g.kind || 'draw', points: g.points.slice(), style: g.style, id: g.id, shape: shape ? Object.freeze(shape) : null,
          preview, guides: g.guides ? g.guides.slice() : [], handle: g.handle || null }) : null });
      return snap0;
    }

    /* The object picked made `o`'s colour the colour picked, as Codex's Sketch takes it up. */
    function adopt(o) {
      if (o && o.style && typeof o.style.color === 'string') style = { ...style, color: o.style.color };
    }
    /* The drawing with object `id` made `next`. */
    function replaced(id, next) {
      const i = doc.objects.findIndex((o) => o.id === id);
      if (i < 0) return doc;
      const list = doc.objects.slice();
      list[i] = Object.freeze(next);
      return D.withObjects(list);
    }
    /* Puts drawing `next` in place as a step of the history, of `group` when one is named, `selection` picked after it
       (what is picked now where none is given), `styleBefore` the style (colour and width) before the step (the style
       now); `apply` false keeps it undone, the step there for Redo. */
    function commit(next, { group = null, selection, styleBefore, apply = true } = {}) {
      if (next === doc) return false;
      const sel = selection === undefined ? selectionId : selection;
      const last = past[past.length - 1];
      const after = Object.freeze({ ...style });
      if (apply && group && last && last.group === group && !future.length) { last.after = next; last.selAfter = sel; last.styleAfter = after; }
      else {
        const step = { before: doc, after: next, group: group || null, selBefore: selectionId, selAfter: sel,
          styleBefore: Object.freeze({ ...(styleBefore || style) }), styleAfter: after };
        future.length = 0;
        if (!apply) { future.push(step); changed(); return true; }
        past.push(step);
      }
      future.length = 0;
      doc = next;
      selectionId = sel;
      changed();
      return true;
    }
    /* The drawing of a step put back; while the select tool is picked, what was picked with it, and with that the
       style (colour and width) as it was, as Codex's history gives them back. */
    function restore(step, which) {
      doc = step[which];
      const id = tool === 'select' ? step[which === 'before' ? 'selBefore' : 'selAfter'] : null;
      const o = id == null ? null : doc.objects.find((x) => x.id === id);
      selectionId = o ? id : null;
      if (o) style = { ...(which === 'before' ? step.styleBefore : step.styleAfter) };
    }
    /* Undo, as Codex's: a line, a shape or a move being drawn is called off first, as the whole of it; an eraser's path
       being cut, once it is lifted, is undone as it lands (Redo puts it back); else the last step. */
    function undo() {
      if (erasing) { if (erasing.undone) return false; erasing.undone = true; changed(); return true; }
      if (gesture) { cancel(); return true; }
      if (draft) commitText();
      if (!past.length) return false;
      const step = past.pop();
      future.push(step);
      restore(step, 'before');
      changed();
      return true;
    }
    /* Redo, as Codex's: it calls off a line, a shape or a move being drawn, and then redoes the step undone last. */
    function redo() {
      if (erasing) { if (!erasing.undone) return false; erasing.undone = false; changed(); return true; }
      if (gesture) cancel();
      if (draft) commitText();
      if (!future.length) return false;
      const step = future.pop();
      past.push(step);
      restore(step, 'after');
      changed();
      return true;
    }

    function setTool(t) {
      if (!TOOLS.includes(t) || t === tool) return;
      if (draft) commitText();
      if (gesture) cancel();
      if (t !== 'select') selectionId = null;
      if (t === tool) { changed(); return; }
      tool = t;
      changed();
    }
    /* The colour picked; the picked object's too, one step (of `group`, a go of the colour picker); the words being typed
       take it at once. */
    function setColor(c, { group = null } = {}) {
      if (typeof c !== 'string' || !/^#[0-9a-f]{6}$/i.test(c)) return;
      const lower = c.toLowerCase();
      const o = draft ? null : picked();
      if (o && o.style && o.style.color !== lower && !readOnly) {
        const was = { ...style };
        style = { ...style, color: lower };
        commit(replaced(o.id, { ...o, style: { ...o.style, color: lower } }), { group, styleBefore: was });
        return;
      }
      const words = draft && draft.style.color !== lower;
      if (lower === style.color.toLowerCase() && !words) return;
      style = { ...style, color: lower };
      if (words) draft = { ...draft, style: { ...draft.style, color: lower } };
      changed();
    }
    const whole = (n) => Math.round(Number(n));
    /* `n` as a width of the range `r` takes, or null. */
    const widthOf = (n, r) => { const w = whole(n); return Number.isFinite(w) && w > 0 ? D.clamp(w, r.min, r.max) : null; };
    function setWidth(n) {
      const w = widthOf(n, D.PEN);
      if (w == null || w === style.width) return;
      style = { ...style, width: w };
      changed();
    }
    function setTextSize(n) {
      const w = widthOf(n, TEXT);
      if (w == null) return;
      const words = draft && draft.style.size !== w / draft.scale;
      if (w === textSize && !words) return;
      textSize = w;
      if (words) { draft = { ...draft, style: { ...draft.style, size: w / draft.scale } }; draft.bounds = T.place(draft, L); }
      changed();
    }
    function setEraserSize(n) {
      const w = widthOf(n, D.ERASER);
      if (w == null || w === eraserSize) return;
      eraserSize = w;
      changed();
    }
    /* Words `o` at `size`, as large as fits below their top on the canvas, kept on it. */
    function sizedWords(o, size) {
      const at = (s) => T.normalize({ ...o, style: { ...o.style, size: s } }, L);
      let s = size;
      if (surface) {
        const room = Math.max(surface.y + surface.height - o.bounds.y, 0);
        const fits = (v) => at(v).bounds.height <= room;
        if (!fits(s)) {
          let low = Math.min(8, o.style.size, s);
          if (fits(low)) { let high = s; for (let i = 0; i < 16; i++) { const mid = (low + high) / 2; if (fits(mid)) low = mid; else high = mid; } }
          s = low;
        }
      }
      return T.keepOn(at(s), surface, L);
    }
    /* A line made `w` wide, as wide as keeps it on the canvas where it grows. */
    function widened(o, w) {
      if (!surface || w <= o.style.width) return w;
      const fits = (v) => { const b = D.bounds({ ...o, style: { ...o.style, width: v } }); return !b || D.contains(surface, b); };
      if (fits(w)) return w;
      if (!fits(o.style.width)) return o.style.width;
      let low = o.style.width, high = w;
      for (let i = 0; i < 16; i++) { const mid = (low + high) / 2; if (fits(mid)) low = mid; else high = mid; }
      return low;
    }
    /* The picked object's width, or its words' size, `px` screen pixels: one step, of `group` (one drag of the slider).
       An ink has none. */
    function setPickedSize(px, { group = null } = {}) {
      const o = picked();
      const v = Number(px) / scale;
      if (!o || readOnly || draft || o.kind === 'ink' || !(v > 0)) return false;
      const next = o.kind === 'text' ? sizedWords(o, v) : { ...o, style: { ...o.style, width: widened(o, v) } };
      if (JSON.stringify(next) === JSON.stringify(o)) return false;
      return commit(replaced(o.id, next), { group });
    }
    function setReadOnly(on) {
      if (readOnly === !!on) return;
      readOnly = !!on;
      if (readOnly && draft) commitText();
      if (readOnly && gesture) cancel();
      else changed();
    }
    /* The canvas's box and how many screen pixels a unit is. */
    function setSurface(box, s) {
      surface = box ? { x: box.x, y: box.y, width: box.width, height: box.height } : null;
      if (Number.isFinite(s) && s > 0 && s !== scale) { scale = s; changed(); }
    }

    /* ---------- picking ---------- */

    const tolerances = (s, pointerType) => ({ tolerance: PICK.object / s, handle: (pointerType === 'touch' ? PICK.touch : PICK.handle) / s, spacing: PICK.spacing / s });
    /* The topmost object at `at` within `tol`: words near their letters first, then the others near what they draw. */
    function objectAt(at, tol) {
      for (let i = doc.objects.length - 1; i >= 0; i--) { const o = doc.objects[i]; if (o.kind === 'text' && D.hits(o, at, tol) && T.onWords(o, at, 2 * tol, L)) return o; }
      for (let i = doc.objects.length - 1; i >= 0; i--) { const o = doc.objects[i]; if (o.kind !== 'text' && D.hits(o, at, tol)) return o; }
      return null;
    }
    /* What a press of the select tool at `at` does: resizes the picked object by a handle, moves the picked object or the
       one under it, or lets the picked one go. */
    function pickAt(at, t) {
      const o = picked();
      if (o) {
        const h = D.handleAt(o, at, t.handle, t.spacing);
        if (h) { const hp = D.handlePoint(o, h); return { kind: 'resize', object: o, handle: h, offset: hp ? { x: at.x - hp.x, y: at.y - hp.y } : { x: 0, y: 0 } }; }
        if (o.kind === 'line' || o.kind === 'arrow' ? D.hits(o, at, t.tolerance) : D.isIn(at, D.bounds(o))) return { kind: 'move', object: o };
      }
      const hit = objectAt(at, t.tolerance);
      return hit ? { kind: 'move', object: hit } : { kind: 'clear' };
    }
    /* The empty new box's handle at `at`, which resizes it. */
    function draftHandleAt(at, t) {
      if (!draft || draft.objectId != null || draft.text !== '') return null;
      const h = D.handleAt(draftObject(), at, t.handle, t.spacing);
      return h && h !== 'start' && h !== 'end' ? h : null;
    }
    function select(id) {
      const o = doc.objects.find((x) => x.id === id);
      if (!o || erasing) return false;
      if (gesture) gesture = null;
      adopt(o);
      selectionId = id;
      changed();
      return true;
    }
    function clearSelection() {
      if (selectionId == null) return false;
      selectionId = null;
      changed();
      return true;
    }
    /* The picked object taken away, one step. */
    function deleteSelection() {
      const o = picked();
      if (!o || readOnly || gesture || erasing) return false;
      return commit(D.withObjects(doc.objects.filter((x) => x.id !== o.id)), { selection: null });
    }
    /* The picked object moved by `d` ({ x, y }) screen pixels, kept on the canvas: one step, of `group` (a run of the
       arrow keys). A canvas drawn larger or smaller than its units takes as many units as make those pixels, as a
       paste's offset does, so a key moves it the same on the screen whatever the canvas's size. */
    function nudge(d, { group = null } = {}) {
      const o = picked();
      if (!o || tool !== 'select' || readOnly || gesture || erasing || draft) return false;
      const next = D.moved(o, D.keptIn(o, { x: d.x / scale, y: d.y / scale }, surface));
      if (next === o) return false;
      return commit(replaced(o.id, next), { group });
    }
    /* A copy of `o` added 12 screen pixels off it (back the other way where that would leave the canvas), picked; gives
       its id. */
    function paste(o) {
      if (!o || readOnly || erasing || !o.kind) return null;
      if (draft) commitText();
      gesture = null;
      const off = PICK.paste / scale;
      const copy = { ...o, id: D.newId() };
      let next = D.moved(copy, D.pasteShift(copy, { x: off, y: off }, surface));
      if (next.kind === 'text') next = T.keepOn(T.normalize(next, L), surface, L);
      const was = { ...style };
      if (selectAfter) { adopt(next); tool = 'select'; }
      commit(D.withObjects([...doc.objects, Object.freeze(next)]), { selection: selectAfter ? next.id : selectionId, styleBefore: was });
      return next.id;
    }
    /* The object a press of the select tool at `p` would move or resize, or null. */
    const targetAt = (p) => { const got = pickAt(p, tolerances(scale)); return got.kind === 'clear' ? null : got.object; };
    /* The pointer at `p` over the canvas: what it looks like there, or null where the view says. */
    function cursorAt(p, pointerType = 'mouse') {
      const g = gesture;
      if (g && g.kind === 'move') return 'grabbing';
      if (g && (g.kind === 'resize' || g.kind === 'draft')) {
        const pt = handleOf(g);
        return handleCursor(g.object.kind === 'text' ? T.wordsHandle(g.object, g.handle, pt) : D.resizedHandle(g.object, g.handle, pt));
      }
      if (g || readOnly || !p) return null;
      const t = tolerances(scale, pointerType);
      const dh = draftHandleAt(p, t);
      if (dh) return handleCursor(dh);
      if (tool !== 'select') return null;
      const got = pickAt(p, t);
      return got.kind === 'resize' ? handleCursor(got.handle) : got.kind === 'move' ? 'grab' : 'default';
    }

    /* ---------- words ---------- */

    /* A box to type in at `point` on canvas `box`, `s` screen pixels a unit. */
    function beginText(point, box, s) {
      const size = textSize / s;
      selectionId = null;
      draft = { key: ++drafts, objectId: null, id: D.newId(), text: '', kept: '', bounds: T.newBox(point, box, size, s), style: { color: style.color, size }, surface: box, scale: s, selectAll: false };
      changed();
    }
    /* Words `id` already on the canvas opened to type in again, picked while they are; `selectAll` has the field's words
       selected (a double click), else its caret at their end. */
    function editText(id, box = surface, s = scale, { selectAll = false } = {}) {
      const o = doc.objects.find((x) => x.id === id && x.kind === 'text');
      if (!o || readOnly) return false;
      if (draft) commitText();
      selectionId = id;
      adopt(o);
      draft = { key: ++drafts, objectId: id, id, text: o.text, kept: o.text, bounds: { ...o.bounds }, style: { ...o.style }, surface: box, scale: s, selectAll: !!selectAll };
      changed();
      return true;
    }
    /* The picked words opened to type in again (Enter, a double click). */
    const editPicked = (opts) => { const o = picked(); return !!o && o.kind === 'text' && !gesture && editText(o.id, surface, scale, opts); };
    /* What is typed, `value`: taken whole while an input method composes, else as much of it as fits. Gives what it took. */
    function setText(value, { whole: all = false } = {}) {
      const v = String(value == null ? '' : value).replace(/\r\n?/g, '\n');
      if (!draft) return v;
      const took = all ? v : T.fit({ candidate: v, current: draft.kept, draft }, L);
      const kept = all ? draft.kept : took;
      if (took === draft.text && kept === draft.kept) return took;
      draft = { ...draft, text: took, kept };
      draft.bounds = T.place(draft, L);
      changed();
      return took;
    }
    /* The words put on the canvas, as one step; with nothing in them none, and words typed in again taken away. The select
       tool is picked then, and the words with it. */
    /* The words being typed `d` as a text object, null with nothing in them, and the drawing with them put on it. */
    const wordsOf = (d) => (d.text.length ? Object.freeze({ id: d.id, kind: 'text', text: d.text, bounds: Object.freeze(T.place(d, L)),
      style: Object.freeze({ color: d.style.color, size: d.style.size }) }) : null);
    function withWords(d, words) {
      if (d.objectId != null) {
        const i = doc.objects.findIndex((o) => o.id === d.objectId);
        if (i < 0 || (words && JSON.stringify(words) === JSON.stringify(doc.objects[i]))) return doc;
        const list = doc.objects.slice();
        if (words) list[i] = words; else list.splice(i, 1);
        return D.withObjects(list);
      }
      return words ? D.withObjects([...doc.objects, words]) : doc;
    }
    /* The drawing as it is with the words being typed put on it, as Codex's editor asks whether a drawing changed. */
    const effectiveDocument = () => (draft ? withWords(draft, wordsOf(draft)) : doc);
    function commitText() {
      if (!draft) return false;
      const d = draft;
      draft = null;
      if (gesture && gesture.kind === 'draft') gesture = null;
      const words = wordsOf(d);
      const next = withWords(d, words);
      const was = { ...style };
      if (selectAfter) tool = 'select';
      const sel = words ? words.id : d.objectId != null && selectionId === d.objectId ? null : selectionId;
      if (words) adopt(words);
      if (next !== doc) commit(next, { selection: sel, styleBefore: was });
      else { selectionId = sel; changed(); }
      return true;
    }
    function cancelText() {
      if (!draft) return false;
      draft = null;
      if (gesture && gesture.kind === 'draft') gesture = null;
      changed();
      return true;
    }

    /*
     * The pointer, in the drawing's units: `p` { pointerId, x, y, client: { x, y }, time, pointerType, pressure,
     * shiftKey, altKey } and `box`, the canvas's bounds, which points are held in. `scale` is how many screen pixels a
     * unit is. With the text tool it gives 'text': the press opened a box to type in, or 'picked': it picked words.
     */
    function down(p, box, sc = 1) {
      if (gesture || erasing || readOnly) return false;
      const s = Number.isFinite(sc) && sc > 0 ? sc : 1;
      scale = s;
      surface = box ? { x: box.x, y: box.y, width: box.width, height: box.height } : surface;
      const at = D.inside({ x: p.x, y: p.y }, box);
      const t = tolerances(s, p.pointerType);
      if (draft) {
        const h = draftHandleAt(at, t);
        if (h) {
          const o = draftObject(), hp = D.handlePoint(o, h);
          gesture = { kind: 'draft', tool: 'text', pointerId: p.pointerId, id: o.id, points: [], handle: h, object: o, offset: { x: at.x - hp.x, y: at.y - hp.y },
            current: at, moved: false, box, scale: s, was: { bounds: draft.bounds, size: draft.style.size, textSize } };
          changed();
          return true;
        }
        commitText();
      }
      if (tool === 'text') {
        const hit = objectAt(at, t.tolerance);
        if (hit && hit.kind === 'text') { tool = 'select'; select(hit.id); return 'picked'; }
        beginText(at, box, s);
        return 'text';
      }
      if (tool === 'select') {
        const got = pickAt(at, t);
        if (got.kind === 'clear') { selectionId = null; changed(); return true; }
        if (got.object.id !== selectionId) { selectionId = got.object.id; adopt(got.object); }
        const g = { kind: got.kind, tool: 'select', pointerId: p.pointerId, id: got.object.id, points: [], object: got.object, start: at, current: at, moved: false, box, scale: s, guides: [] };
        if (got.kind === 'resize') Object.assign(g, { handle: got.handle, offset: got.offset });
        else {
          const lined = got.object.kind === 'text' ? snap({ objects: doc.objects, object: got.object, delta: { x: 0, y: 0 }, tolerance: PICK.snap / s }) : { guides: [] };
          const on = (a) => lined.guides.some((x) => x.axis === a);
          Object.assign(g, { initial: { x: on('x') ? lined.delta.x : null, y: on('y') ? lined.delta.y : null }, released: { x: false, y: false } });
        }
        gesture = g;
        changed();
        return true;
      }
      if (D.isShape(tool)) {
        gesture = { pointerId: p.pointerId, tool, id: D.newId(), points: [at], start: at, current: at, shift: p.shiftKey === true, box, scale: s,
          style: { color: style.color, width: style.width / s } };
        changed();
        return true;
      }
      const pressure = tool === 'pen' ? D.startPressure(sample(p)) : null;
      const first = pressure ? { ...at, pressure: pressure.pressure } : at;
      gesture = { pointerId: p.pointerId, tool, id: D.newId(), points: [first], box, scale: s, outside: false, pressure,
        style: tool === 'eraser' ? { color: style.color, width: eraserSize / s } : { color: style.color, width: style.width / s } };
      changed();
      return true;
    }
    const sample = (p) => ({ x: p.client ? p.client.x : p.x, y: p.client ? p.client.y : p.y, time: p.time, pointerType: p.pointerType, pressure: p.pressure });
    /* A move or a resize dragged to `p`: nothing until it has gone a fifth of the object tolerance; words moved line up. */
    function drag(g, p) {
      const at = { x: p.x, y: p.y };
      if (!g.moved && D.dist(g.current, at) <= PICK.still * PICK.object / g.scale) return;
      g.moved = true;
      if (g.kind !== 'move') {
        g.current = at;
        if (g.kind === 'draft' && draft) {
          const W = g.box ? g.box.width : Infinity, H = g.box ? g.box.height : Infinity;
          const pt = { x: D.clamp(at.x - g.offset.x, 0, W), y: D.clamp(at.y - g.offset.y, 0, H) };
          const o = T.resizeOn(g.object, g.handle, pt, g.box, L);
          draft = { ...draft, bounds: { ...o.bounds }, style: { ...draft.style, size: o.style.size } };
          textSize = o.style.size * draft.scale;
        }
        return;
      }
      const tol = PICK.snap / g.scale;
      const a = D.keptIn(g.object, { x: at.x - g.start.x, y: at.y - g.start.y }, g.box);
      g.released = { x: g.released.x || (g.initial.x != null && Math.abs(a.x - g.initial.x) > tol), y: g.released.y || (g.initial.y != null && Math.abs(a.y - g.initial.y) > tol) };
      const lined = g.object.kind === 'text' && p.altKey !== true
        ? snap({ objects: doc.objects, object: g.object, delta: a, tolerance: tol, suppress: { x: g.initial.x != null && !g.released.x, y: g.initial.y != null && !g.released.y } })
        : { delta: a, guides: [] };
      const u = D.keptIn(g.object, lined.delta, g.box);
      g.current = { x: g.start.x + u.x, y: g.start.y + u.y };
      g.guides = lined.guides.filter((x) => (x.axis === 'x' ? lined.delta.x === u.x : lined.delta.y === u.y));
    }
    function move(p) {
      if (!gesture || p.pointerId !== gesture.pointerId) return false;
      const g = gesture;
      if (g.kind) { drag(g, p); changed(); return true; }
      if (D.isShape(g.tool)) {
        const at = D.inside({ x: p.x, y: p.y }, g.box);
        const shift = p.shiftKey === true;
        if (at.x === g.current.x && at.y === g.current.y && shift === g.shift) return true;
        g.current = at;
        g.shift = shift;
        changed();
        return true;
      }
      if (!D.isIn(p, g.box)) { g.outside = true; return true; }
      const back = g.outside;
      let at = D.inside({ x: p.x, y: p.y }, g.box);
      if (g.tool === 'pen' && g.pressure) {
        g.pressure = back ? D.startPressure(sample(p)) : D.nextPressure(g.pressure, sample(p), g.style.width * g.scale);
        at = { ...at, pressure: g.pressure.pressure };
      }
      if (back) { g.points.push({ ...at, breakBefore: true }); g.outside = false; changed(); return true; }
      const last = g.points[g.points.length - 1];
      if (D.dist(last, at) >= D.MIN_STEP / g.scale) {
        if (g.tool === 'pen' && g.points.length === 1 && g.pressure && g.pressure.source === 'speed') g.points[0] = { ...last, pressure: at.pressure };
        g.points.push(at);
      } else if (g.tool === 'pen' && at.pressure != null && at.pressure !== last.pressure) g.points[g.points.length - 1] = { ...last, pressure: at.pressure };
      else return true;
      changed();
      return true;
    }
    /* The pointer `pointerId` lifted, at `p` where it is known. */
    function up(pointerId, p = null) {
      if (!gesture || (pointerId != null && pointerId !== gesture.pointerId)) return false;
      const g = gesture;
      if (g.kind) {
        if (p && !g.moved && D.dist(g.current, p) > PICK.still * PICK.object / g.scale) drag(g, p);
        gesture = null;
        const next = g.kind === 'draft' ? null : previewOf(g);
        if (!next || next === g.object || JSON.stringify(next) === JSON.stringify(g.object)) { changed(); return true; }
        const was = { ...style };
        adopt(next);
        commit(replaced(g.object.id, next), { styleBefore: was });
        return true;
      }
      gesture = null;
      if (D.isShape(g.tool)) {
        const shape = D.shapeFrom(g, g.box);
        if (!shape || D.tooSmall(shape, D.LEAST_SHAPE / g.scale)) { changed(); return true; }
        const done = D.finishShape(shape);
        if (selectAfter) tool = 'select';
        commit(D.withObjects([...doc.objects, done]), { selection: selectAfter ? done.id : selectionId });
        return true;
      }
      if (g.tool === 'pen') {
        const stroke = D.finishStroke({ id: g.id, points: g.points, style: g.style, speed: !!g.pressure && g.pressure.source === 'speed' });
        commit(D.withObjects([...doc.objects, stroke]));
        return true;
      }
      erase(g);
      return true;
    }
    function cancel() {
      if (!gesture) return false;
      const g = gesture;
      gesture = null;
      if (g.kind === 'draft' && draft) { draft = { ...draft, bounds: g.was.bounds, style: { ...draft.style, size: g.was.size } }; textSize = g.was.textSize; }
      changed();
      return true;
    }
    /* The eraser's path `g` taken out of the objects it crossed, one at a time, the page's turn given back between them. */
    function erase(g) {
      const area = E.eraserArea(g.points, g.style.width);
      const box = E.areaBox(area);
      const start = doc;
      const objects = start.objects.slice();
      const job = { points: g.points, width: g.style.width, undone: false };
      erasing = job;
      changed();
      let i = 0;
      let touched = false;
      const step = () => {
        if (erasing !== job) return;
        while (i < objects.length) {
          const o = objects[i];
          const near = D.meets(D.bounds(o), box);
          const left = !near ? null : o.kind === 'text' ? (T.erasedBy(o, job.points, job.width, L) ? [] : null) : E.eraseOne(o, area, box);
          if (left) {
            objects.splice(i, 1, ...left);
            i += left.length;
            touched = true;
            wait(step);
            return;
          }
          i += 1;
        }
        erasing = null;
        if (touched && doc === start) commit(D.withObjects(objects), { apply: !job.undone });
        else changed();
      };
      step();
    }

    /* Whether the drawing is empty, the line being drawn left out and words being typed counted. */
    const isEmpty = () => doc.objects.length === 0 && !(draft && draft.text.length);
    /* Whether a shape drawn and words put down are picked with the select tool after (the square box), or the tool kept
       (the drawer, which has no select tool). */
    const setSelectAfter = (on) => { selectAfter = on !== false; };
    /* The drawing, put in place of the one being edited, its history cleared. */
    function replaceDocument(next) {
      gesture = null;
      erasing = null;
      draft = null;
      selectionId = null;
      doc = next && Array.isArray(next.objects) ? next : D.empty();
      past.length = 0;
      future.length = 0;
      changed();
    }

    return {
      getSnapshot: snapshot,
      subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
      setTool, setColor, setWidth, setTextSize, setEraserSize, setPickedSize, setReadOnly, setSurface, setSelectAfter, commit, undo, redo, down, move, up, cancel,
      isEmpty, effectiveDocument, replaceDocument, beginText, editText, editPicked, setText, commitText, cancelText, select, clearSelection, deleteSelection, nudge, paste,
      objectAt: (p, tol = PICK.object / scale) => objectAt(p, tol), targetAt, cursorAt, picked, layout: L,
    };
  }

  return { TOOLS, TEXT, PICK, widthRange, handleCursor, snap, create };
}));
