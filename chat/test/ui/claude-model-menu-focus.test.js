// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the keys go in the model menu of a Claude Code or OpenCode page, as in the Claude Code panel's model menu
 * (media/model-menu-focus.js, its wiring in media/chat.js and its look in media/model-menu-focus.css): the focus stays
 * on the model button, a combobox naming the lit row, or on an OpenCode page in the filter box; Up and Down go on from
 * the models to the Effort row and the switches; Tab from the button reaches the slider, Shift+Tab from there goes back
 * to the button with the menu open, Tab from the slider leaves the menu, which closes once the focus leaves it and the
 * button. A Codex page's menu keeps its own ways. The window step claude-model-menu-focus presses the keys.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const MF = require('../../media/model-menu-focus.js');
const { el } = require('./codex-fake-page');
const { at: pageAt } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'model-menu-focus.css'), 'utf8');

/* The part of chat.js from `from` up to `to`, which must both be there. */
function partOf(from, to) {
  const a = PAGE.indexOf(from);
  assert.ok(a >= 0, from);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(b > a, to);
  return PAGE.slice(a, b);
}

/* ---------- a small page: elements in a tree, in document order, that take the focus and fire events ---------- */

const TAGS = new Set(['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA']);
function makeDoc() {
  const doc = { activeElement: null, listeners: {} };
  const node = (tag, { tab, drawn = true, ...attrs } = {}) => {
    const n = {
      nodeType: 1, tagName: tag.toUpperCase(), children: [], parent: null, attrs: { ...attrs }, drawn, disabled: false, id: '',
      get tabIndex() { if (this.attrs.tabindex !== undefined) return Number(this.attrs.tabindex); return TAGS.has(this.tagName) || (this.tagName === 'A' && this.attrs.href) ? 0 : -1; },
      set tabIndex(v) { this.attrs.tabindex = String(v); },
      append(...kids) { for (const k of kids) { k.parent = this; this.children.push(k); } return this; },
      contains(x) { for (let y = x; y; y = y.parent) if (y === this) return true; return false; },
      closest(sel) { for (let y = this; y; y = y.parent) if (sel === '[hidden], [inert]' && ('hidden' in y.attrs || 'inert' in y.attrs)) return y; return null; },
      querySelectorAll(sel) {
        assert.equal(sel, MF.FOCUSABLE);
        const out = [];
        const walk = (x) => { for (const c of x.children) { if (TAGS.has(c.tagName) || (c.tagName === 'A' && c.attrs.href) || c.attrs.tabindex !== undefined) out.push(c); walk(c); } };
        walk(this);
        return out;
      },
      getClientRects() { return this.drawn ? [{}] : []; },
      setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); },
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
      hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); },
      removeAttribute(k) { delete this.attrs[k]; },
      addEventListener(t, fn) { (this.listeners = this.listeners || {})[t] = [...((this.listeners || {})[t] || []), fn]; },
      focus() { doc.activeElement = this; },
    };
    return n;
  };
  const body = node('body');
  Object.assign(doc, {
    body,
    documentElement: node('html'),
    querySelectorAll: (sel) => body.querySelectorAll(sel),
    addEventListener(t, fn, capture) { (doc.listeners[t] = doc.listeners[t] || []).push({ fn, capture: !!capture }); },
    fire(t, ev) { for (const l of doc.listeners[t] || []) l.fn(ev); return ev; },
  });
  return { doc, node };
}

/* The message box of a page: a button before the model button, the model button, the menu (hidden in the page's
   order before the message box, as chat-panel.js puts #modelMenu before #composer), and the buttons after it. */
function page({ filter = false, slider = true } = {}) {
  const { doc, node } = makeDoc();
  const head = node('button', { name: 'headMarks' });
  const menu = node('div', { tabindex: '-1' });
  const box = filter ? node('input', { name: 'filter' }) : null;
  const list = node('div', { tabindex: '-1' });
  const effort = node('div');
  const label = node('button', { tabindex: '-1' });
  const steps = slider ? node('div', { tabindex: '0', role: 'slider' }) : null;
  const switches = node('div');
  const ultra = node('button', { tabindex: '-1' });
  effort.append(label, ...(steps ? [steps] : []));
  switches.append(ultra);
  menu.append(...(box ? [box] : []), list, effort, switches);
  const input = node('textarea');
  const ring = node('button', { name: 'ring' });
  const pill = node('button', { name: 'model' });
  const hidden = node('button', { name: 'plan', hidden: '' });
  const disabled = node('button', { name: 'ctx' });
  disabled.disabled = true;
  const info = node('button', { name: 'info' });
  const mode = node('select', { name: 'mode' });
  const tools = node('div').append(ring, pill, hidden, disabled, info, mode);
  const form = node('form').append(input, tools);
  const dock = node('div').append(menu, form);
  doc.body.append(head, dock);
  return { doc, node, head, menu, box, list, effort, label, steps, ultra, input, ring, pill, hidden, info, mode, dock };
}

const tab = (target, extra = {}) => ({ key: 'Tab', target, shiftKey: false, ...extra });

test('Tab from the model button goes to the slider, the menu\'s one stop, and on from there past the button, out of the menu', () => {
  const p = page();
  const how = { pill: p.pill, menu: p.menu, doc: p.doc };
  assert.deepEqual(MF.stops(p.menu), [p.steps], 'the list, the Effort label and the switch are no stops');
  assert.equal(MF.tabTo(tab(p.pill), how), p.steps, 'from the button to the slider');
  assert.equal(MF.tabTo(tab(p.steps), how), p.info, 'from the slider to the stop after the button, past the hidden and the disabled ones');
  assert.equal(MF.after(p.doc, p.pill, p.menu), p.info);
  assert.equal(MF.tabTo(tab(p.steps, { shiftKey: true }), how), p.pill, 'Shift+Tab from the slider back to the button');
  assert.equal(MF.tabTo(tab(p.pill, { shiftKey: true }), how), null, 'Shift+Tab from the button is the page\'s: to the stop before it');
  assert.equal(MF.tabTo(tab(p.input), how), null, 'a Tab elsewhere is the page\'s');
  for (const mod of ['ctrlKey', 'altKey', 'metaKey']) assert.equal(MF.tabTo(tab(p.pill, { [mod]: true }), how), null, mod);
  assert.equal(MF.tabTo({ key: 'ArrowDown', target: p.pill }, how), null);
});

test('with no slider Tab from the button stays the page\'s; with a filter box it is the first stop and the slider the last', () => {
  const bare = page({ slider: false });
  assert.equal(MF.tabTo(tab(bare.pill), { pill: bare.pill, menu: bare.menu, doc: bare.doc }), null, 'no stop in the menu');
  const p = page({ filter: true });
  const how = { pill: p.pill, menu: p.menu, doc: p.doc };
  assert.deepEqual(MF.stops(p.menu), [p.box, p.steps]);
  assert.equal(MF.tabTo(tab(p.box), how), null, 'from the filter box to the slider, as the page orders them');
  assert.equal(MF.tabTo(tab(p.box, { shiftKey: true }), how), p.pill, 'from the filter box back to the button');
  assert.equal(MF.tabTo(tab(p.steps, { shiftKey: true }), how), null, 'from the slider back to the filter box, the page\'s');
  assert.equal(MF.tabTo(tab(p.steps), how), p.info, 'from the slider out of the menu');
  assert.equal(MF.tabTo(tab(p.pill), how), p.box, 'from the button to the filter box');
});

test('the menu closes once the focus goes anywhere but the menu, the button or the message box, and not when it goes nowhere', () => {
  const p = page();
  const how = { pill: p.pill, menu: p.menu, keep: (to) => to === p.input };
  assert.equal(MF.leaves(p.info, how), true, 'the stop after the button');
  assert.equal(MF.leaves(p.ring, how), true, 'the stop before it');
  assert.equal(MF.leaves(p.steps, how), false, 'the slider');
  assert.equal(MF.leaves(p.menu, how), false, 'the menu');
  assert.equal(MF.leaves(p.pill, how), false, 'the button');
  assert.equal(MF.leaves(p.input, how), false, 'the message box, as the panel keeps its menu open for its box');
  assert.equal(MF.leaves(null, how), false, 'nowhere: a window losing the focus');
  assert.equal(MF.leaves({}, how), false, 'no element');
});

test('a key pressed in the menu is the menu\'s but on the slider, which leaves it only Escape; none during composition', () => {
  const p = page();
  const how = { menu: p.menu, own: p.effort };
  assert.equal(MF.menuKey({ key: 'ArrowDown', target: p.menu }, how), true);
  assert.equal(MF.menuKey({ key: 'ArrowDown', target: p.steps }, how), false, 'Up and Down on the slider are its own, as on the panel');
  assert.equal(MF.menuKey({ key: 'Enter', target: p.steps }, how), false);
  assert.equal(MF.menuKey({ key: 'Escape', target: p.steps }, how), true, 'Escape on it closes the menu');
  assert.equal(MF.menuKey({ key: 'ArrowDown', target: p.input }, how), false, 'outside the menu');
  assert.equal(MF.menuKey({ key: 'ArrowDown', target: p.menu, isComposing: true }, how), false);
  assert.equal(MF.menuKey({ key: 'ArrowDown', target: p.menu, keyCode: 229 }, how), false);
});

test('each row an id by its place; while open the holder of the keys names the lit row and the list, the list owning the rows outside it', () => {
  const p = page();
  p.list.setAttribute('id', 'modelList');
  const a = p.node('div');
  const b = p.node('div');
  p.list.append(a, b);
  const rows = [a, b, p.label, p.ultra];
  MF.mark({ rows, index: 2, holder: p.pill, list: p.list, open: true });
  assert.deepEqual(rows.map((r) => r.id), ['model-option-0', 'model-option-1', 'model-option-2', 'model-option-3']);
  assert.deepEqual([p.pill.getAttribute('aria-activedescendant'), p.pill.getAttribute('aria-controls'), p.list.getAttribute('aria-owns')],
    ['model-option-2', 'modelList', 'model-option-2 model-option-3']);
  MF.mark({ rows: [a, b], index: 1, holder: p.pill, list: p.list, open: true });
  assert.deepEqual([p.pill.getAttribute('aria-activedescendant'), p.list.hasAttribute('aria-owns')], ['model-option-1', false], 'no rows outside the list: none owned');
  MF.mark({ rows, index: 2, holder: p.pill, list: p.list, open: false });
  assert.deepEqual(['aria-activedescendant', 'aria-controls'].map((k) => p.pill.hasAttribute(k)).concat(p.list.hasAttribute('aria-owns')), [false, false, false], 'shut: none of them');
});

test('a press in the message box marks the menu until the next key or a press elsewhere; the pointer over it is claude-pointer-leads.js\'s mark', () => {
  const p = page();
  MF.watchPointer({ doc: p.doc, menu: p.menu, area: p.dock });
  p.doc.fire('pointerdown', { target: p.pill });
  assert.equal(p.menu.hasAttribute('data-pressed-last'), true, 'a press on the model button');
  p.doc.fire('keydown', { key: 'ArrowDown', target: p.pill });
  assert.equal(p.menu.hasAttribute('data-pressed-last'), false, 'a key takes it off');
  p.doc.fire('pointerdown', { target: p.list });
  assert.equal(p.menu.hasAttribute('data-pressed-last'), true, 'a press in the menu');
  p.doc.fire('pointerdown', { target: p.head });
  assert.equal(p.menu.hasAttribute('data-pressed-last'), false, 'a press outside the message box');
  p.doc.fire('mousemove', { target: p.list });
  assert.equal(p.menu.hasAttribute('data-pointer-leads'), false, 'not this file\'s mark');
  assert.equal(require('../../media/claude-pointer-leads.js').MARK, 'data-pointer-leads', 'the mark the look reads');
});

test('a menu opened by a click, from the pointer or a script, is marked as opened by a press whatever keys came before; one opened with Enter or Space is not', () => {
  const p = page();
  MF.watchPointer({ doc: p.doc, menu: p.menu, area: p.dock });
  p.doc.fire('keydown', { key: 'a', target: p.input });
  assert.equal(p.menu.hasAttribute('data-pressed-last'), false, 'keys typed in the message box before');
  assert.equal(MF.openedBy(p.menu, { type: 'click', isTrusted: false, detail: 0 }), true, 'a script\'s click');
  assert.equal(p.menu.hasAttribute('data-pressed-last'), true, 'so its lit row has no ring');
  p.doc.fire('keydown', { key: 'ArrowDown', target: p.pill });
  assert.equal(p.menu.hasAttribute('data-pressed-last'), false, 'until a key moves it');
  assert.equal(MF.openedBy(p.menu, { type: 'click', isTrusted: true, detail: 1 }), true, 'the pointer\'s click');
  assert.equal(p.menu.hasAttribute('data-pressed-last'), true);
  p.doc.fire('keydown', { key: 'Enter', target: p.pill });
  assert.equal(MF.openedBy(p.menu, { type: 'click', isTrusted: true, detail: 0 }), false, 'the click Enter or Space makes on the button');
  assert.equal(p.menu.hasAttribute('data-pressed-last'), false, 'which leaves the highlighted row its ring');
  assert.equal(MF.openedBy(p.menu, null), false);
  assert.equal(MF.openedBy(p.menu, { type: 'keydown', isTrusted: true, detail: 0 }), false);
  /* The page passes the model button's click on. */
  assert.match(PAGE, /modelSel\.addEventListener\('click', \(e\) => \{\n\s*if \(!modelMenu\.hidden\) \{ closeModels\(true\); return; \}\n\s*openModels\(\);\n\s*if \(MF\) MF\.openedBy\(modelMenu, e\);\n\s*\}\);/);
});

test('wired, Tab moves the keys only while the menu is open, and the focus leaving closes it', () => {
  const p = page();
  let open = true;
  const closed = [];
  MF.wire({ doc: p.doc, pill: p.pill, menu: p.menu, area: p.dock, isOpen: () => open, close: () => { closed.push(true); open = false; }, keep: (to) => to === p.input });
  const press = (target, extra) => { const ev = { ...tab(target, extra), prevented: false, preventDefault() { this.prevented = true; } }; return p.doc.fire('keydown', ev); };
  assert.ok(p.doc.listeners.keydown.some((l) => l.capture), 'before the page\'s own keys');
  assert.deepEqual([press(p.pill).prevented, p.doc.activeElement], [true, p.steps]);
  assert.deepEqual([press(p.steps, { shiftKey: true }).prevented, p.doc.activeElement], [true, p.pill]);
  assert.equal(press(p.pill, { shiftKey: true }).prevented, false);
  p.doc.fire('focusout', { relatedTarget: p.input });
  p.doc.fire('focusout', { relatedTarget: p.steps });
  assert.deepEqual(closed, [], 'to the message box or the slider');
  p.doc.fire('focusout', { relatedTarget: p.info });
  assert.deepEqual(closed, [true], 'past the button');
  p.doc.activeElement = p.pill;
  assert.equal(press(p.pill).prevented, false, 'shut: Tab is the page\'s');
});

/* ---------- the page's wiring ---------- */

test('on a Claude Code page the model button keeps the keys as a combobox named as the panel\'s; on an OpenCode page the filter box; a Codex page as it was', () => {
  assert.match(PAGE, /const MF = AGENT !== 'Codex' && window\.ModelMenuFocus \? window\.ModelMenuFocus : null;/);
  assert.match(PAGE, /const keyHolder = \(\) => \(modelFilter\.hidden \? modelSel : modelFilter\);/);
  const init = partOf('  if (MF) {\n    modelMenu.removeAttribute(\'role\');', '  /* "Model" over the list;');
  assert.match(init, /modelMenu\.removeAttribute\('aria-label'\);/, 'the menu no dialog of its own');
  assert.match(init, /modelList\.id = 'modelList';/);
  assert.match(init, /keyHolder\(\)\.setAttribute\('role', 'combobox'\);/);
  assert.match(init, /if \(modelFilter\.hidden\) modelSel\.setAttribute\('aria-label', 'Switch model or effort'\);/, 'the panel\'s name for its button');
  assert.match(init, /modelFilter\.setAttribute\('aria-autocomplete', 'list'\);/);
  assert.match(PAGE, /if \(MF\) \{ modelTitle\.id = 'modelTitle'; modelList\.setAttribute\('aria-labelledby', 'modelTitle'\); \}/, 'the list named Model');
  assert.match(PAGE, /\(MF \? keyHolder\(\) : modelFilter\.hidden \? modelMenu : modelFilter\)\.focus\(\);/, 'opened, the holder of the keys has them');
  assert.ok(pageAt('model-menu-focus.js') > 0 && pageAt('model-menu-focus.js') < pageAt('chat.js'), 'loaded before chat.js');
});

test('the keys go on from the models to the Effort row and the switches, which are rows of the list and no stops of Tab', () => {
  assert.match(PAGE, /const ROWS = MF \? '\.model-action, \.model-recent-row, \.model-row, \.model-more, \.model-variant, \.model-effort-label, \.model-switch' : '\.model-action, \.model-recent-row, \.model-row, \.model-more, \.model-variant';/);
  const mark = partOf('  function markModel() {', '    const a = rows[modelIndex];');
  assert.match(mark, /\n\s*nameLit\(rows\);/);
  assert.match(PAGE, /const nameLit = \(rows = modelRows\(\)\) => \{ if \(MF\) MF\.mark\(\{ rows, index: modelIndex, holder: keyHolder\(\), list: modelList, open: !modelMenu\.hidden \}\); \};/);
  assert.match(PAGE, /el: modelMenu, rows: modelRows, pick: \(row\) => \{ modelIndex = modelRows\(\)\.indexOf\(row\); nameLit\(\); \}/, 'a row the pointer lit named too');
  assert.match(partOf('  function closeModels(refocus) {', '    if (refocus) input.focus();'), /if \(MF\) markModel\(\);/, 'shut, the button names none');
  assert.match(partOf('  function renderEffort() {', '    effortBox.title = '), /if \(ES\) label\.setAttribute\('role', 'option'\);/);
  assert.match(PAGE, /const ES = AGENT !== 'Codex' && window\.EffortSlider \? window\.EffortSlider : null;/, 'on the pages MF wires, not on a Codex page');
  assert.match(partOf('  function renderSwitches() {', '  function flipSwitch(row) {'), /if \(MF\) \{ row\.setAttribute\('role', 'option'\); row\.tabIndex = -1; \}\n\s*row\.setAttribute\('aria-checked', on \? 'true' : 'false'\);/);
  assert.match(PAGE, /if \(!MF\) \{\n\s*effortBox\.setAttribute\('role', 'group'\);/, 'no group round the slider but on a Codex page');
  assert.match(PAGE, /if \(!MF\) \{\n\s*switchBox\.setAttribute\('role', 'group'\);/);
  const act = partOf('  function activateModelRow(row) {', '    if (row.dataset.family)');
  assert.match(act, /if \(row\.classList\.contains\('model-effort-label'\)\) \{\n\s*const now = effortShown\(\);\n\s*const next = now \? C\.nextEffort\(now\) : '';\n\s*if \(next\) pickEffort\(next\);\n\s*return;\n\s*\}/, 'Enter on the Effort row: the next level');
  assert.match(act, /if \(row\.classList\.contains\('model-switch'\)\) \{ flipSwitch\(row\); return; \}/, 'on a switch\'s row: its other value');
  assert.match(PAGE, /function flipSwitch\(row\) \{\n\s*const o = switchesNow\(\)\.find\(\(x\) => x\.id === row\.dataset\.option\);\n\s*if \(o\) api\.postMessage\(\{ type: 'setOption', id: o\.id, value: o\.value === 'on' \? 'off' : 'on' \}\);/);
  assert.match(PAGE, /const row = e\.target\.closest\('button\.model-switch'\);\n\s*if \(row\) flipSwitch\(row\);/, 'a click as before');
});

test('a Claude Code page takes the keys pressed on the model button and, of those in the menu, the ones its slider leaves it; Space as Enter', () => {
  const keys = partOf("  if (modelFilter.hidden && !MF) modelMenu.addEventListener('keydown', modelKeys);", '  /* Tab from the model button');
  assert.match(keys, /if \(e\.key === ' ' && !e\.altKey && !e\.ctrlKey && !e\.metaKey && !e\.shiftKey\) \{\n\s*e\.preventDefault\(\);\n\s*if \(!e\.repeat\) activateModelRow\(modelRows\(\)\[modelIndex\]\);/);
  assert.match(keys, /modelSel\.addEventListener\('keydown', menuKeys\);/, 'on the button, before the page\'s Esc that stops the turn');
  assert.match(keys, /modelMenu\.addEventListener\('keydown', \(e\) => \{ if \(MF\.menuKey\(e, \{ menu: modelMenu, own: effortBox \}\)\) menuKeys\(e\); \}\);/);
  assert.match(keys, /document\.addEventListener\('keydown', \(e\) => \{ if \(e\.target === document\.body\) menuKeys\(e\); \}, true\);/);
  assert.match(PAGE, /if \(MF\) MF\.wire\(\{ doc: document, pill: modelSel, menu: modelMenu, area: dock, isOpen: \(\) => !modelMenu\.hidden, close: \(\) => closeModels\(false\), keep: \(to\) => to === input \}\);/);
  assert.match(partOf('  const modelKeys = (e) => {', '\n  /* The level a key takes'), /\} else if \(e\.key === 'Escape'\) \{\n\s*e\.preventDefault\(\);\n\s*e\.stopPropagation\(\);\n\s*closeModels\(true\);/,
    'Escape on the button goes no further, to the page\'s Esc that would stop the turn');
});

/* The model list's keys, with `rows` its rows, the `index`th lit (as in claude-menu-rest.test.js). */
function modelKeysOf(rows, index, now = { values: ['low', 'medium', 'high'].map((v) => ({ value: v, name: v })), value: 'medium', name: 'medium' }) {
  const src = `${partOf('  const modelKeys = (e) => {', '\n  /* The level a key takes')}\n${partOf('  function stepEffortByKey(e, pick) {', "\n  modelFilter.addEventListener('keydown', modelKeys);")}`;
  const got = { picked: [], activated: [] };
  const ES = require('../../media/effort-slider.js');
  // eslint-disable-next-line no-new-func
  const modelKeys = new Function('modelRows', 'modelIndex', 'markModel', 'activateModelRow', 'closeModels', 'modelFilter', 'toggleFamily', 'ES', 'effortBox', 'effortShown', 'pickEffort', 'sayToReader',
    `${src}\nreturn modelKeys;`)(() => rows, index, () => {}, (r) => got.activated.push(r), () => {}, { value: '', hidden: true }, () => {}, ES, { hidden: false }, () => now,
    (v) => got.picked.push(v), () => {});
  const key = (k) => { const ev = { key: k, prevented: false, preventDefault() { this.prevented = true; }, stopPropagation() {} }; modelKeys(ev); return ev; };
  return { got, key };
}

test('Left and Right with the Effort row lit move the effort, as the panel passes them to its slider; with a switch lit they do nothing', () => {
  const label = el('button', 'model-effort-label');
  const ultra = el('button', 'model-switch');
  const m = modelKeysOf([el('div', 'menu-item model-row'), label, ultra], 1);
  assert.deepEqual([m.key('ArrowRight').prevented, m.got.picked], [true, ['high']]);
  const s = modelKeysOf([el('div', 'menu-item model-row'), label, ultra], 2);
  assert.deepEqual([s.key('ArrowRight').prevented, s.got.picked], [false, []]);
  assert.deepEqual([s.key('Enter').prevented, s.got.activated], [true, [ultra]], 'Enter takes the lit switch row');
});

/* ---------- the look ---------- */

test('the lit row has the focus\'s ring while the keys moved it, none under the pointer or after a press, a clear one while the slider has the keys', () => {
  const rule = (sel) => { const i = CSS.indexOf(sel); assert.ok(i >= 0, sel); return CSS.slice(CSS.indexOf('{', i), CSS.indexOf('}', i) + 1); };
  assert.match(rule('#modelMenu:not([data-pointer-leads], [data-pressed-last]) :is(.menu-item, .model-switch).active:not(:hover)'), /outline: 1px solid var\(--at-accent\);\s*outline-offset: -1px;/);
  assert.match(rule('body.vscode-high-contrast:not([data-agent="Codex"]) #modelMenu:not([data-pointer-leads]) :is(.menu-item, .model-switch).active'), /outline: 2px solid var\(--at-accent\);\s*outline-offset: -2px;/);
  assert.match(rule('body:not([data-agent="Codex"]) #modelMenu:has(.model-effort-steps[role="slider"]:focus-visible) :is(.menu-item, .model-switch).active'), /outline: 1px solid transparent;\s*outline-offset: -1px;/);
  assert.match(rule('body.vscode-high-contrast:not([data-agent="Codex"]) #modelMenu:has(.model-effort-steps[role="slider"]:focus-visible) :is(.menu-item, .model-switch).active'), /outline-color: var\(--vscode-contrastBorder\);/);
  assert.match(CSS, /@media \(forced-colors: none\) \{\n\s*body:not\(\[data-agent="Codex"\]\) #tools \.model-pill #model\[aria-activedescendant\]:focus-visible \{\n\s*outline: none;/, 'the button no ring of its own');
  assert.match(rule('body.vscode-high-contrast:not([data-agent="Codex"]) #tools .model-pill #model[aria-activedescendant]:focus-visible'), /outline: 1px dashed var\(--at-accent\);\s*outline-offset: -1px;/);
  assert.match(rule('body.vscode-high-contrast:not([data-agent="Codex"]) #modelMenu[data-pointer-leads] .model-switch.active'), /outline: 1px dashed var\(--at-accent\);\s*outline-offset: -1px;/,
    'under the pointer in high contrast the Effort and switch rows dashed, as claude-menu-hover.css draws the rows of models');
  assert.match(rule('#modelMenu > .model-effort-box:has(> .model-effort-label.active)::after {'), /inset: 5px 5px 0;[\s\S]*z-index: -1;[\s\S]*border-radius: 4px;/, 'the Effort row inset as the list\'s rows');
  assert.match(CSS, /body:not\(\[data-agent="Codex"\]\):not\(\.vscode-high-contrast\) #modelMenu \.model-switch\.active,\n[^{]*\{\n\s*background: var\(--at-fill\);/, 'lit on the list\'s fill');
  assert.ok(pageAt('model-menu-focus.css') > pageAt('claude-model-pill.css') && pageAt('claude-model-pill.css') > pageAt('effort-slider.css') && pageAt('effort-slider.css') > pageAt('claude-look.css'),
    'after the sheets whose rules it adds to');
});
