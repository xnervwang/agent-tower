// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Sketch editor's state, apart from the page: the drawing (media/sketch-doc.js), the tool and its style, the line
 * being drawn and the history, as Codex's sketch engine keeps them. media/sketch-view.js feeds it the pointer and
 * draws what it holds; media/sketch-ui.js puts the buttons on it.
 *
 * The pen and the eraser are drawn with the pointer. A pointer that leaves the canvas while drawing stops adding to the
 * line, and where it comes back the line goes on in a new piece; points are held inside the canvas. A pen line ends as
 * one step of the history; an eraser's path is taken out of the lines it crossed once it is lifted (sketch-erase.js),
 * one line at a time with the page's turn given back between them, and that is one step too.
 *
 * The history has every step's drawing before and after it. A step of a named group (`group`) that follows the last
 * step of the same group, with nothing undone in between, joins it, so that a run of changes made as one (a colour
 * picked in one go of the colour picker) undoes at once. Nothing is left out of the history however long it gets: a
 * step keeps only the objects it changed, the others shared with the drawing before it.
 *
 *   create({ color })   the editor of a new drawing, its line `color` (#rrggbb)
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./sketch-doc.js') : root.ChatSketchDoc, node ? require('./sketch-erase.js') : root.ChatSketchErase);
  if (node) module.exports = api;
  else root.ChatSketchEditor = api;
}(typeof self !== 'undefined' ? self : this, (D, E) => {
  const TOOLS = Object.freeze(['pen', 'eraser']);
  /* The ranges a tool's width slider takes, taking in a width outside it (sketch-ui.js): the pen's or the eraser's. */
  function widthRange(tool, width) {
    const r = tool === 'eraser' ? D.ERASER : D.PEN;
    return { min: Math.min(r.min, width), max: Math.max(r.max, width) };
  }

  function create({ color = '#000000', wait = (fn) => setTimeout(fn, 0) } = {}) {
    let doc = D.empty();
    let tool = 'pen';
    let style = { color: String(color), width: D.PEN.width };
    let eraserSize = D.ERASER.width;
    let readOnly = false;
    const past = [];
    const future = [];
    let gesture = null;
    /* An eraser's path being taken out of the drawing, from its lift until each line it crossed is cut. */
    let erasing = null;
    const subs = new Set();
    let snap = null;

    const changed = () => { snap = null; for (const fn of [...subs]) { try { fn(); } catch (_) { /* one listener's error stays its own */ } } };
    function snapshot() {
      if (snap) return snap;
      snap = Object.freeze({ document: doc, activeTool: tool, style: Object.freeze({ ...style }), drawingWidthPx: style.width, eraserSizePx: eraserSize,
        canUndo: past.length > 0 && !erasing, canRedo: future.length > 0 && !erasing, hasActiveGesture: !!gesture, erasing: !!erasing, readOnly,
        gesture: gesture ? Object.freeze({ tool: gesture.tool, points: gesture.points.slice(), style: gesture.style, id: gesture.id }) : null });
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
      if (gesture || erasing || !past.length) return false;
      const step = past.pop();
      future.push(step);
      doc = step.before;
      changed();
      return true;
    }
    function redo() {
      if (gesture || erasing || !future.length) return false;
      const step = future.pop();
      past.push(step);
      doc = step.after;
      changed();
      return true;
    }

    function setTool(t) {
      if (!TOOLS.includes(t) || t === tool) return;
      if (gesture) cancel();
      tool = t;
      changed();
    }
    function setColor(c) {
      if (typeof c !== 'string' || !/^#[0-9a-f]{6}$/i.test(c) || c.toLowerCase() === style.color.toLowerCase()) return;
      style = { ...style, color: c.toLowerCase() };
      changed();
    }
    const whole = (n) => Math.round(Number(n));
    function setWidth(n) {
      const w = whole(n);
      if (!Number.isFinite(w) || w <= 0 || w === style.width) return;
      style = { ...style, width: w };
      changed();
    }
    function setEraserSize(n) {
      const w = whole(n);
      if (!Number.isFinite(w) || w <= 0 || w === eraserSize) return;
      eraserSize = w;
      changed();
    }
    function setReadOnly(on) {
      if (readOnly === !!on) return;
      readOnly = !!on;
      if (readOnly && gesture) cancel();
      else changed();
    }

    /*
     * The pointer, in the drawing's units: `p` { pointerId, x, y, client: { x, y }, time, pointerType, pressure } and
     * `box`, the canvas's bounds, which points are held in. `scale` is how many screen pixels a unit is.
     */
    function down(p, box, scale = 1) {
      if (gesture || erasing || readOnly) return false;
      const s = Number.isFinite(scale) && scale > 0 ? scale : 1;
      const at = D.inside({ x: p.x, y: p.y }, box);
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
    /* The eraser's path `g` taken out of the lines it crossed, one at a time, the page's turn given back between them. */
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

    /* Whether the drawing is empty, the line being drawn left out. */
    const isEmpty = () => doc.objects.length === 0;
    /* The drawing, put in place of the one being edited, its history cleared. */
    function replaceDocument(next) {
      gesture = null;
      erasing = null;
      doc = next && Array.isArray(next.objects) ? next : D.empty();
      past.length = 0;
      future.length = 0;
      changed();
    }

    return {
      getSnapshot: snapshot,
      subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
      setTool, setColor, setWidth, setEraserSize, setReadOnly, commit, undo, redo, down, move, up, cancel, isEmpty, replaceDocument,
    };
  }

  return { TOOLS, widthRange, create };
}));
