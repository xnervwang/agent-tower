// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Sketch editor's state, apart from the page: the drawing (media/sketch-doc.js), the tool and its style, the line
 * or shape being drawn, the words being typed and the history, as Codex's sketch engine keeps them.
 * media/sketch-view.js feeds it the pointer and draws what it holds; media/sketch-ui.js puts the buttons on it.
 *
 * The pen and the eraser are drawn with the pointer. A pointer that leaves the canvas while drawing stops adding to the
 * line, and where it comes back the line goes on in a new piece; points are held inside the canvas. A pen line ends as
 * one step of the history; an eraser's path is taken out of the lines and shapes it crossed once it is lifted
 * (sketch-erase.js), one at a time with the page's turn given back between them, and that is one step too.
 *
 * A shape (sketch-doc.js SHAPES) is dragged from one corner, or one end, to the other, inside the canvas with its line;
 * with Shift held as the pointer moves it is a square, a circle or a line at a multiple of 45 degrees (constrain). One
 * smaller than 2 screen pixels when it is let go is not drawn. The shape's tool stays picked after it, as in the drawer
 * of Codex's Sketch, which has no tool to select with.
 *
 * The text tool's press puts a box there to type in (media/sketch-text.js newBox); a press on words already there
 * opens them to type in again. What is typed is held apart from the drawing until it is put on the canvas, as one step
 * of the history: by a press on the canvas, Esc, another tool, Undo or Redo, attaching, or the field losing the focus.
 * Words with nothing in them are not kept. The colour and the text size picked while typing are the words' own at once.
 *
 * The pen and the shapes share a width (2–48, 12 first), the text its size (8–128, 24 first) and the eraser its size
 * (4–96, 32 first), as Codex's Sketch has them; one colour is shared by all.
 *
 * The history has every step's drawing before and after it. A step of a named group (`group`) that follows the last
 * step of the same group, with nothing undone in between, joins it, so that a run of changes made as one (a colour
 * picked in one go of the colour picker) undoes at once. Nothing is left out of the history however long it gets: a
 * step keeps only the objects it changed, the others shared with the drawing before it.
 *
 *   create({ color, wait, text })   the editor of a new drawing, its line `color` (#rrggbb); `text` lays words out
 *                                   (sketch-text.js layouter; rough widths where none is given)
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./sketch-doc.js') : root.ChatSketchDoc, node ? require('./sketch-erase.js') : root.ChatSketchErase,
    node ? require('./sketch-text.js') : root.ChatSketchText);
  if (node) module.exports = api;
  else root.ChatSketchEditor = api;
}(typeof self !== 'undefined' ? self : this, (D, E, T) => {
  const TOOLS = Object.freeze(['pen', 'text', ...D.SHAPES, 'eraser']);
  const TEXT = Object.freeze({ min: T.SIZE.min, max: T.SIZE.max, width: T.SIZE.size });
  /* The range a tool's width slider takes, taking in a width outside it (sketch-ui.js): the pen's and the shapes', the
     text's or the eraser's. */
  const rangeOf = (tool) => (tool === 'eraser' ? D.ERASER : tool === 'text' ? TEXT : D.PEN);
  function widthRange(tool, width) {
    const r = rangeOf(tool);
    return { min: Math.min(r.min, width), max: Math.max(r.max, width) };
  }

  function create({ color = '#000000', wait = (fn) => setTimeout(fn, 0), text = null } = {}) {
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
    /* The words being typed: { key, objectId, id, text, kept, bounds, style, surface, scale }. `kept` is what was last
       made to fit, which an input method's composing does not change; `objectId` the words being typed in again. */
    let draft = null;
    let drafts = 0;
    const subs = new Set();
    let snap = null;

    const changed = () => { snap = null; for (const fn of [...subs]) { try { fn(); } catch (_) { /* one listener's error stays its own */ } } };
    const frozenDraft = (d) => Object.freeze({ key: d.key, objectId: d.objectId, id: d.id, text: d.text, bounds: Object.freeze({ ...d.bounds }), style: Object.freeze({ ...d.style }) });
    function snapshot() {
      if (snap) return snap;
      const g = gesture;
      const shape = g && D.isShape(g.tool) ? D.shapeFrom(g, g.box) : null;
      snap = Object.freeze({ document: doc, activeTool: tool, style: Object.freeze({ ...style }), drawingWidthPx: style.width, eraserSizePx: eraserSize, textSizePx: textSize,
        canUndo: (past.length > 0 || !!draft) && !erasing, canRedo: future.length > 0 && !erasing, hasActiveGesture: !!g, erasing: !!erasing, readOnly,
        hasPendingTextEdit: !!draft, textEdit: draft ? frozenDraft(draft) : null,
        gesture: g ? Object.freeze({ tool: g.tool, points: g.points.slice(), style: g.style, id: g.id, shape: shape ? Object.freeze(shape) : null }) : null });
      return snap;
    }

    /* Puts drawing `next` in place as a step of the history, of `group` when one is named. */
    function commit(next, { group = null } = {}) {
      if (next === doc) return;
      const last = past[past.length - 1];
      if (group && last && last.group === group && !future.length) last.after = next;
      else past.push({ before: doc, after: next, group: group || null });
      future.length = 0;
      doc = next;
      changed();
    }
    function undo() {
      if (gesture || erasing) return false;
      if (draft) commitText();
      if (!past.length) return false;
      const step = past.pop();
      future.push(step);
      doc = step.before;
      changed();
      return true;
    }
    function redo() {
      if (gesture || erasing) return false;
      if (draft) commitText();
      if (!future.length) return false;
      const step = future.pop();
      past.push(step);
      doc = step.after;
      changed();
      return true;
    }

    function setTool(t) {
      if (!TOOLS.includes(t) || t === tool) return;
      if (draft) commitText();
      if (gesture) cancel();
      tool = t;
      changed();
    }
    function setColor(c) {
      if (typeof c !== 'string' || !/^#[0-9a-f]{6}$/i.test(c)) return;
      const lower = c.toLowerCase();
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
    function setReadOnly(on) {
      if (readOnly === !!on) return;
      readOnly = !!on;
      if (readOnly && draft) commitText();
      if (readOnly && gesture) cancel();
      else changed();
    }

    /* ---------- words ---------- */

    /* A box to type in at `point` on canvas `box`, `s` screen pixels a unit. */
    function beginText(point, box, s) {
      const size = textSize / s;
      draft = { key: ++drafts, objectId: null, id: D.newId(), text: '', kept: '', bounds: T.newBox(point, box, size, s), style: { color: style.color, size }, surface: box, scale: s };
      changed();
    }
    /* Words `id` already on the canvas opened to type in again. */
    function editText(id, box, s) {
      const o = doc.objects.find((x) => x.id === id && x.kind === 'text');
      if (!o) return false;
      draft = { key: ++drafts, objectId: id, id, text: o.text, kept: o.text, bounds: { ...o.bounds }, style: { ...o.style }, surface: box, scale: s };
      changed();
      return true;
    }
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
    /* The words put on the canvas, as one step; with nothing in them none, and words typed in again taken away. */
    function commitText() {
      if (!draft) return false;
      const d = draft;
      draft = null;
      const words = d.text.length ? Object.freeze({ id: d.id, kind: 'text', text: d.text, bounds: Object.freeze(T.place(d, L)),
        style: Object.freeze({ color: d.style.color, size: d.style.size }) }) : null;
      let next = doc;
      if (d.objectId != null) {
        const i = doc.objects.findIndex((o) => o.id === d.objectId);
        if (i >= 0 && !(words && JSON.stringify(words) === JSON.stringify(doc.objects[i]))) {
          const list = doc.objects.slice();
          if (words) list[i] = words; else list.splice(i, 1);
          next = D.withObjects(list);
        }
      } else if (words) next = D.withObjects([...doc.objects, words]);
      if (next !== doc) commit(next); else changed();
      return true;
    }
    function cancelText() {
      if (!draft) return false;
      draft = null;
      changed();
      return true;
    }

    /*
     * The pointer, in the drawing's units: `p` { pointerId, x, y, client: { x, y }, time, pointerType, pressure,
     * shiftKey } and `box`, the canvas's bounds, which points are held in. `scale` is how many screen pixels a unit is.
     * With the text tool it gives 'text': the press put words on the canvas, or opened a box to type in.
     */
    function down(p, box, scale = 1) {
      if (gesture || erasing || readOnly) return false;
      const s = Number.isFinite(scale) && scale > 0 ? scale : 1;
      const at = D.inside({ x: p.x, y: p.y }, box);
      if (tool === 'text') {
        if (draft) { commitText(); return 'text'; }
        const hit = doc.objects.slice().reverse().find((o) => D.onText(o, at));
        if (!hit || !editText(hit.id, box, s)) beginText(at, box, s);
        return 'text';
      }
      if (draft) commitText();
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
    function move(p) {
      if (!gesture || p.pointerId !== gesture.pointerId) return false;
      const g = gesture;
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
    function up(pointerId) {
      if (!gesture || (pointerId != null && pointerId !== gesture.pointerId)) return false;
      const g = gesture;
      gesture = null;
      if (D.isShape(g.tool)) {
        const shape = D.shapeFrom(g, g.box);
        if (!shape || D.tooSmall(shape, D.LEAST_SHAPE / g.scale)) { changed(); return true; }
        commit(D.withObjects([...doc.objects, D.finishShape(shape)]));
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
      gesture = null;
      changed();
      return true;
    }
    /* The eraser's path `g` taken out of the objects it crossed, one at a time, the page's turn given back between them. */
    function erase(g) {
      const area = E.eraserArea(g.points, g.style.width);
      const box = E.areaBox(area);
      const start = doc;
      const objects = start.objects.slice();
      const job = { points: g.points, width: g.style.width };
      erasing = job;
      changed();
      let i = 0;
      let touched = false;
      const step = () => {
        if (erasing !== job) return;
        while (i < objects.length) {
          const o = objects[i];
          const left = D.meets(D.bounds(o), box) ? E.eraseOne(o, area, box) : null;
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
        if (touched && doc === start) commit(D.withObjects(objects));
        else changed();
      };
      step();
    }

    /* Whether the drawing is empty, the line being drawn left out and words being typed counted. */
    const isEmpty = () => doc.objects.length === 0 && !(draft && draft.text.length);
    /* The drawing, put in place of the one being edited, its history cleared. */
    function replaceDocument(next) {
      gesture = null;
      erasing = null;
      draft = null;
      doc = next && Array.isArray(next.objects) ? next : D.empty();
      past.length = 0;
      future.length = 0;
      changed();
    }

    return {
      getSnapshot: snapshot,
      subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
      setTool, setColor, setWidth, setTextSize, setEraserSize, setReadOnly, commit, undo, redo, down, move, up, cancel, isEmpty, replaceDocument,
      beginText, editText, setText, commitText, cancelText, layout: L,
    };
  }

  return { TOOLS, TEXT, widthRange, create };
}));
