// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the keys go when the mode menu of a Claude Code or OpenCode page opens, as in the Claude Code panel's mode
 * menu (media/model-menu-focus.js modeStep and modeTarget, their wiring in media/chat.js openModeMenu, and the mode
 * button's look in media/claude-model-pill.css): the menu opens with the keys left on the mode button, without the
 * ring of the keys when the pointer opened it; Down and Up move them from the button to the row after or before the mode
 * in use, round at the ends, Home and End to the first and the last row, and from a row on to the next; Tab from the
 * button to the first row; Enter and Space on the button shut the menu with the keys left there; Escape gives them
 * back to the mode button when keys opened the menu and to the message box when the pointer did; Shift+Tab on the
 * button moves the mode on as Shift+Tab in the message box does (stepMode), the menu staying open on the mode it moved
 * to. The button takes the ghost button's fill under the pointer and while its menu is open, the fill's edge while it is
 * open, the keyboard's ring round the whole button and, in a high contrast theme, a dashed ring of the focus colour
 * under the pointer. The window steps claude-menu-hover, claude-focus-ring and cards-mode open the menu and press the
 * keys.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const MF = require('../../media/model-menu-focus.js');
const css = require('./css-rules');
const { at } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const PILL_CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-model-pill.css'), 'utf8');
const RULES = css.rulesOf(PILL_CSS);
const of = (selector) => css.of(RULES, selector);
const P = 'body[data-look="panel"]';
const HC = 'body.vscode-high-contrast[data-look="panel"]';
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
  assert.ok(PAGE.indexOf("const MF = LOOK === 'panel' && window.ModelMenuFocus ? window.ModelMenuFocus : null;") < PAGE.indexOf('function openModeMenu('));
  assert.ok(at('model-menu-focus.js') < at('chat.js'), 'the file before chat.js');
});

test('keys on the button while the menu is open: to a row, Enter and Space shut it there, Escape back where it was opened from', () => {
  const keys = partOf('function modeButtonKey(e) {', 'function closeModeMenu(refocus) {');
  assert.match(keys, /MF\.modeTarget\(e, \{ rows: \[\.\.\.modeMenu\.querySelectorAll\('\.mode-row'\)\], holder: modeSelect \}\);/);
  assert.match(keys, /if \(to\) \{\s*e\.preventDefault\(\);\s*to\.focus\(\{ preventScroll: true \}\);/);
  assert.match(keys, /\(e\.key === 'Enter' \|\| e\.key === ' '\) && !e\.altKey && !e\.ctrlKey && !e\.metaKey\) \{\s*e\.preventDefault\(\);\s*closeModeMenu\(false\);/,
    'the menu shut, the keys left on the button');
  assert.match(keys, /e\.key === 'Escape'\) \{\s*e\.preventDefault\(\);\s*e\.stopPropagation\(\);\s*closeModeMenu\('back'\);/, 'before the page\'s own Esc stops the turn');
  assert.match(keys, /e\.key === 'Tab'\) \{\s*closeModeMenu\(false\);/, 'Tab held with another key shuts it and goes on');
  const sel = partOf("modeSelect.addEventListener('keydown', (e) => {", "modeSelect.addEventListener('change'");
  assert.match(sel, /if \(MF && !modeMenu\.hidden\) \{ modeButtonKey\(e\); return; \}/, 'the open menu\'s keys before the keys that open it');
  const rows = partOf("modeMenu.addEventListener('keydown', (e) => {", "document.addEventListener('mousedown'");
  assert.match(rows, /const to = MF \? MF\.modeTarget\(e, \{ rows, holder: modeSelect \}\) : null;/, 'from a row the same keys, Home and End too');
});

test('Tab from the mode button goes to the first row; from a row, or with Shift or another key held, it is not the menu\'s', () => {
  const holder = { name: 'button' };
  const rows = rowsOf(4, 2);
  const to = (target, more) => MF.modeTarget(press('Tab', target, more), { rows, holder });
  assert.equal(to(holder), rows[0], 'the first row, as the panel\'s rows come next after its button, not the mode in use');
  assert.equal(to(rows[0]), null, 'Tab between the rows is the page\'s');
  assert.equal(to(rows[3]), null);
  for (const more of [{ shiftKey: true }, { altKey: true }, { ctrlKey: true }, { metaKey: true }, { isComposing: true }]) {
    assert.equal(to(holder, more), null, JSON.stringify(more));
  }
  assert.equal(MF.modeTarget(press('Tab', holder), { rows: [], holder }), null, 'no rows, nowhere to go');
});

/* modeButtonKey and closeModeMenu from chat.js, on stand-ins: `byKeys` whether keys opened the menu, `stepped` what
   stepMode() gives. Returns the stand-ins and what each key did. */
function buttonKeys({ byKeys, stepped }) {
  const src = partOf('  function modeButtonKey(e) {', '  if (modePick) {');
  const make = new Function('MF', 'modeMenu', 'modeSelect', 'modePick', 'input', 'stepMode', 'renderModeMenu', 'modeByKeys',
    `${src}\nreturn { modeButtonKey, closeModeMenu };`);
  const seen = [];
  const rows = rowsOf(3, 1).map((r, i) => ({ ...r, focus: () => seen.push(['row', i]) }));
  const menu = { hidden: false, querySelectorAll: () => rows };
  const sel = { name: 'button', focus: (o) => seen.push(['button', o]) };
  const box = { focus: () => seen.push(['box']) };
  const pick = { expanded: 'true', setAttribute(k, v) { if (k === 'aria-expanded') this.expanded = v; } };
  const fns = make(MF, menu, sel, pick, box, () => { seen.push(['stepMode']); return stepped; }, () => seen.push(['render']), byKeys);
  const key = (k, more = {}) => {
    const e = { key: k, target: sel, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, ...more };
    fns.modeButtonKey(e);
    return e;
  };
  return { ...fns, key, seen, menu, pick };
}

test('Escape gives the keys back to the mode button when keys opened the menu, to the message box when the pointer did', () => {
  const keys = buttonKeys({ byKeys: true });
  const e = keys.key('Escape');
  assert.ok(e.prevented && e.stopped, 'before the page\'s own Esc stops the turn');
  assert.equal(keys.menu.hidden, true);
  assert.equal(keys.pick.expanded, 'false');
  assert.deepEqual(keys.seen, [['button', { preventScroll: true }]], 'opened with the keys: back to the mode button, its ring kept');
  const pointer = buttonKeys({ byKeys: false });
  pointer.key('Escape');
  assert.deepEqual(pointer.seen, [['box']], 'opened with the pointer: back to the message box');
  /* A pick and a press of the button with the menu open still give the keys to the message box, however it opened. */
  const picked = buttonKeys({ byKeys: true });
  picked.closeModeMenu(true);
  assert.deepEqual(picked.seen, [['box']]);
  const shut = buttonKeys({ byKeys: true });
  shut.closeModeMenu(false);
  assert.deepEqual(shut.seen, [], 'shut leaving the focus where it is');
  /* The menu's rows send Escape the same way (opened with the keys, a row has them when Escape is pressed). */
  const rows = partOf("modeMenu.addEventListener('keydown', (e) => {", "document.addEventListener('mousedown'");
  assert.match(rows, /e\.key === 'Escape'\) \{\s*e\.preventDefault\(\);\s*e\.stopPropagation\(\);\s*closeModeMenu\('back'\);/);
  const open = partOf('function openModeMenu(byPointer) {', 'function modeButtonKey(e) {');
  assert.match(open, /modeByKeys = !byPointer;/, 'the menu keeps how it was opened');
});

test('Tab on the mode button goes into the menu, which stays open; Shift+Tab moves the mode on with the menu kept open on it', () => {
  const tab = buttonKeys({ byKeys: true });
  const t = tab.key('Tab');
  assert.ok(t.prevented);
  assert.deepEqual(tab.seen, [['row', 0]], 'the first row has the keys');
  assert.equal(tab.menu.hidden, false, 'the menu stays open');
  const set = buttonKeys({ byKeys: true, stepped: 'set' });
  const s = set.key('Tab', { shiftKey: true });
  assert.ok(s.prevented, 'the keys stay on the button');
  assert.deepEqual(set.seen, [['stepMode'], ['render']], 'the mode moved on, the menu drawn again on it');
  assert.equal(set.menu.hidden, false, 'and still open');
  assert.equal(set.pick.expanded, 'true');
  const asked = buttonKeys({ byKeys: true, stepped: 'asked' });
  const a = asked.key('Tab', { shiftKey: true });
  assert.ok(a.prevented);
  assert.equal(asked.menu.hidden, true, '"Switch to bypass permissions?" in its place: the menu shut under the question');
  assert.deepEqual(asked.seen, [['stepMode']], 'the question takes the keys itself');
  const none = buttonKeys({ byKeys: true, stepped: '' });
  const n = none.key('Tab', { shiftKey: true });
  assert.ok(!n.prevented, 'no mode to move on to: Shift+Tab goes on as the page\'s');
  assert.equal(none.menu.hidden, true);
  const held = buttonKeys({ byKeys: true, stepped: 'set' });
  held.key('Tab', { shiftKey: true, ctrlKey: true });
  assert.deepEqual(held.seen, [], 'held with another key, not a move of the mode');
  assert.equal(held.menu.hidden, true);
});

test('Shift+Tab moves the mode on from the message box and from the mode button through the one stepMode', () => {
  const src = partOf('  function stepMode() {', '  /* The pill\'s icon is the mode\'s');
  /* Without the Claude Code page's run of presses (MPK, claude-mode-picks.test.js checks it). */
  const make = new Function('optionSels', 'C', 'modeOption', 'CL', 'Event', 'MPK', 'modeCycle', 'stepCycle', `${src}\nreturn stepMode;`);
  const C = require('../../media/composer.js');
  const run = ({ values, value, refused, asks, agreed }) => {
    const changes = [];
    const sel = { hidden: false, disabled: false, value, options: values.map((v) => ({ value: v, disabled: false })), dispatchEvent: (e) => changes.push([e.type, sel.value]) };
    const asked = [];
    const cl = { askBypassSwitch: (cycled) => { asked.push(cycled); return !!asks; } };
    const stepMode = make({ mode: sel }, C, () => ({ id: 'mode', bypassRefused: refused === true, ...(agreed ? { bypassAgreed: true } : {}) }), cl, class { constructor(type) { this.type = type; } }, null, null, undefined);
    return { got: stepMode(), value: sel.value, changes, asked };
  };
  assert.deepEqual(run({ values: ['default', 'acceptEdits', 'plan', 'auto'], value: 'auto' }), { got: 'set', value: 'default', changes: [['change', 'default']], asked: [] }, 'round to the first');
  assert.deepEqual(run({ values: ['default', 'plan', 'bypassPermissions'], value: 'plan' }), { got: 'set', value: 'default', changes: [['change', 'default']], asked: [] },
    'Bypass permissions passed over in a conversation that has not been in it');
  assert.deepEqual(run({ values: ['default', 'plan', 'bypassPermissions'], value: 'plan', agreed: true }), { got: 'set', value: 'bypassPermissions', changes: [['change', 'bypassPermissions']], asked: [true] },
    'gone round to in one that has, Claude Code\'s question asked first where it has one');
  assert.deepEqual(run({ values: ['default', 'plan', 'bypassPermissions'], value: 'plan', agreed: true, refused: true }), { got: 'set', value: 'default', changes: [['change', 'default']], asked: [] },
    'Bypass permissions the program refused passed over for the default mode');
  assert.deepEqual(run({ values: ['default', 'plan', 'bypassPermissions'], value: 'plan', agreed: true, asks: true }), { got: 'asked', value: 'plan', changes: [], asked: [true] },
    'Claude Code\'s question in its place, asked as from Shift+Tab');
  assert.deepEqual(run({ values: ['default', 'plan', 'bypassPermissions'], value: 'bypassPermissions' }), { got: 'set', value: 'default', changes: [['change', 'default']], asked: [] },
    'from Bypass permissions it goes on to the first mode');
  assert.deepEqual(run({ values: ['default'], value: 'default' }), { got: '', value: 'default', changes: [], asked: [] }, 'one mode, nothing to move on to');
  const box = partOf("/* Shift+Tab moves the permission mode on to the next one, as in Claude Code's panel (stepMode). */", '/* Up and Down in an empty box');
  assert.match(box, /&& stepMode\(\)\) \{\s*e\.preventDefault\(\);\s*return;\s*\}/, 'the message box\'s Shift+Tab is the same function');
  assert.ok(!/C\.nextMode\(/.test(box), 'with no second copy of it');
  const keys = partOf('function modeButtonKey(e) {', 'function closeModeMenu(refocus) {');
  assert.match(keys, /const stepped = stepMode\(\);/);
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
