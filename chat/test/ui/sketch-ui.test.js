// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Sketch editor's box (media/sketch-ui.js): its colours by theme, its tools in the square box and the drawer, the
 * width slider's range by tool, and the keys it takes from the page. The box itself is driven in the window steps
 * (sketch-tools, sketch-pages).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const U = require('../../media/sketch-ui.js');
const Ed = require('../../media/sketch-editor.js');

const body = (...cls) => ({ classList: { contains: (c) => cls.includes(c) } });

test('the 13 colours are Codex\'s, black first in a light theme and white in a dark one; the custom colour starts purple', () => {
  assert.deepEqual(U.swatches(false).map((c) => c[0]), ['#000000', '#6b7280', '#92400e', '#dc2626', '#f97316', '#f59e0b', '#16a34a', '#0d9488', '#06b6d4',
    '#2563eb', '#4f46e5', '#9333ea', '#db2777']);
  assert.deepEqual(U.swatches(true).map((c) => c[0]), ['#ffffff', ...U.swatches(false).slice(1).map((c) => c[0])]);
  assert.equal(U.CUSTOM_FIRST, '#a855f7');
});

test('the theme is dark in VS Code\'s dark and high contrast themes, light in a high contrast light one', () => {
  assert.equal(U.isDark(body('vscode-dark')), true);
  assert.equal(U.isDark(body('vscode-high-contrast')), true);
  assert.equal(U.isDark(body('vscode-high-contrast', 'vscode-high-contrast-light')), false);
  assert.equal(U.isDark(body('vscode-light')), false);
  assert.deepEqual([U.groundOf(true), U.groundOf(false)], ['#212121', '#ffffff']);
});

test('the square box and the drawer list the tools the editor has, in Codex\'s order; the drawer opens below 640px', () => {
  assert.deepEqual(U.toolsOf(false), ['pen', 'eraser']);
  assert.deepEqual(U.toolsOf(true), ['pen', 'eraser']);
  assert.ok(U.toolsOf(false).every((t) => Ed.TOOLS.includes(t)));
  assert.equal(U.NARROW, '(max-width: 639px)');
});

test('the slider sets the pen\'s width or the eraser\'s size, by its name', () => {
  const e = Ed.create({ color: '#000000' });
  assert.deepEqual(U.sliderOf(e.getSnapshot()), { min: 2, max: 48, value: 12, label: 'Stroke width' });
  e.setTool('eraser');
  assert.deepEqual(U.sliderOf(e.getSnapshot()), { min: 4, max: 96, value: 32, label: 'Eraser size' });
});

test('Undo and Redo by the platform\'s keys, and the message box\'s chords kept from it', () => {
  assert.equal(U.keyOf({ key: 'z', ctrlKey: true }, false), 'undo');
  assert.equal(U.keyOf({ key: 'Z', ctrlKey: true, shiftKey: true }, false), 'redo');
  assert.equal(U.keyOf({ key: 'y', ctrlKey: true }, false), 'redo');
  assert.equal(U.keyOf({ key: 'z', metaKey: true }, true), 'undo');
  assert.equal(U.keyOf({ key: 'z', ctrlKey: true }, true), null, 'Ctrl+Z on a Mac is not Undo');
  assert.equal(U.keyOf({ key: 'Enter', altKey: true }, false), 'keep');
  assert.equal(U.keyOf({ key: 'Enter', ctrlKey: true }, false), 'keep');
  assert.equal(U.keyOf({ key: 'Enter', metaKey: true }, true), 'keep');
  assert.equal(U.keyOf({ key: 'j', ctrlKey: true }, false), 'keep');
  assert.equal(U.keyOf({ key: 'Enter' }, false), null);
  assert.equal(U.keyOf({ key: 'z', ctrlKey: true, isComposing: true }, false), null);
});

test('a field the user types in keeps its own Undo; the colour and range inputs do not', () => {
  const at = (sel) => ({ isContentEditable: false, matches: (q) => q.split(',').some((part) => part.trim() === sel) || (sel === 'textarea' && q.includes('textarea')) });
  assert.equal(U.typesIn(at('textarea')), true);
  assert.equal(U.typesIn({ isContentEditable: true }), true);
  assert.equal(U.typesIn(null), false);
});

test('the box closes only once the page took the sketch; refused, it stays open and says why', () => {
  assert.equal(U.refusalOf({ refused: 'A message can have at most 8 images.' }), 'A message can have at most 8 images.');
  assert.equal(U.refusalOf({ attached: true }), '');
  assert.equal(U.refusalOf(undefined), '');
  const ui = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'sketch-ui.js'), 'utf8');
  assert.match(ui, /const refused = refusalOf\(attach\([^\n]*\)\);\n\s*if \(refused\) \{ say\(refused\); paint\(\); return; \}\n\s*finish\(\);/);
});

test('the drawer is dragged by itself, its edge above and below the canvas, not by what it holds', () => {
  const ui = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'sketch-ui.js'), 'utf8');
  assert.match(ui, /box\.addEventListener\('pointerdown', \(e\) => \{\n\s*if \(e\.target !== box\) return;/);
  const css = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'sketch-editor.css'), 'utf8');
  assert.match(css, /\.sketch-box\.sheet \{[^}]*padding-top: 16px;[^}]*padding-bottom: 16px;/);
});

test('the box\'s words are Codex\'s', () => {
  assert.equal(U.WORDS.done, 'Attach sketch');
  assert.equal(U.WORDS.saving, 'Saving sketch');
  assert.equal(U.WORDS.discardTitle, 'Discard changes?');
  assert.equal(U.WORDS.discardText, 'Your changes won\u2019t be saved');
  assert.deepEqual([U.WORDS.keep, U.WORDS.discard], ['Keep editing', 'Discard changes']);
  assert.equal(U.WORDS.close, 'Close sketch editor');
});

test('the editor\'s style sheet holds together as one the package can bundle', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'sketch-editor.css'), 'utf8');
  assert.doesNotMatch(css, /@import|@charset/);
  assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length);
});
