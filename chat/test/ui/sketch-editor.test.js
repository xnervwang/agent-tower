// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Sketch editor's state (media/sketch-editor.js) and its eraser (media/sketch-erase.js): the pen's line held in the
 * canvas and split where it leaves it, the history and its groups, and a line cut where the eraser crossed it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const Ed = require('../../media/sketch-editor.js');
const E = require('../../media/sketch-erase.js');
const D = require('../../media/sketch-doc.js');

const BOX = { x: 0, y: 0, width: 400, height: 300 };
/* An editor whose eraser cuts every line before it returns. */
const editor = () => Ed.create({ color: '#000000', wait: (fn) => fn() });
function line(e, pts, id = 1) {
  e.down({ pointerId: id, x: pts[0][0], y: pts[0][1], time: 0, pointerType: 'mouse' }, BOX);
  pts.slice(1).forEach(([x, y], i) => e.move({ pointerId: id, x, y, time: (i + 1) * 16, pointerType: 'mouse' }));
  e.up(id);
}
const kinds = (e) => e.getSnapshot().document.objects.map((o) => o.kind);

test('a pen line is one step of the history, in the colour and width it was drawn with', () => {
  const e = editor();
  e.setColor('#DC2626');
  e.setWidth(20);
  line(e, [[10, 10], [60, 10], [110, 40]]);
  const s = e.getSnapshot();
  assert.deepEqual(kinds(e), ['stroke']);
  assert.deepEqual(s.document.objects[0].style, { color: '#dc2626', width: 20 });
  assert.equal(s.canUndo, true);
  assert.equal(s.hasActiveGesture, false);
  assert.ok(s.document.objects[0].points.every((p) => typeof p.pressure === 'number'));
});

test('points are held in the canvas; leaving it stops the line and coming back starts a new piece', () => {
  const e = editor();
  e.down({ pointerId: 1, x: 10, y: 10, time: 0, pointerType: 'mouse' }, BOX);
  e.move({ pointerId: 1, x: 50, y: 10, time: 16, pointerType: 'mouse' });
  e.move({ pointerId: 1, x: 450, y: 10, time: 32, pointerType: 'mouse' });
  e.move({ pointerId: 1, x: 500, y: 20, time: 48, pointerType: 'mouse' });
  e.move({ pointerId: 1, x: 300, y: 50, time: 64, pointerType: 'mouse' });
  e.move({ pointerId: 1, x: 250, y: 60, time: 80, pointerType: 'mouse' });
  e.up(1);
  const pts = e.getSnapshot().document.objects[0].points;
  assert.ok(pts.every((p) => D.isIn(p, BOX)));
  assert.equal(pts.filter((p) => p.breakBefore).length, 1);
  assert.equal(D.pieces(pts).length, 2);
});

test('a point under half a pixel from the last is not a new one; another pointer does not move the line', () => {
  const e = editor();
  e.down({ pointerId: 1, x: 10, y: 10, time: 0, pointerType: 'mouse' }, BOX);
  e.move({ pointerId: 1, x: 10.2, y: 10.1, time: 16, pointerType: 'mouse' });
  e.move({ pointerId: 2, x: 90, y: 90, time: 16, pointerType: 'mouse' });
  assert.equal(e.getSnapshot().gesture.points.length, 1);
  assert.equal(e.down({ pointerId: 2, x: 5, y: 5 }, BOX), false, 'one line at a time');
  e.cancel();
  assert.deepEqual(kinds(e), []);
  assert.equal(e.getSnapshot().canUndo, false);
});

test('undo and redo go one step; a new step drops what was undone', () => {
  const e = editor();
  line(e, [[10, 10], [60, 10]]);
  line(e, [[10, 50], [60, 50]]);
  assert.equal(kinds(e).length, 2);
  assert.equal(e.undo(), true);
  assert.equal(kinds(e).length, 1);
  assert.equal(e.getSnapshot().canRedo, true);
  assert.equal(e.redo(), true);
  assert.equal(kinds(e).length, 2);
  e.undo();
  line(e, [[10, 90], [60, 90]]);
  assert.equal(e.getSnapshot().canRedo, false);
  assert.equal(e.redo(), false);
  e.undo(); e.undo();
  assert.deepEqual(kinds(e), []);
  assert.equal(e.undo(), false);
});

test('steps of one group that follow each other undo at once; another group or an undo between them ends it', () => {
  const e = editor();
  const add = (group) => e.commit(D.withObjects([...e.getSnapshot().document.objects, D.finishStroke({ points: [{ x: 1, y: 1 }], style: { color: '#000000', width: 2 } })]), { group });
  add('a'); add('a'); add('a');
  assert.equal(kinds(e).length, 3);
  e.undo();
  assert.equal(kinds(e).length, 0, 'the three of group a undo at once');
  e.redo();
  add('b'); add(null); add(null);
  e.undo();
  assert.equal(kinds(e).length, 5);
});

test('the slider\'s range is the pen\'s and the shapes\' 2–48, the text\'s 8–128 or the eraser\'s 4–96, taking in a width outside it', () => {
  assert.deepEqual(Ed.widthRange('pen', 12), { min: 2, max: 48 });
  assert.deepEqual(Ed.widthRange('arrow', 12), { min: 2, max: 48 });
  assert.deepEqual(Ed.widthRange('text', 24), { min: 8, max: 128 });
  assert.deepEqual(Ed.widthRange('eraser', 32), { min: 4, max: 96 });
  assert.deepEqual(Ed.widthRange('pen', 60), { min: 2, max: 60 });
  const s = editor().getSnapshot();
  assert.deepEqual([s.activeTool, s.drawingWidthPx, s.eraserSizePx, s.textSizePx], ['pen', 12, 32, 24]);
});

test('the eraser through a line\'s middle leaves two lines, each its own object, and undo brings the line back', () => {
  const e = editor();
  line(e, [[20, 100], [120, 100], [220, 100], [320, 100]]);
  e.setTool('eraser');
  line(e, [[170, 60], [170, 140]], 2);
  const objs = e.getSnapshot().document.objects;
  assert.deepEqual(objs.map((o) => o.kind), ['ink', 'ink']);
  const [l, r] = objs.map((o) => o.bounds).sort((a, b) => a.x - b.x);
  assert.ok(l.x + l.width < 170 && r.x > 170, JSON.stringify([l, r]));
  assert.equal(objs[0].style.color, '#000000');
  e.undo();
  assert.deepEqual(kinds(e), ['stroke']);
});

test('the eraser over a whole line takes it away; one that misses changes nothing and adds no step', () => {
  const e = editor();
  line(e, [[20, 20], [30, 20]]);
  e.setTool('eraser');
  e.setEraserSize(96);
  line(e, [[200, 200], [210, 210]], 2);
  assert.deepEqual(kinds(e), ['stroke']);
  e.undo();
  assert.deepEqual(kinds(e), [], 'the miss added no step');
  e.redo();
  line(e, [[25, 20], [26, 21]], 3);
  assert.deepEqual(kinds(e), []);
});

test('the eraser cuts one line at a time, the page\'s turn given back between them, and the history waits for it', () => {
  const waiting = [];
  const e = Ed.create({ color: '#000000', wait: (fn) => waiting.push(fn) });
  line(e, [[20, 50], [300, 50]]);
  line(e, [[20, 150], [300, 150]]);
  e.setTool('eraser');
  line(e, [[150, 10], [150, 200]], 3);
  assert.equal(e.getSnapshot().erasing, true);
  assert.deepEqual([e.getSnapshot().canUndo, e.getSnapshot().canRedo], [true, false], 'the path being cut can be undone');
  while (waiting.length) waiting.shift()();
  assert.equal(e.getSnapshot().erasing, false);
  assert.deepEqual(kinds(e), ['ink', 'ink', 'ink', 'ink']);
  e.undo();
  assert.deepEqual(kinds(e), ['stroke', 'stroke'], 'one step for the whole path');
});

test('Undo while the eraser\'s path is still being cut undoes it as it lands, and Redo puts it back, as Codex\'s does', () => {
  const waiting = [];
  const e = Ed.create({ color: '#000000', wait: (fn) => waiting.push(fn) });
  line(e, [[20, 50], [300, 50]]);
  line(e, [[20, 150], [300, 150]]);
  e.setTool('eraser');
  line(e, [[150, 10], [150, 200]], 3);
  assert.equal(e.undo(), true);
  assert.deepEqual([e.getSnapshot().erasingUndone, e.getSnapshot().canUndo, e.getSnapshot().canRedo], [true, false, true]);
  assert.equal(e.undo(), false, 'once');
  while (waiting.length) waiting.shift()();
  assert.deepEqual(kinds(e), ['stroke', 'stroke'], 'the drawing as it was');
  assert.deepEqual([e.getSnapshot().canUndo, e.getSnapshot().canRedo], [true, true]);
  e.redo();
  assert.deepEqual(kinds(e), ['ink', 'ink', 'ink', 'ink'], 'Redo cuts the lines');
  line(e, [[150, 10], [150, 200]], 4);
  e.undo();
  e.redo();
  while (waiting.length) waiting.shift()();
  assert.equal(e.getSnapshot().canRedo, false, 'Undo then Redo while it is cut: it lands as a step');
});

test('an outline is the band a line is drawn as; an ink keeps its polygons', () => {
  const s = D.finishStroke({ points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], style: { color: '#000000', width: 10 } });
  const area = E.area(E.outline(s));
  /* A band 100 long and 10 wide with round ends: 1000 + π·25, the discs cut into short steps. */
  assert.ok(Math.abs(area - (1000 + Math.PI * 25)) < 5, String(area));
  const ink = { kind: 'ink', polygons: [[[[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]]]], style: { color: '#000000' } };
  assert.equal(E.outline(ink), ink.polygons);
});

test('a read-only editor draws nothing', () => {
  const e = editor();
  e.setReadOnly(true);
  assert.equal(e.down({ pointerId: 1, x: 5, y: 5 }, BOX), false);
  assert.equal(e.getSnapshot().readOnly, true);
});
