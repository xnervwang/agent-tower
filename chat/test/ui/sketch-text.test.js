// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Sketch editor's words (media/sketch-text.js, typed into through media/sketch-editor.js), as Codex's Sketch has
 * them: lines broken at white space or inside a word too long, laid out at 24 pixels so that they break alike at every
 * size; a new box where it is clicked; as much of what is typed as fits on the canvas, an input method's words taken
 * whole until it is done; and the words put on the canvas as one step. The field itself is driven in the window step
 * sketch-tools.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../../media/sketch-text.js');
const Ed = require('../../media/sketch-editor.js');

const BOX = { x: 0, y: 0, width: 400, height: 300 };
/* Every letter 10 wide at 24 pixels, white space 5. */
const ten = (s) => [...s].reduce((w, c) => w + (/\s/.test(c) ? 5 : 10), 0);
const fixed = () => ({ ...T.rough(), family: 'x', measure: ten, lines: (text, width, size) => {
  const w = Math.round(Math.max(width - 2 * T.PADDING, 1) / (size / T.BASE) * 1e6) / 1e6;
  return text.split('\n').flatMap((p) => T.wrapParagraph(p, w, ten));
}, narrowest: (text, size) => 10 * (size / T.BASE) + 2 * T.PADDING });

test('the sizes, the padding round the words and a line\'s height are Codex\'s: 8–128, 24 first, 8 round, 1.25 high', () => {
  assert.deepEqual({ ...T.SIZE }, { min: 8, max: 128, size: 24 });
  assert.equal(T.PADDING, 8);
  assert.equal(T.lineHeight(24), 30);
  assert.equal(T.boxHeight(3, 24), 106);
  assert.equal(T.FIRST_WIDTH, 240);
});

test('a line breaks after the last white space or hyphen that fits, or inside a word that is too long, and drops its trailing space', () => {
  assert.deepEqual(T.wrapParagraph('aaa bbb ccc', 75, ten), ['aaa bbb', 'ccc']);
  assert.deepEqual(T.wrapParagraph('well-known word', 60, ten), ['well-', 'known', 'word']);
  assert.deepEqual(T.wrapParagraph('abcdefghij', 35, ten), ['abc', 'def', 'ghi', 'j']);
  assert.deepEqual(T.wrapParagraph('', 35, ten), ['']);
  assert.deepEqual(T.wrapParagraph('ab    cd', 30, ten), ['ab', 'cd']);
});

test('lines are laid out at 24 pixels, so a box twice as wide at twice the size breaks the same', () => {
  const L = T.rough();
  const text = 'The quick brown fox jumps over the lazy dog';
  const small = L.lines(text, 200, 24);
  const large = L.lines(text, 2 * (200 - 2 * T.PADDING) + 2 * T.PADDING, 48);
  assert.ok(small.length > 1);
  assert.deepEqual(large, small);
  assert.deepEqual(L.lines('one\n\ntwo', 400, 24), ['one', '', 'two'], 'a new line is a line, an empty one too');
});

test('a click makes a box 240 wide from just left of it, its first line\'s middle at the click, held on the canvas', () => {
  assert.deepEqual(T.newBox({ x: 100, y: 100 }, BOX, 24), { x: 91, y: 77, width: 240, height: 46 });
  /* Near the right edge it is only as wide as the room there. */
  assert.deepEqual(T.newBox({ x: 300, y: 100 }, BOX, 24), { x: 291, y: 77, width: 109, height: 46 });
  /* With no room for a letter it moves left; at the bottom it is held up. */
  const edge = T.newBox({ x: 399, y: 299 }, BOX, 24);
  assert.equal(edge.x + edge.width <= 400, true);
  assert.equal(edge.y, 300 - 46);
});

test('as much of what is typed as fits below the box\'s top is taken; a replacement that does not fit leaves the old text', () => {
  const L = fixed();
  /* A box two lines high from its top to the canvas's bottom: 2 × 30 + 16 = 76. */
  const draft = { text: '', bounds: { x: 0, y: 224, width: 116, height: 46 }, style: { size: 24 }, surface: BOX };
  assert.equal(T.fit({ candidate: 'aaaa bbbb', current: '', draft }, L), 'aaaa bbbb');
  assert.equal(T.fit({ candidate: 'aaaa bbbb cccc dddd', current: '', draft }, L), 'aaaa bbbb cccc dddd', 'two lines fit');
  /* 'cccc dddd e' is the second line's 100; 'ee' would go on a third. */
  assert.equal(T.fit({ candidate: 'aaaa bbbb cccc dddd eeee', current: '', draft }, L), 'aaaa bbbb cccc dddd e', 'a third does not');
  assert.equal(T.fit({ candidate: 'zzzz zzzz zzzz zzzz zzzz', current: 'aaaa', draft }, L), 'aaaa', 'a whole new text that does not fit leaves the old');
  assert.equal(T.fit({ candidate: 'aaaa', current: 'aaaa bbbb cccc', draft }, L), 'aaaa', 'a shorter text always fits');
});

test('a box is made wide enough for its widest letter and kept on the canvas, as high as its lines', () => {
  const L = fixed();
  const placed = T.place({ text: 'aaaa bbbb cccc', bounds: { x: 390, y: 0, width: 116, height: 46 }, style: { size: 24 }, surface: BOX }, L);
  assert.deepEqual(placed, { x: 284, y: 0, width: 116, height: 76 });
  const big = T.place({ text: 'a', bounds: { x: 0, y: 0, width: 20, height: 46 }, style: { size: 128 }, surface: BOX }, L);
  assert.ok(Math.abs(big.width - (10 * (128 / 24) + 16)) < 1e-9 && big.x === 0, JSON.stringify(big));
});

/* An editor with its words laid out by `fixed`. */
const editor = () => Ed.create({ color: '#000000', wait: (fn) => fn(), text: fixed() });
const click = (e, x, y) => e.down({ pointerId: 1, x, y }, BOX);
const texts = (e) => e.getSnapshot().document.objects.filter((o) => o.kind === 'text').map((o) => o.text);

test('the text tool\'s press opens a box at its size and colour; the words go on the canvas as one step, none if empty', () => {
  const e = editor();
  e.setTool('text');
  e.setColor('#2563eb');
  assert.equal(click(e, 100, 100), 'text');
  const t = e.getSnapshot().textEdit;
  assert.deepEqual([t.text, t.style.size, t.style.color, t.objectId], ['', 24, '#2563eb', null]);
  assert.equal(e.setText('Hello'), 'Hello');
  assert.equal(e.isEmpty(), false, 'words being typed count as a drawing to attach');
  assert.equal(click(e, 300, 250), true, 'a press elsewhere puts them on the canvas and then acts as a select-tool press');
  assert.equal(e.getSnapshot().textEdit, null);
  assert.deepEqual(texts(e), ['Hello']);
  assert.deepEqual([e.getSnapshot().activeTool, e.getSnapshot().selectionId], ['select', null], 'the select tool is active, and the press on empty canvas leaves nothing selected');
  e.setTool('text');
  click(e, 300, 250);
  e.commitText();
  assert.deepEqual(texts(e), ['Hello'], 'a box left empty is not kept');
  e.undo();
  assert.deepEqual(texts(e), []);
});

test('words put on the canvas are picked with the select tool; the text tool\'s press on their letters picks them, Enter opens them again', () => {
  const e = editor();
  e.setTool('text');
  click(e, 100, 100);
  e.setText('Hello');
  e.commitText();
  const [o] = e.getSnapshot().document.objects;
  assert.deepEqual([e.getSnapshot().activeTool, e.getSnapshot().selectionId], ['select', o.id]);
  e.setTool('text');
  assert.equal(e.getSnapshot().selectionId, null, 'picking another tool deselects the words');
  assert.equal(click(e, o.bounds.x + T.PADDING + 10, o.bounds.y + T.PADDING + 15), 'picked');
  assert.deepEqual([e.getSnapshot().activeTool, e.getSnapshot().selectionId, e.getSnapshot().textEdit], ['select', o.id, null]);
  assert.equal(e.editPicked(), true);
  assert.equal(e.getSnapshot().textEdit.objectId, o.id);
  e.commitText();
  assert.equal(e.getSnapshot().canRedo, false);
  e.undo();
  assert.deepEqual(texts(e), [], 'opening them and changing nothing added no step');
  e.redo();
  assert.equal(e.getSnapshot().selectionId, o.id, 'Redo picks them again');
  e.editPicked({ selectAll: true });
  assert.equal(e.getSnapshot().textEdit.selectAll, true);
  e.setText('');
  e.commitText();
  assert.deepEqual([texts(e), e.getSnapshot().selectionId], [[], null], 'deleting all the letters removes the words from the canvas, and nothing is picked');
});

test('the text tool\'s press in the empty part of a text\'s box, away from its letters, opens a box of its own', () => {
  const e = editor();
  e.setTool('text');
  click(e, 100, 100);
  e.setText('Hi');
  e.commitText();
  const [o] = e.getSnapshot().document.objects;
  e.setTool('text');
  assert.equal(click(e, o.bounds.x + 200, o.bounds.y + T.PADDING + 15), 'text');
  assert.equal(e.getSnapshot().textEdit.objectId, null);
});

test('an empty new box\'s handles resize it and its text size; Esc on the drag puts it back', () => {
  const e = editor();
  e.setTool('text');
  click(e, 100, 100);
  const t0 = e.getSnapshot().textEdit;
  const se = { x: t0.bounds.x + t0.bounds.width, y: t0.bounds.y + t0.bounds.height };
  assert.equal(e.down({ pointerId: 2, x: se.x, y: se.y }, BOX), true);
  assert.equal(e.getSnapshot().gesture.kind, 'draft');
  e.move({ pointerId: 2, x: se.x + 120, y: se.y + 60 });
  const t1 = e.getSnapshot().textEdit;
  assert.ok(t1 && t1.style.size > 24 && e.getSnapshot().textSizePx > 24, JSON.stringify(t1 && t1.style));
  e.up(2);
  assert.ok(e.getSnapshot().textEdit, 'the box stays open to type in');
  e.down({ pointerId: 3, x: t1.bounds.x + t1.bounds.width, y: t1.bounds.y + t1.bounds.height }, BOX);
  e.move({ pointerId: 3, x: 390, y: 290 });
  e.cancel();
  assert.deepEqual(e.getSnapshot().textEdit.style.size, t1.style.size);
});

test('an input method\'s text is taken whole while it composes, then cut to fit after the words before it once it is done', () => {
  const e = editor();
  e.setTool('text');
  click(e, 0, 250);
  e.setText('ab');
  const long = 'x'.repeat(60);
  assert.equal(e.setText(`ab${long}`, { whole: true }), `ab${long}`);
  const done = e.setText(`ab${long}`);
  assert.ok(done.startsWith('ab') && done.length < 62, done);
});

test('the colour and the text size picked while typing are the words\' own; another tool, Undo or read-only put them on the canvas', () => {
  const e = editor();
  e.setTool('text');
  click(e, 100, 100);
  e.setText('Hi');
  e.setColor('#dc2626');
  e.setTextSize(48);
  assert.deepEqual({ ...e.getSnapshot().textEdit.style }, { color: '#dc2626', size: 48 });
  assert.equal(e.getSnapshot().textSizePx, 48);
  e.setTool('pen');
  assert.deepEqual(texts(e), ['Hi']);
  assert.equal(e.getSnapshot().document.objects[0].style.size, 48);
  e.setTool('text');
  click(e, 100, 200);
  e.setText('Bye');
  assert.equal(e.getSnapshot().canUndo, true);
  assert.equal(e.undo(), true, 'Undo puts the words on the canvas and takes that step back');
  assert.deepEqual(texts(e), ['Hi']);
  e.setTool('text');
  click(e, 100, 200);
  e.setText('Later');
  e.setReadOnly(true);
  assert.deepEqual(texts(e), ['Hi', 'Later']);
  assert.equal(e.getSnapshot().textEdit, null);
  e.setTextSize(500);
  assert.equal(e.getSnapshot().textSizePx, 128);
});
