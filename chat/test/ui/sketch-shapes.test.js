// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Sketch editor's shapes (media/sketch-doc.js, drawn by media/sketch-view.js, drawn with by
 * media/sketch-editor.js, erased by media/sketch-erase.js), as Codex's Sketch has them: each outline in the box it is
 * dragged over, Shift making a square or a line at 45 degrees, an arrow's head, the canvas holding a shape and its
 * line, and a shape too small to keep. The window step sketch-tools draws each from the menu.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../../media/sketch-doc.js');
const Ed = require('../../media/sketch-editor.js');
const E = require('../../media/sketch-erase.js');
const V = require('../../media/sketch-view.js');

const BOX = { x: 0, y: 0, width: 400, height: 300 };
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const style = { color: '#000000', width: 4 };

test('the eight shapes in the order Codex\'s Sketch lists them, six of them drawn in a box', () => {
  assert.deepEqual(D.SHAPES, ['line', 'arrow', 'rectangle', 'ellipse', 'triangle', 'diamond', 'star', 'heart']);
  assert.deepEqual(D.BOXED, ['rectangle', 'ellipse', 'triangle', 'diamond', 'star', 'heart']);
  assert.ok(D.SHAPES.every((k) => Ed.TOOLS.includes(k)));
});

test('a triangle, a diamond, a star and a heart are their corners in the box, the star ten of them 0.45 in', () => {
  const b = { x: 10, y: 20, width: 100, height: 80 };
  assert.deepEqual(D.shapePoints('triangle', b), [{ x: 60, y: 20 }, { x: 110, y: 100 }, { x: 10, y: 100 }]);
  assert.deepEqual(D.shapePoints('diamond', b), [{ x: 60, y: 20 }, { x: 110, y: 60 }, { x: 60, y: 100 }, { x: 10, y: 60 }]);
  const star = D.shapePoints('star', { x: 0, y: 0, width: 1, height: 1 });
  assert.equal(star.length, 10);
  assert.ok(near(star[0].x, 0.5) && near(star[0].y, 0));
  assert.ok(near(Math.hypot(star[1].x - 0.5, star[1].y - 0.5), 0.5 * 0.45));
  const heart = D.shapePoints('heart', b);
  assert.equal(heart.length, 2 + 4 * 16, 'a line, four curves of 16 steps, a line back');
  const hb = D.polygonsBox([[heart.map((p) => [p.x, p.y])]]);
  assert.ok(near(hb.x, 10) && near(hb.y, 20) && near(hb.width, 100) && near(hb.height, 80), JSON.stringify(hb));
  assert.ok(near(heart[0].x, 60), 'its point is at the middle of the bottom');
});

test('a star\'s bounds are made larger than the box dragged, so that its outline fills that box', () => {
  const drag = { x: 50, y: 40, width: 120, height: 90 };
  const pts = D.shapePoints('star', D.boxFor('star', drag));
  const got = D.polygonsBox([[pts.map((p) => [p.x, p.y])]]);
  for (const k of ['x', 'y', 'width', 'height']) assert.ok(near(got[k], drag[k], 1e-6), `${k}: ${got[k]}`);
  assert.deepEqual(D.boxFor('rectangle', drag), drag);
  assert.deepEqual(D.boxFor('ellipse', { x: 10, y: 10, width: -20, height: 5 }), { x: -10, y: 10, width: 20, height: 5 });
});

test('Shift makes a shape in a box a square as large as the longer way, whichever way it is dragged', () => {
  assert.deepEqual(D.constrain({ x: 10, y: 10 }, { x: 40, y: 20 }, 'rectangle'), { x: 40, y: 40 });
  assert.deepEqual(D.constrain({ x: 50, y: 50 }, { x: 20, y: 60 }, 'ellipse'), { x: 20, y: 80 });
  assert.deepEqual(D.constrain({ x: 50, y: 50 }, { x: 50, y: 50 }, 'star'), { x: 50, y: 50 });
  /* No further than the canvas: the room to its edge the way it goes. */
  assert.deepEqual(D.constrain({ x: 380, y: 10 }, { x: 395, y: 200 }, 'rectangle', BOX), { x: 400, y: 30 });
});

test('Shift turns a line to the nearest 45 degrees and keeps its length, stopping at the canvas\'s edge', () => {
  const a = { x: 100, y: 100 };
  const flat = D.constrain(a, { x: 190, y: 120 }, 'line');
  assert.ok(near(flat.y, 100) && near(flat.x, 100 + Math.hypot(90, 20)), JSON.stringify(flat));
  const diag = D.constrain(a, { x: 160, y: 150 }, 'arrow');
  assert.ok(near(diag.x - 100, diag.y - 100, 1e-9), JSON.stringify(diag));
  assert.ok(near(Math.hypot(diag.x - 100, diag.y - 100), Math.hypot(60, 50), 1e-9));
  const up = D.constrain(a, { x: 102, y: -500 }, 'line', BOX);
  assert.ok(near(up.x, 100, 1e-9) && near(up.y, 0, 1e-9), JSON.stringify(up));
});

test('an arrow\'s head is 30 degrees either side, three times the width back (12 at least, 0.6 of its length at most)', () => {
  const o = { kind: 'arrow', from: { x: 0, y: 0 }, to: { x: 100, y: 0 }, style: { color: '#000000', width: 6 } };
  const h = D.arrowHead(o);
  assert.ok(near(h.left.x, 100 - 18 * Math.cos(Math.PI / 6)) && near(Math.abs(h.left.y), 18 * Math.sin(Math.PI / 6)), JSON.stringify(h));
  assert.ok(near(h.base.y, 0) && near(h.base.x, h.left.x));
  assert.ok(near(100 - D.arrowHead({ ...o, style: { width: 1 } }).base.x, 12 * Math.cos(Math.PI / 6)), 'at least 12');
  assert.ok(near(10 - D.arrowHead({ ...o, to: { x: 10, y: 0 } }).base.x, 6 * Math.cos(Math.PI / 6)), 'no more than 0.6 of a short arrow');
});

test('a shape and its line stay on the canvas; an arrow is shortened until its head fits; one wider than the canvas is none', () => {
  const r = D.shapeFrom({ id: 'a', kind: 'rectangle', start: { x: -20, y: 10 }, current: { x: 500, y: 100 }, style: { color: '#000000', width: 10 } }, BOX);
  assert.deepEqual(r.bounds, { x: 5, y: 10, width: 390, height: 90 });
  const l = D.shapeFrom({ id: 'b', tool: 'line', start: { x: 50, y: 50 }, current: { x: 50, y: 900 }, style: { color: '#000000', width: 10 } }, BOX);
  assert.deepEqual(l.to, { x: 50, y: 295 }, 'the editor\'s gesture names it by its tool');
  const a = D.shapeFrom({ id: 'c', kind: 'arrow', start: { x: 100, y: 100 }, current: { x: 400, y: 100 }, style: { color: '#000000', width: 12 } }, BOX);
  const ab = D.bounds(a);
  assert.ok(ab.x >= 0 && ab.x + ab.width <= 400 + 1e-6, JSON.stringify(ab));
  assert.equal(D.shapeFrom({ id: 'd', kind: 'line', start: { x: 1, y: 1 }, current: { x: 2, y: 2 }, style: { color: '#000000', width: 500 } }, BOX), null);
});

test('what a shape covers takes in half its line\'s width; an arrow\'s its head too', () => {
  assert.deepEqual(D.bounds({ kind: 'line', from: { x: 10, y: 10 }, to: { x: 50, y: 10 }, style }), { x: 8, y: 8, width: 44, height: 4 });
  assert.deepEqual(D.bounds({ kind: 'rectangle', bounds: { x: 10, y: 10, width: 40, height: 20 }, style }), { x: 8, y: 8, width: 44, height: 24 });
  const a = D.bounds({ kind: 'arrow', from: { x: 0, y: 50 }, to: { x: 100, y: 50 }, style });
  /* A head 12 back at 30 degrees either side is 12 across, wider than the line's 4. */
  assert.ok(near(a.height, 12, 1e-9) && near(a.x + a.width, 100) && near(a.x, -2), JSON.stringify(a));
  assert.deepEqual(D.bounds({ kind: 'text', bounds: { x: 1, y: 2, width: 30, height: 40 } }), { x: 1, y: 2, width: 30, height: 40 });
});

test('a shape is one step of the history, Shift read as the pointer moves; one under 2 pixels is not drawn; the drawer keeps the tool', () => {
  const e = Ed.create({ color: '#000000', wait: (fn) => fn(), selectAfter: false });
  e.setTool('ellipse');
  e.down({ pointerId: 1, x: 100, y: 100 }, BOX);
  e.move({ pointerId: 1, x: 160, y: 120 });
  assert.equal(e.getSnapshot().gesture.shape.kind, 'ellipse', 'the shape is shown as it is dragged');
  e.move({ pointerId: 1, x: 160, y: 121, shiftKey: true });
  e.up(1);
  const [o] = e.getSnapshot().document.objects;
  assert.deepEqual([o.kind, o.bounds.width, o.bounds.height], ['ellipse', 60, 60]);
  assert.ok(Object.isFrozen(o) && Object.isFrozen(o.bounds));
  assert.equal(e.getSnapshot().activeTool, 'ellipse');
  e.down({ pointerId: 2, x: 10, y: 10 }, BOX);
  e.move({ pointerId: 2, x: 11, y: 11 });
  e.up(2);
  assert.equal(e.getSnapshot().document.objects.length, 1, 'a click with a shape draws nothing');
  e.undo();
  assert.equal(e.getSnapshot().document.objects.length, 0);
});

test('in the square box a shape drawn picks the select tool and the shape; Undo lets it go, Redo picks it again', () => {
  const e = Ed.create({ color: '#000000', wait: (fn) => fn() });
  e.setTool('triangle');
  e.down({ pointerId: 1, x: 100, y: 100 }, BOX);
  e.move({ pointerId: 1, x: 160, y: 150 });
  e.up(1);
  const [o] = e.getSnapshot().document.objects;
  assert.deepEqual([e.getSnapshot().activeTool, e.getSnapshot().selectionId], ['select', o.id]);
  e.undo();
  assert.deepEqual([e.getSnapshot().document.objects.length, e.getSnapshot().selectionId], [0, null]);
  e.redo();
  assert.equal(e.getSnapshot().selectionId, o.id);
});

test('the shapes share the pen\'s width; a width out of its range is held in it', () => {
  const e = Ed.create({ color: '#000000' });
  e.setWidth(30);
  e.setTool('star');
  e.down({ pointerId: 1, x: 100, y: 100 }, BOX);
  e.move({ pointerId: 1, x: 200, y: 200 });
  e.up(1);
  assert.equal(e.getSnapshot().document.objects[0].style.width, 30);
  e.setWidth(400);
  assert.equal(e.getSnapshot().drawingWidthPx, 48);
  e.setEraserSize(1);
  assert.equal(e.getSnapshot().eraserSizePx, 4);
});

test('the eraser through each shape\'s middle leaves two pieces of it; words are not cut (they go whole, sketch-reopen.test.js)', () => {
  const area = E.eraserArea([{ x: 60, y: -10 }, { x: 60, y: 200 }], 10);
  const box = E.areaBox(area);
  for (const kind of D.SHAPES) {
    const o = kind === 'line' || kind === 'arrow' ? { kind, from: { x: 10, y: 10 }, to: { x: 110, y: 60 }, style }
      : { kind, bounds: { x: 10, y: 10, width: 100, height: 80 }, style };
    const left = E.eraseOne(o, area, box);
    assert.equal(left && left.length, 2, kind);
    assert.ok(left.every((p) => p.kind === 'ink' && p.style.color === '#000000'), kind);
  }
  assert.equal(E.eraseOne({ kind: 'text', text: 'a', bounds: { x: 40, y: 10, width: 60, height: 40 }, style: { color: '#000000', size: 24 } }, area, box), null);
});

test('a shape is drawn as Codex\'s: a line, an arrow with a solid head, a rectangle, an outline closed round; none of no size a dot', () => {
  const calls = [];
  const state = {};
  const ctx = new Proxy(state, { get: (t, k) => (k in t ? t[k] : (...a) => calls.push([k, ...a])), set: (t, k, v) => { t[k] = v; return true; } });
  V.drawShape(ctx, { kind: 'arrow', from: { x: 0, y: 0 }, to: { x: 100, y: 0 }, style });
  assert.deepEqual(calls.map((c) => c[0]), ['beginPath', 'moveTo', 'lineTo', 'stroke', 'beginPath', 'moveTo', 'lineTo', 'lineTo', 'closePath', 'fill']);
  assert.equal(state.lineCap, 'round');
  assert.equal(state.lineJoin, 'round');
  calls.length = 0;
  V.drawShape(ctx, { kind: 'rectangle', bounds: { x: 1, y: 2, width: 3, height: 4 }, style });
  assert.deepEqual(calls, [['strokeRect', 1, 2, 3, 4]]);
  calls.length = 0;
  V.drawShape(ctx, { kind: 'heart', bounds: { x: 5, y: 5, width: 0, height: 0 }, style });
  assert.deepEqual(calls.map((c) => c[0]), ['beginPath', 'arc', 'fill']);
  calls.length = 0;
  V.drawShape(ctx, { kind: 'star', bounds: { x: 0, y: 0, width: 50, height: 50 }, style });
  assert.equal(calls.filter((c) => c[0] === 'lineTo').length, 9);
  assert.deepEqual(calls.slice(-2).map((c) => c[0]), ['closePath', 'stroke']);
});
