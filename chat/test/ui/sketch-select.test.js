// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Sketch editor's select tool (media/sketch-editor.js, the geometry in media/sketch-doc.js and, for words,
 * media/sketch-text.js), as Codex's Sketch has it: what a press picks, the handles, moving and resizing an object kept on
 * the canvas, the arrow keys, Delete, Paste, the colour and the width of the object picked, words lining up as they are
 * moved, and what the pointer looks like. The window step sketch-tools drives it with the mouse and the keys.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const D = require('../../media/sketch-doc.js');
const T = require('../../media/sketch-text.js');
const Ed = require('../../media/sketch-editor.js');
const U = require('../../media/sketch-ui.js');

const BOX = { x: 0, y: 0, width: 400, height: 300 };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const style = { color: '#000000', width: 4 };
/* Every letter 10 wide at 24 pixels, white space 5. */
const ten = (s) => [...s].reduce((w, c) => w + (/\s/.test(c) ? 5 : 10), 0);
const fixed = () => ({ ...T.rough(), family: 'x', measure: ten, lines: (text, width, size) => {
  const w = Math.round(Math.max(width - 2 * T.PADDING, 1) / (size / T.BASE) * 1e6) / 1e6;
  return text.split('\n').flatMap((p) => T.wrapParagraph(p, w, ten));
}, narrowest: (text, size) => 10 * (size / T.BASE) + 2 * T.PADDING });
const editor = (opts = {}) => Ed.create({ color: '#000000', wait: (fn) => fn(), text: fixed(), ...opts });
const at = (id, x, y, more = {}) => ({ pointerId: id, x, y, ...more });
/* A rectangle dragged from (x0, y0) to (x1, y1), which picks it. */
function rect(e, x0, y0, x1, y1, id = 1) {
  e.setTool('rectangle');
  e.down(at(id, x0, y0), BOX);
  e.move(at(id, x1, y1));
  e.up(id);
  return e.getSnapshot().selection;
}
const drag = (e, id, from, to, more = {}) => { e.down(at(id, from.x, from.y, more), BOX); e.move(at(id, to.x, to.y, more)); return e.up(id); };
const objects = (e) => e.getSnapshot().document.objects;

test('a press picks a line by its middle, a shape by its outline, an arrow by its head and an ink by a press inside it, within the tolerance', () => {
  const stroke = D.finishStroke({ points: [{ x: 10, y: 10 }, { x: 110, y: 10 }], style });
  assert.equal(D.hits(stroke, { x: 60, y: 14 }, 0), false);
  assert.equal(D.hits(stroke, { x: 60, y: 14 }, 3), true);
  const r = { id: 'r', kind: 'rectangle', bounds: { x: 10, y: 10, width: 100, height: 60 }, style };
  assert.equal(D.hits(r, { x: 60, y: 40 }, 10), false, 'not inside a shape, which is not filled');
  assert.equal(D.hits(r, { x: 60, y: 12 }, 0), true);
  const arrow = { id: 'a', kind: 'arrow', from: { x: 10, y: 100 }, to: { x: 110, y: 100 }, style };
  const h = D.arrowHead(arrow);
  assert.equal(D.hits(arrow, { x: (arrow.to.x + h.base.x) / 2, y: 100 + 3 }, 0), true, 'inside its head');
  const ellipse = { id: 'e', kind: 'ellipse', bounds: { x: 0, y: 0, width: 100, height: 50 }, style };
  assert.equal(D.hits(ellipse, { x: 50, y: 1 }, 0), true);
  assert.equal(D.hits(ellipse, { x: 50, y: 25 }, 5), false);
  const ink = { id: 'i', kind: 'ink', polygons: [[[[0, 0], [40, 0], [40, 40], [0, 40], [0, 0]], [[10, 10], [30, 10], [30, 30], [10, 30], [10, 10]]]], style: { color: '#000' }, bounds: { x: 0, y: 0, width: 40, height: 40 } };
  assert.equal(D.hits(ink, { x: 5, y: 5 }, 0), true);
  assert.equal(D.hits(ink, { x: 20, y: 20 }, 0), false, 'not in its hole');
  assert.equal(D.hits(ink, { x: 20, y: 12 }, 3), true, 'near its hole\'s edge');
});

test('the handles: a box\'s four corners and four sides, a side left out on a box no longer than the spacing; a line\'s two ends', () => {
  const r = { id: 'r', kind: 'rectangle', bounds: { x: 10, y: 10, width: 100, height: 20 }, style };
  assert.deepEqual(D.handles(r).map((h) => h.handle), ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']);
  assert.deepEqual(D.handles(r, 28).map((h) => h.handle), ['nw', 'n', 'ne', 'se', 's', 'sw'], 'the box is 24 high, so its sides\' handles are left out');
  assert.deepEqual(D.handles(r)[0].point, { x: 8, y: 8 }, 'on its bounds, its line\'s width taken in');
  const line = { id: 'l', kind: 'line', from: { x: 1, y: 2 }, to: { x: 3, y: 4 }, style };
  assert.deepEqual(D.handles(line).map((h) => [h.handle, h.point]), [['start', { x: 1, y: 2 }], ['end', { x: 3, y: 4 }]]);
  assert.equal(D.handleAt(r, { x: 113, y: 33 }, 7), 'se');
  assert.equal(D.handleAt(r, { x: 130, y: 33 }, 7), null);
});

test('the select tool moves the object pressed, one step, kept on the canvas; a press that moves under 2 pixels moves nothing', () => {
  const e = editor();
  const o = rect(e, 50, 50, 150, 100);
  assert.equal(e.getSnapshot().activeTool, 'select');
  drag(e, 2, { x: 100, y: 52 }, { x: 101, y: 52.5 });
  assert.deepEqual(objects(e)[0].bounds, o.bounds, 'a press that moves under 2 pixels leaves the object where it was');
  drag(e, 3, { x: 100, y: 52 }, { x: 140, y: 82 });
  assert.deepEqual(objects(e)[0].bounds, { ...o.bounds, x: 90, y: 80 });
  drag(e, 4, { x: 140, y: 82 }, { x: 900, y: 900 });
  const b = D.bounds(objects(e)[0]);
  assert.ok(near(b.x + b.width, 400) && near(b.y + b.height, 300), JSON.stringify(b));
  e.undo();
  e.undo();
  assert.deepEqual(objects(e)[0].bounds, o.bounds);
  assert.equal(e.getSnapshot().selectionId, o.id, 'Undo keeps the object picked');
});

test('a press anywhere in the picked object\'s box keeps it; elsewhere a press picks the topmost object under it, or none', () => {
  const e = editor();
  const a = rect(e, 50, 50, 150, 150);
  const b = rect(e, 200, 50, 300, 150, 2);
  e.down(at(3, 100, 100), BOX);
  e.up(3);
  assert.equal(e.getSnapshot().selectionId, null, 'a press inside an unfilled shape that is not picked picks nothing');
  e.down(at(4, 50, 100), BOX);
  e.up(4);
  assert.equal(e.getSnapshot().selectionId, a.id);
  e.down(at(5, 100, 100), BOX);
  assert.equal(e.getSnapshot().gesture.kind, 'move', 'inside the picked one\'s box moves it');
  e.up(5);
  assert.equal(e.targetAt({ x: 250, y: 50 }).id, b.id);
});

test('a corner keeps the box\'s shape, a side moves alone; past the other side the shape turns over', () => {
  const e = editor();
  const o = rect(e, 100, 100, 200, 150);
  const q = D.bounds(o);
  drag(e, 2, { x: q.x + q.width, y: q.y + q.height }, { x: q.x + q.width + 100, y: q.y + q.height });
  const b1 = objects(e)[0].bounds;
  assert.ok(near(b1.width / b1.height, 2, 1e-6) && b1.width > 100, JSON.stringify(b1));
  e.undo();
  drag(e, 3, { x: q.x + q.width, y: q.y + q.height / 2 }, { x: q.x + q.width + 30, y: 10 });
  assert.deepEqual([objects(e)[0].bounds.width, objects(e)[0].bounds.height], [130, 50], 'a side\'s handle changes one way');
  e.undo();
  e.setTool('triangle');
  e.down(at(4, 100, 180), BOX);
  e.move(at(4, 160, 240));
  e.up(4);
  const t = e.getSnapshot().selection;
  const tb = D.bounds(t);
  drag(e, 5, { x: tb.x + tb.width / 2, y: tb.y + tb.height }, { x: tb.x + tb.width / 2, y: tb.y - 30 });
  const flipped = objects(e)[objects(e).length - 1];
  assert.equal(flipped.flipY, true, 'dragged over its top, the triangle is upside down');
  assert.ok(D.shapePoints('triangle', flipped.bounds, flipped)[0].y > flipped.bounds.y + flipped.bounds.height / 2);
});

test('a line\'s end, a pen line\'s points and an ink scale; a pen line keeps its width, a dot grows', () => {
  const line = { id: 'l', kind: 'line', from: { x: 10, y: 10 }, to: { x: 50, y: 10 }, style };
  assert.deepEqual(D.resized(line, 'end', { x: 80, y: 40 }, BOX).to, { x: 80, y: 40 });
  assert.deepEqual(D.resized(line, 'end', { x: 999, y: 40 }, BOX).to, { x: 398, y: 40 }, 'held in the canvas with its width');
  const s = D.finishStroke({ points: [{ x: 10, y: 10 }, { x: 30, y: 20 }, { x: 50, y: 10 }], style });
  const q = D.bounds(s);
  const big = D.resized(s, 'e', { x: q.x + q.width + 40, y: 0 }, BOX);
  assert.deepEqual(big.points.map((p) => p.x), [10, 50, 90]);
  assert.equal(big.style.width, 4);
  const dot = D.finishStroke({ points: [{ x: 100, y: 100 }], style, speed: true });
  const qd = D.bounds(dot);
  const grown = D.resized(dot, 'se', { x: qd.x + qd.width + 4, y: qd.y + qd.height + 4 }, BOX);
  assert.ok(grown.style.width > 4, JSON.stringify(grown.style));
  const ink = { id: 'i', kind: 'ink', polygons: [[[[0, 0], [40, 0], [40, 40], [0, 0]]]], style: { color: '#000' }, bounds: { x: 0, y: 0, width: 40, height: 40 } };
  const wide = D.resized(ink, 'e', { x: 80, y: 0 }, BOX);
  assert.deepEqual([wide.bounds, wide.polygons[0][0][1]], [{ x: 0, y: 0, width: 80, height: 40 }, [80, 0]]);
});

test('words\' corner makes them larger with their box, a side makes the box wider and wraps them again, no narrower than a letter', () => {
  const L = fixed();
  const o = T.normalize({ id: 't', kind: 'text', text: 'Hello there', bounds: { x: 10, y: 10, width: 100, height: 0 }, style: { color: '#000', size: 24 } }, L);
  const b = o.bounds;
  const bigger = T.resizeOn(o, 'se', { x: b.x + 2 * b.width - T.PADDING * 2, y: b.y + b.height }, BOX, L);
  assert.ok(near(bigger.style.size, 24 * (2 * b.width - 4 * T.PADDING) / (b.width - 2 * T.PADDING), 1e-6), String(bigger.style.size));
  assert.deepEqual([bigger.bounds.x, bigger.bounds.y], [b.x, b.y], 'from its other corner');
  const wider = T.resizeOn(o, 'e', { x: b.x + 300, y: 0 }, BOX, L);
  assert.deepEqual([wider.style.size, wider.bounds.width, L.lines(wider.text, wider.bounds.width, 24).length], [24, 300, 1]);
  const tall = { x: 0, y: 0, width: 400, height: 2000 };
  const thin = T.resizeOn(o, 'e', { x: b.x + 1, y: 0 }, tall, L);
  assert.equal(thin.bounds.width, L.narrowest(o.text, 24));
  const held = T.resizeOn(o, 'e', { x: b.x + 1, y: 0 }, BOX, L);
  assert.ok(held.bounds.width > thin.bounds.width && held.bounds.y + held.bounds.height <= BOX.height, 'as narrow as keeps its lines on the canvas');
  const small = T.resizeOn(o, 'se', { x: b.x, y: b.y }, BOX, L);
  assert.equal(small.style.size, T.PADDING, 'no smaller than its padding');
});

test('the arrow keys move the object picked, a run of them one step; Delete takes it away and Undo brings it back, picked', () => {
  const e = editor();
  const o = rect(e, 50, 50, 150, 100);
  for (let i = 0; i < 3; i++) e.nudge({ x: 1, y: 0 }, { group: 'run-1' });
  assert.equal(objects(e)[0].bounds.x, 53);
  e.nudge({ x: 0, y: 10 }, { group: 'run-2' });
  assert.equal(objects(e)[0].bounds.y, 60);
  e.undo();
  e.undo();
  assert.deepEqual(objects(e)[0].bounds, o.bounds, 'each run undoes at once');
  e.nudge({ x: -1000, y: 0 }, { group: 'run-3' });
  assert.ok(near(D.bounds(objects(e)[0]).x, 0), 'kept on the canvas');
  assert.equal(e.deleteSelection(), true);
  assert.deepEqual([objects(e).length, e.getSnapshot().selectionId], [0, null]);
  e.undo();
  assert.equal(e.getSnapshot().selectionId, o.id);
});

test('an arrow key moves the object picked a screen pixel, and Shift ten, on a canvas drawn at any size', () => {
  const e = editor();
  rect(e, 50, 50, 150, 100);
  e.setSurface(BOX, 2);
  e.nudge({ x: 1, y: 0 }, { group: 'run-1' });
  e.nudge({ x: 0, y: 10 }, { group: 'run-2' });
  assert.deepEqual([objects(e)[0].bounds.x, objects(e)[0].bounds.y], [50.5, 55], 'at two pixels a unit');
  e.setSurface(BOX, 0.5);
  e.nudge({ x: 1, y: 0 }, { group: 'run-3' });
  e.nudge({ x: 0, y: 10 }, { group: 'run-4' });
  assert.deepEqual([objects(e)[0].bounds.x, objects(e)[0].bounds.y], [52.5, 75], 'at half a pixel a unit');
});

test('Paste adds a picked copy 12 screen pixels off, offset the other way where that would leave the canvas', () => {
  const e = editor();
  const o = rect(e, 50, 50, 150, 100);
  e.setSurface(BOX, 2);
  const id = e.paste(e.picked());
  const copy = objects(e)[1];
  assert.deepEqual([copy.id, e.getSnapshot().selectionId, copy.bounds.x, copy.bounds.y], [id, id, 56, 56], '12 screen pixels at two pixels a unit');
  assert.notEqual(copy.id, o.id);
  const edge = rect(e, 300, 250, 397, 297, 2);
  e.setSurface(BOX, 2);
  e.paste(edge);
  const back = objects(e)[objects(e).length - 1];
  assert.deepEqual([back.bounds.x, back.bounds.y], [edge.bounds.x - 6, edge.bounds.y - 6]);
  e.undo();
  assert.equal(objects(e).length, 3);
});

test('a colour picked recolours the picked object, a whole drag of the colour picker undone in one step; picking an object makes its colour the current one', () => {
  const e = editor();
  const o = rect(e, 50, 50, 150, 100);
  e.setColor('#dc2626');
  assert.equal(objects(e)[0].style.color, '#dc2626');
  e.setColor('#16a34a', { group: 'go-1' });
  e.setColor('#2563eb', { group: 'go-1' });
  e.undo();
  assert.equal(objects(e)[0].style.color, '#dc2626', 'the go undoes at once');
  assert.equal(e.getSnapshot().style.color, '#dc2626', 'and the colour with it');
  e.clearSelection();
  e.setColor('#000000');
  e.down(at(5, 50, 75), BOX);
  e.up(5);
  assert.deepEqual([e.getSnapshot().selectionId, e.getSnapshot().style.color], [o.id, '#dc2626']);
});

test('the width set while an object is picked becomes its width, a drag of the slider undone in one step; an ink the eraser left has no width to set; words take a size', () => {
  const e = editor();
  e.setSurface(BOX, 1);
  rect(e, 50, 50, 150, 100);
  assert.equal(U.sliderOf(e.getSnapshot()).value, 12);
  e.setPickedSize(20, { group: 'drag-1' });
  e.setPickedSize(30, { group: 'drag-1' });
  assert.equal(objects(e)[0].style.width, 30);
  e.undo();
  assert.equal(objects(e)[0].style.width, 12);
  const ink = Object.freeze({ id: 'ink1', kind: 'ink', polygons: [[[[200, 200], [240, 200], [240, 240], [200, 200]]]], style: { color: '#000000' }, bounds: { x: 200, y: 200, width: 40, height: 40 } });
  e.commit(D.withObjects([...objects(e), ink]));
  e.select('ink1');
  const sl = U.sliderOf(e.getSnapshot());
  assert.equal(sl.locked, true);
  assert.equal(e.setPickedSize(20), false);
  assert.equal(U.WORDS.widthLocked, 'Width cannot be changed after partial erasing. Use the selection handles to resize.');
  e.setTool('text');
  e.down(at(9, 60, 200), BOX);
  e.setText('Hi');
  e.commitText();
  assert.equal(U.sliderOf(e.getSnapshot()).kind, 'text');
  e.setPickedSize(48);
  assert.equal(objects(e)[objects(e).length - 1].style.size, 48);
});

test('words moved line up with other words\' starts and middles within 6 screen pixels, and not with Alt held', () => {
  const words = (id, x, y) => Object.freeze({ id, kind: 'text', text: 'Hi', bounds: Object.freeze({ x, y, width: 80, height: 46 }), style: Object.freeze({ color: '#000', size: 24 }) });
  const a = words('a', 100, 20), b = words('b', 30, 150);
  const got = Ed.snap({ objects: [a, b], object: b, delta: { x: 66, y: 0 }, tolerance: 6 });
  assert.equal(got.delta.x, 70, 'its start lines up with the other\'s');
  assert.equal(got.guides[0].kind, 'alignment');
  const e = editor();
  e.commit(D.withObjects([a, b]));
  e.setTool('select');
  e.select('b');
  e.down(at(1, 40, 160), BOX);
  e.move(at(1, 106, 160));
  assert.ok(e.getSnapshot().gesture.guides.length > 0);
  e.up(1);
  assert.equal(objects(e)[1].bounds.x, 100);
  e.down(at(2, 110, 160), BOX);
  e.move(at(2, 113, 160, { altKey: true }));
  e.up(2);
  assert.equal(objects(e)[1].bounds.x, 103, 'Alt moves it as dragged');
  const c = words('c', 300, 150);
  const gap = Ed.snap({ objects: [a, words('l', 10, 150), c], object: b, delta: { x: 120, y: 0 }, tolerance: 6 });
  assert.equal(gap.delta.x, 125, 'an even gap between the two either side');
  assert.equal(gap.guides.find((g) => g.axis === 'x').kind, 'equal-gap');
});

test('the pointer shows a hand over an object, the way a handle drags over one, a closed hand while moving', () => {
  const e = editor();
  const o = rect(e, 50, 50, 150, 100);
  const q = D.bounds(o);
  assert.equal(e.cursorAt({ x: 100, y: 75 }), 'grab');
  assert.equal(e.cursorAt({ x: q.x + q.width, y: q.y + q.height }), 'nwse-resize');
  assert.equal(e.cursorAt({ x: q.x + q.width, y: q.y }), 'nesw-resize');
  assert.equal(e.cursorAt({ x: 300, y: 250 }), 'default');
  e.down(at(2, 100, 52), BOX);
  assert.equal(e.cursorAt({ x: 100, y: 52 }), 'grabbing');
  e.cancel();
  e.setTool('pen');
  assert.equal(e.cursorAt({ x: 100, y: 75 }), null, 'another tool\'s pointer is the view\'s');
  assert.equal(Ed.handleCursor('start'), 'crosshair');
});

test('the box: select first among the tools with Codex\'s cursor icon; Esc turns the text tool to select and then lets the object go', () => {
  assert.equal(U.WORDS.select, 'Select');
  assert.match(U.ICONS.select, /^<path fill="none" d="M7\.5054 12\.44927C7\.12667 13\.26073/);
  const notices = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'ThirdPartyNotices.txt'), 'utf8').replace(/\s+/g, ' ');
  assert.match(notices, /the check mark, the rounded cursor of the select tool, the pen,/);
  const css = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'sketch-editor.css'), 'utf8');
  assert.match(css, /\.sketch-tool\[data-tool="select"\] > svg \{\s*transform: translate\(1px, 1px\);/);
  const ui = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'sketch-ui.js'), 'utf8');
  const body = ui.slice(ui.indexOf('function dismiss() {'), ui.indexOf('function askDiscard() {'));
  const order = ['editor.cancel()', "editor.setTool('select')", 'editor.clearSelection()', 'requestClose()'].map((w) => body.indexOf(w));
  assert.ok(order.every((x) => x > 0), JSON.stringify(order));
  assert.deepEqual(order.slice().sort((x, y) => x - y), order);
  /* A colour picked while words are typed puts them on the canvas first, as Codex's does. */
  const pick = ui.slice(ui.indexOf('function pick(c, group = null) {'), ui.indexOf('customInput.addEventListener'));
  assert.ok(pick.indexOf('editor.commitText()') > 0 && pick.indexOf('editor.commitText()') < pick.indexOf('editor.setColor('), pick);
  /* Copy and paste are the page's copy and paste events, which VS Code sends by running the page's commands, so that
     they go where the page's selection is (the message box's caret), not to the canvas: the box takes them while the
     focus is in it, a paste or a cut aimed behind it does nothing there, and the keys go on to VS Code. */
  assert.match(ui, /page\.addEventListener\('copy', onCopy\);\n\s*page\.addEventListener\('cut', onCut\);\n\s*page\.addEventListener\('paste', onPaste\);/);
  assert.match(ui, /const ours = \(\) => box\.contains\(page\.activeElement\) && !typesIn\(page\.activeElement\);/);
  assert.match(ui, /const onCut = \(e\) => \{ if \(ours\(\) && behind\(e\)\) e\.preventDefault\(\); \};/);
  assert.match(ui, /if \(!ours\(\) \|\| e\.defaultPrevented\) return;\n\s*if \(behind\(e\)\) e\.preventDefault\(\);/);
  assert.match(ui, /page\.removeEventListener\('copy', onCopy\);\n\s*page\.removeEventListener\('cut', onCut\);\n\s*page\.removeEventListener\('paste', onPaste\);/);
  assert.equal(U.CLIP, 'application/x-agent-tower-sketch-object');
  assert.equal(U.keyOf({ key: 'c', ctrlKey: true }, false), null);
  assert.equal(U.keyOf({ key: 'v', metaKey: true }, true), null);
});
