// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the keys go when the mode menu of a Claude Code or OpenCode page opens, as in the Claude Code panel's mode
 * menu (media/model-menu-focus.js modeStep and modeTarget, their wiring in media/chat.js openModeMenu, and the mode
 * button's look in media/claude-model-pill.css): the menu opens with the keys left on the mode button, without the
 * ring of the keys when the pointer opened it; Down and Up move them from the button to the row after or before the mode
 * in use, round at the ends, Home and End to the first and the last row, and from a row on to the next; Enter and Space
 * on the button shut the menu with the keys left there, Escape gives them back to the message box. The button takes
 * the ghost button's fill under the pointer and while its menu is open, the fill's edge while it is open, the keyboard's
 * ring round the whole button and, in a high contrast theme, a dashed ring of the focus colour under the pointer. The
 * window steps claude-menu-hover and claude-focus-ring open the menu and press the keys.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const MF = require('../../media/model-menu-focus.js');
const css = require('./css-rules');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const PILL_CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-model-pill.css'), 'utf8');
const RULES = css.rulesOf(PILL_CSS);
const of = (selector) => css.of(RULES, selector);
const P = 'body:not([data-agent="Codex"])';
const HC = 'body.vscode-high-contrast:not([data-agent="Codex"])';
const PICK = `${P} #tools .mode-pick`;

/* The part of chat.js from `from` up to `to`, which must both be there. */
function partOf(from, to) {
  const a = PAGE.indexOf(from);
  assert.ok(a >= 0, from);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(b > a, to);
  return PAGE.slice(a, b);
}

/* Rows of a mode menu, the one at `current` the mode in use. */
const rowsOf = (n, current) => Array.from({ length: n }, (_, i) => ({ name: `row ${i}`, classList: { contains: (c) => c === 'current' && i === current } }));
const press = (key, target, more = {}) => ({ key, target, ...more });

test('Down and Up go round the rows, Home and End to the ends; any other key, or no rows, goes nowhere', () => {
  assert.equal(MF.modeStep('ArrowDown', 1, 4), 2);
  assert.equal(MF.modeStep('ArrowDown', 3, 4), 0, 'from the last row to the first');
  assert.equal(MF.modeStep('ArrowUp', 1, 4), 0);
  assert.equal(MF.modeStep('ArrowUp', 0, 4), 3, 'from the first row to the last');
  assert.equal(MF.modeStep('ArrowDown', -1, 4), 0, 'with no row to go on from, Down to the first');
  assert.equal(MF.modeStep('ArrowUp', -1, 4), 3, 'and Up to the last');
  assert.equal(MF.modeStep('Home', 2, 4), 0);
  assert.equal(MF.modeStep('End', 0, 4), 3);
  for (const key of ['Enter', ' ', 'Tab', 'Escape', 'ArrowLeft', 'PageDown', 'a']) assert.equal(MF.modeStep(key, 1, 4), undefined, key);
  assert.equal(MF.modeStep('ArrowDown', 0, 0), undefined);
});

test('from the mode button the keys go on from the mode in use; from a row, from that row', () => {
  const holder = { name: 'button' };
  const rows = rowsOf(4, 3);
  const to = (key, target, more) => MF.modeTarget(press(key, target, more), { rows, holder });
  assert.equal(to('ArrowDown', holder), rows[0], 'Down from the button: the row after the mode in use, the last, is the first');
  assert.equal(to('ArrowUp', holder), rows[2], 'Up from the button: the row before the mode in use');
  assert.equal(to('Home', holder), rows[0]);
  assert.equal(to('End', holder), rows[3]);
  assert.equal(to('ArrowDown', rows[1]), rows[2], 'Down from a row: the next row');
  assert.equal(to('ArrowUp', rows[0]), rows[3]);
  const none = MF.modeTarget(press('ArrowDown', holder), { rows: rowsOf(3, -1), holder });
  assert.equal(none.name, 'row 0', 'no mode in use: Down from the button to the first row');
});

test('a key held with another, pressed during composition, or on anything but the button and the rows is not the menu\'s', () => {
  const holder = { name: 'button' };
  const rows = rowsOf(4, 1);
  for (const more of [{ shiftKey: true }, { altKey: true }, { ctrlKey: true }, { metaKey: true }, { isComposing: true }, { keyCode: 229 }]) {
    assert.equal(MF.modeTarget(press('ArrowDown', holder, more), { rows, holder }), null, JSON.stringify(more));
  }
  assert.equal(MF.modeTarget(press('ArrowDown', { name: 'elsewhere' }), { rows, holder }), null);
  assert.equal(MF.modeTarget(press('Enter', holder), { rows, holder }), null);
  assert.equal(MF.modeTarget(null, { rows, holder }), null);
  assert.equal(MF.modeTarget(press('ArrowDown', holder), { rows: [], holder }), null);
});

test('the menu opens with the keys on the mode button, with no ring of the keys when the pointer opened it', () => {
  const open = partOf('function openModeMenu(byPointer) {', 'function closeModeMenu(refocus) {');
  assert.match(open, /const at = MF \? modeSelect : /, 'the mode button where the page has media/model-menu-focus.js');
  assert.match(open, /if \(at && \(byPointer \|\| document\.activeElement !== at\)\) at\.focus\(\{ preventScroll: true, \.\.\.\(byPointer \? \{ focusVisible: false \} : \{\}\) \}\);/);
  assert.match(open, /modePick\.setAttribute\('aria-expanded', 'true'\);/, 'the button says its menu is open, which its look goes by');
  assert.match(PAGE, /if \(modeMenu\.hidden\) openModeMenu\(true\); else closeModeMenu\(true\);/, 'a press of the button opens it as by the pointer');
  /* MF is the file's on any page but Codex's, declared before the mode menu. */
  assert.ok(PAGE.indexOf("const MF = AGENT !== 'Codex' && window.ModelMenuFocus ? window.ModelMenuFocus : null;") < PAGE.indexOf('function openModeMenu('));
  assert.ok(at('model-menu-focus.js') < at('chat.js'), 'the file before chat.js');
});

test('keys on the button while the menu is open: to a row, Enter and Space shut it there, Escape back to the message box', () => {
  const keys = partOf('function modeButtonKey(e) {', 'function closeModeMenu(refocus) {');
  assert.match(keys, /MF\.modeTarget\(e, \{ rows: \[\.\.\.modeMenu\.querySelectorAll\('\.mode-row'\)\], holder: modeSelect \}\);/);
  assert.match(keys, /if \(to\) \{\s*e\.preventDefault\(\);\s*to\.focus\(\{ preventScroll: true \}\);/);
  assert.match(keys, /\(e\.key === 'Enter' \|\| e\.key === ' '\) && !e\.altKey && !e\.ctrlKey && !e\.metaKey\) \{\s*e\.preventDefault\(\);\s*closeModeMenu\(false\);/,
    'the menu shut, the keys left on the button');
  assert.match(keys, /e\.key === 'Escape'\) \{\s*e\.preventDefault\(\);\s*e\.stopPropagation\(\);\s*closeModeMenu\(true\);/, 'before the page\'s own Esc stops the turn');
  assert.match(keys, /e\.key === 'Tab'\) \{\s*closeModeMenu\(false\);/);
  const sel = partOf("modeSelect.addEventListener('keydown', (e) => {", "modeSelect.addEventListener('change'");
  assert.match(sel, /if \(MF && !modeMenu\.hidden\) \{ modeButtonKey\(e\); return; \}/, 'the open menu\'s keys before the keys that open it');
  const rows = partOf("modeMenu.addEventListener('keydown', (e) => {", "document.addEventListener('mousedown'");
  assert.match(rows, /const to = MF \? MF\.modeTarget\(e, \{ rows, holder: modeSelect \}\) : null;/, 'from a row the same keys, Home and End too');
});

test('the mode button: the ghost fill under the pointer and while open, the fill\'s edge while open, the rings', () => {
  assert.equal(of(`${PICK}:is(:hover, [aria-expanded="true"])`).background, 'var(--cc-ghost-hover)', 'as the model button\'s');
  assert.equal(of(`${PICK}[aria-expanded="true"]:not(.auto-edit)`)['box-shadow'], 'inset 0 0 0 1px var(--cc-fill-border)', 'the mode\'s own edge kept');
  const ring = of(`${PICK}:has(> #mode:focus-visible)`);
  assert.equal(ring.outline, '1px solid var(--at-accent)', 'round the whole button');
  assert.equal(ring['outline-offset'], '-2px');
  assert.equal(of(`${PICK} > #mode:focus`).outline, 'none', 'not round the select inside it, with the focus from the pointer too');
  assert.equal(of(`${HC} #tools .mode-pick:has(> #mode:focus-visible)`)['outline-width'], '2px');
  const dashed = of(`${HC} #tools .mode-pick:hover:not(:has(> #mode:focus-visible))`);
  assert.equal(dashed.outline, '1px dashed var(--at-accent)', 'a dashed ring under the pointer in a high contrast theme');
  assert.equal(dashed['outline-offset'], '-1px');
  /* Over chat.css's `.mode-pick:hover` and the footer's `#tools select:focus-visible`. */
  assert.ok(css.compare(css.specificity(`${PICK}:is(:hover, [aria-expanded="true"])`), css.specificity('.mode-pick:hover')) > 0);
  assert.ok(css.compare(css.specificity(`${PICK} > #mode:focus`), css.specificity(`${P} #tools select:focus-visible`)) > 0);
  assert.ok(css.compare(css.specificity(`${PICK} > #mode:focus`), css.specificity('select:focus-visible')) > 0);
});
