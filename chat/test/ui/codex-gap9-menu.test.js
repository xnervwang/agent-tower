// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model popup of a Codex conversation's page and of the sidebar's home page, as Codex's composer has it on both: a
 * 254px box of two views that flip in place, the effort's slider under a head that is the "Select model" button, and
 * the list of models that button flips to.
 *   the list      Select model over Default (the recommended set, checked while the choice is not explicit) and the
 *                 models in Codex's order by their short names, the one in use checked while the choice is explicit;
 *                 no filter
 *   the place     over the button with its right edge at the button's and 8px between, 7px from the page's sides at
 *                 the least; under it when it has no room over it
 *   the keys      Tab, Down and Up round the view's controls, Home and End to the list's ends, Escape closes; the
 *                 button flips to the list with the focus on the row in use when a key pressed it
 *   the motion    the height over 0.32s, the views fading over 0.2s and sliding 10px, none for less motion
 *   both pages    chat.js hands its Codex page's popup to codex-chrome.js; the home page builds the same views and
 *                 embeds their style; a Claude Code or OpenCode page keeps its own popup
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CSS = read('media', 'codex-chrome.css');
const rule = (css, sel) => { const i = css.indexOf(`${sel} {`); assert.ok(i >= 0, `no rule ${sel}`); return css.slice(i, css.indexOf('}', i)); };
const homeHtml = () => require('../../src/host/chat-sidebar').emptyPage('n0nce', { csp: 'x', head: '', tail: '' });

const MODELS = [
  { id: 'codex/gpt-6.3-astra', name: 'GPT-6.3-Astra', efforts: ['low', 'medium', 'high', 'xhigh', 'ultra', 'persistent'] },
  { id: 'codex/gpt-5.6-sol', name: 'GPT-5.6-Sol', efforts: ['low', 'medium', 'high', 'xhigh', 'ultra'] },
  { id: 'codex/gpt-5.6-terra', name: 'GPT-5.6-Terra', efforts: ['low', 'medium', 'high', 'xhigh'] },
  { id: 'codex/gpt-5.5', name: 'GPT-5.5', efforts: ['low', 'medium', 'high'] },
];
const SET = CH.defaultSet(MODELS);

/* A page of elements enough for the popup: classes, attributes, data, children, a few selectors, the focus and keys. */
function fakePage({ width = 900, height = 800 } = {}) {
  const docListeners = [];
  const doc = { activeElement: null, addEventListener(type, fn, capture) { docListeners.push({ type, fn, capture }); } };
  const matches = (e, sel) => sel.split(',').map((s) => s.trim()).some((s) => {
    const parts = s.match(/(\.[\w-]+|\[[^\]]+\]|^[a-z]+)/g) || [];
    return parts.length > 0 && parts.join('') === s && parts.every((p) => {
      if (p[0] === '.') return e.classList.contains(p.slice(1));
      if (p[0] === '[') { const m = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(p); return m && (m[2] === undefined ? e.getAttribute(m[1]) !== null : e.getAttribute(m[1]) === m[2]); }
      return e.tagName.toLowerCase() === p;
    });
  });
  const make = (tag) => {
    const e = {
      tagName: tag.toUpperCase(), ownerDocument: doc, children: [], parentNode: null, attrs: {}, dataset: {}, listeners: {}, className: '', hidden: false, inert: false,
      disabled: false, text: '', html: '', tabIndex: -1, h: 0, scrollTop: 0,
      style: { setProperty(k, v) { this[k] = v; } },
      get childElementCount() { return this.children.length; },
      get textContent() { return this.text + this.children.map((c) => c.textContent).join(''); },
      set textContent(t) { this.text = String(t); this.children = []; },
      set innerHTML(h) { this.html = String(h); this.children = []; },
      get innerHTML() { return this.html; },
      get offsetHeight() { return this.h; },
      get isConnected() { let x = this; while (x.parentNode) x = x.parentNode; return x === body; },
      append(...xs) { for (const x of xs) { if (x.parentNode) x.parentNode.children = x.parentNode.children.filter((c) => c !== x); x.parentNode = this; this.children.push(x); } },
      replaceChildren(...xs) { for (const c of this.children) c.parentNode = null; this.children = []; this.append(...xs); },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
      removeAttribute(k) { delete this.attrs[k]; },
      addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
      fire(type, ev = {}) { const ev2 = { target: this, detail: 1, preventDefault() {}, stopPropagation() {}, ...ev }; for (const fn of this.listeners[type] || []) fn(ev2); return ev2; },
      click(detail = 1) { return this.fire('click', { detail }); },
      focus() { doc.activeElement = this; },
      contains(x) { for (let y = x; y; y = y.parentNode) if (y === this) return true; return false; },
      closest(sel) { for (let y = this; y; y = y.parentNode) if (y.classList && matches(y, sel)) return y; return null; },
      all() { return this.children.flatMap((c) => [c, ...c.all()]); },
      querySelectorAll(sel) { return this.all().filter((x) => matches(x, sel)); },
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
      getClientRects() { for (let y = this; y; y = y.parentNode) if (y.hidden) return []; return this.isConnected ? [1] : []; },
      getBoundingClientRect() { return this.rect || { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; },
    };
    e.classList = {
      contains: (c) => e.className.split(/\s+/).includes(c),
      add: (c) => { if (!e.classList.contains(c)) e.className = `${e.className} ${c}`.trim(); },
      remove: (c) => { e.className = e.className.split(/\s+/).filter((x) => x && x !== c).join(' '); },
      toggle: (c, on) => (on ? e.classList.add(c) : e.classList.remove(c)),
    };
    return e;
  };
  doc.createElement = make;
  const body = make('body');
  const frames = [];
  const win = { innerWidth: width, innerHeight: height, requestAnimationFrame: (fn) => { frames.push(fn); return frames.length; } };
  doc.defaultView = win;
  const key = (key, more = {}) => { let stopped = false; const ev = { key, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, defaultPrevented: false, ...more,
    preventDefault() { ev.defaultPrevented = true; }, stopPropagation() {}, stopImmediatePropagation() { stopped = true; } };
  for (const l of docListeners) if (l.type === 'keydown' && !stopped) l.fn(ev); return ev; };
  const frame = () => { while (frames.length) frames.shift()(); };
  return { doc, win, body, make, key, frame };
}

/* A popup on a fake page: its box in the page, a model button at `pill`, a slider view as a conversation's page draws
   it (the head, Reset to default, the track), and the list of MODELS. */
function popup({ pill = { left: 700, right: 816, top: 747, bottom: 775 }, width = 900, height = 800, explicit = true } = {}) {
  const P = fakePage({ width, height });
  const box = P.make('div');
  box.hidden = false;
  P.body.append(box);
  const anchor = P.make('button');
  anchor.rect = { ...pill, width: pill.right - pill.left, height: pill.bottom - pill.top };
  P.body.append(anchor);
  const closed = [];
  const shell = CH.pickerShell(box, { doc: P.doc, win: P.win, close: (refocus) => { closed.push(refocus); box.hidden = true; } });
  const reset = P.make('button');
  reset.setAttribute('aria-label', CH.RESET_WORDS);
  const { top, toggle } = CH.pickerHead(P.doc, { pair: !explicit, effort: { text: 'Medium', cls: 'cx-effort-name' }, model: '6.3 Astra', reset: explicit ? reset : null });
  toggle.addEventListener('click', (c) => shell.flip('advanced', { keyboard: c.detail === 0 }));
  const slide = P.make('div');
  slide.className = 'cx-mp-slide';
  const track = P.make('div');
  track.className = 'cx-effort-track';
  track.setAttribute('role', 'slider');
  slide.append(track);
  const effort = P.make('div');
  effort.className = 'model-effort-box cx-effort';
  effort.append(top, slide);
  shell.simple.append(effort);
  shell.simple.h = 94.7;
  const picked = [];
  shell.fill(CH.pickerRows({ models: MODELS, model: 'codex/gpt-6.3-astra', effort: 'medium', set: SET, explicit }), { pick: (r, how) => picked.push([r.kind, r.id, how.keyboard]) });
  return { ...P, box, anchor, shell, top, toggle, reset, track, picked, closed };
}

test('the list as Codex\'s: Default over the models in Codex\'s order by their short names, the one in use checked', () => {
  const explicit = CH.pickerRows({ models: MODELS, model: 'codex/gpt-6.3-astra', effort: 'medium', set: SET, explicit: true });
  assert.deepEqual(explicit.map((r) => [r.kind, r.name, r.checked]), [['default', 'Default', false], ['model', '6.3 Astra', true], ['model', '5.6 Sol', false], ['model', '5.6 Terra', false], ['model', '5.5', false]]);
  assert.equal(explicit[0].line, 'Recommended set of models');
  const onDefault = CH.pickerRows({ models: MODELS, model: 'codex/gpt-5.6-sol', effort: 'medium', set: SET, explicit: false });
  assert.deepEqual(onDefault.map((r) => r.checked), [true, false, false, false, false], 'on the default slider Default is checked, not its model');
  const custom = CH.pickerRows({ models: MODELS, model: 'codex/openai.gpt-6.1-sol', effort: 'medium', set: SET, explicit: true });
  assert.deepEqual(custom.map((r) => r.checked), [false, false, false, false, false], 'a model Codex does not list has no row to check');
  assert.deepEqual(CH.pickerRows({ models: MODELS, model: 'codex/gpt-5.5', effort: 'high', set: [], explicit: false }).map((r) => [r.name, r.checked]),
    [['6.3 Astra', false], ['5.6 Sol', false], ['5.6 Terra', false], ['5.5', true]], 'without a default slider no Default, and the model in use checked');
  assert.deepEqual(CH.PICKER_WORDS.heading, 'Select model');
});

test('the box over its button, its right edge at the button\'s and 8px between, kept 7px inside the page; under it without room', () => {
  assert.deepEqual([CH.PICKER_WIDTH, CH.PICKER_GAP, CH.PICKER_EDGE, CH.PICKER_LIST_MAX], [254, 8, 7, 316]);
  const tab = CH.pickerPlace({ left: 805.8, right: 921.6, top: 747, bottom: 775 }, { w: 254, h: 95 }, { w: 1300, h: 800 });
  assert.deepEqual([Math.round(tab.left * 10) / 10, tab.side, tab.bottom], [667.6, 'top', 61]);
  assert.equal(tab.room, 732, 'the list may grow up to the page\'s top less 7px');
  const home = CH.pickerPlace({ left: 109.7, right: 137.7, top: 719, bottom: 747 }, { w: 254, h: 95 }, { w: 289, h: 800 });
  assert.deepEqual([home.left, home.side, home.bottom], [7, 'top', 89], 'on a narrow page as far left as the edge allows, as on Codex\'s home page');
  const right = CH.pickerPlace({ left: 0, right: 900, top: 500, bottom: 520 }, { w: 254, h: 95 }, { w: 600, h: 800 });
  assert.equal(right.left, 600 - 254 - 7);
  const low = CH.pickerPlace({ left: 100, right: 200, top: 40, bottom: 60 }, { w: 254, h: 95 }, { w: 900, h: 800 });
  assert.deepEqual([low.side, low.top], ['bottom', 68], 'no room over the button: under it');
});

test('the keys go round the view\'s controls, to the list\'s ends with Home and End', () => {
  assert.deepEqual([0, 1, 2].map((i) => CH.pickerStep(i, 3, 'Tab')), [1, 2, 0]);
  assert.deepEqual([0, 1, 2].map((i) => CH.pickerStep(i, 3, 'Tab', { shift: true })), [2, 0, 1]);
  assert.deepEqual([0, 2].map((i) => CH.pickerStep(i, 3, 'ArrowDown')), [1, 0]);
  assert.deepEqual([0, 1].map((i) => CH.pickerStep(i, 3, 'ArrowUp')), [2, 0], 'Up from the first row goes to the last, as on Codex\'s list');
  assert.deepEqual([CH.pickerStep(-1, 4, 'ArrowDown'), CH.pickerStep(-1, 4, 'ArrowUp')], [0, 3], 'from the box itself to the first or the last');
  assert.deepEqual([CH.pickerStep(2, 5, 'Home', { ends: true }), CH.pickerStep(2, 5, 'End', { ends: true })], [0, 4]);
  assert.deepEqual([CH.pickerStep(2, 5, 'Home'), CH.pickerStep(2, 5, 'ArrowLeft', { ends: true }), CH.pickerStep(0, 0, 'Tab')], [-1, -1, -1]);
});

test('the popup opens on the slider over its button, the slider taking the focus, and moves once it is drawn there', () => {
  const p = popup();
  p.shell.open(p.anchor);
  assert.ok(p.box.classList.contains('cx-mp-box'));
  assert.deepEqual([p.box.getAttribute('role'), p.box.dataset.cxView, p.box.dataset.cxSide], ['menu', 'simple', 'top']);
  assert.deepEqual([p.box.style.left, p.box.style.bottom, p.box.style.top], [`${816 - 254}px`, `${800 - 739}px`, 'auto']);
  assert.equal(p.doc.activeElement, p.track, 'the focus on the slider, as on Codex\'s');
  assert.equal(p.shell.root.style.height, '94.7px', 'the height of the view in front');
  const [simpleTrack, listTrack] = p.shell.root.children;
  assert.deepEqual([simpleTrack.dataset.active, listTrack.dataset.active, simpleTrack.inert, listTrack.inert, listTrack.getAttribute('aria-hidden')], ['true', 'false', false, true, 'true']);
  assert.equal(p.shell.root.dataset.ready, 'false');
  p.frame();
  assert.equal(p.shell.root.dataset.ready, 'true', 'its motion only once the box is drawn where it opens');
});

test('the head is the "Select model" button: the effort\'s name over the model and its arrow, or the pair in one line', () => {
  const p = popup();
  assert.deepEqual([p.top.className, p.top.dataset.explicit, p.toggle.getAttribute('aria-label')], ['cx-mp-top', 'true', 'Select model']);
  const inner = p.toggle.children[0];
  assert.deepEqual(inner.children.map((c) => [c.className, c.textContent]), [['cx-mp-model', '6.3 Astra'], ['cx-mp-effort cx-effort-name', 'Medium'], ['cx-mp-chev', '']],
    'the model first, as Codex\'s reads, the style placing the effort over it');
  assert.match(inner.children[2].innerHTML, /<svg width="12" height="12"[^>]*><path d="M6 4l4 4-4 4"/);
  assert.ok(p.reset.classList.contains('cx-mp-reset') && p.top.children.includes(p.reset), 'Reset to default in its corner');
  const pair = popup({ explicit: false });
  assert.equal(pair.top.dataset.explicit, 'false');
  assert.deepEqual(pair.toggle.children[0].children.map((c) => c.className), ['cx-mp-model', 'cx-mp-effort cx-effort-name', 'cx-mp-chev'], 'the model, then its effort');
  assert.equal(pair.top.children.length, 1, 'no Reset to default on the default slider');
});

test('the button flips to the list: the focus on the box for the mouse, on the row in use for a key; a pick flips back', () => {
  const p = popup();
  p.shell.open(p.anchor);
  p.toggle.click(1);
  assert.deepEqual([p.box.dataset.cxView, p.shell.view()], ['advanced', 'advanced']);
  assert.equal(p.doc.activeElement, p.box, 'clicked: the focus on the box, as on Codex\'s');
  const [simpleTrack, listTrack] = p.shell.root.children;
  assert.deepEqual([simpleTrack.dataset.active, listTrack.dataset.active, simpleTrack.inert, listTrack.inert], ['false', 'true', true, false]);
  p.shell.flip('simple');
  p.toggle.click(0);
  const rows = p.shell.list.querySelectorAll('.cx-mp-row');
  assert.equal(p.doc.activeElement, rows[1], 'pressed with a key: the focus on the row in use');
  assert.equal(rows[1].getAttribute('aria-checked'), 'true');
  rows[2].click(1);
  assert.deepEqual(p.picked, [['model', 'codex/gpt-5.6-sol', false]]);
  rows[0].click(0);
  assert.deepEqual(p.picked[1], ['default', '', true], 'Enter on a row picks it too');
  const none = popup({ explicit: false });
  none.shell.fill(CH.pickerRows({ models: MODELS, model: 'codex/gpt-5.6-sol', effort: 'medium', set: SET, explicit: false }));
  none.shell.open(none.anchor);
  none.shell.flip('advanced', { keyboard: true });
  assert.equal(none.doc.activeElement, none.shell.list.querySelectorAll('.cx-mp-row')[0], 'Default checked: its row');
});

test('the list: Select model, then each row a radio with its name, Default\'s line under it, the row in use with a check', () => {
  const p = popup();
  const list = p.shell.list;
  assert.deepEqual([list.children[0].className, list.children[0].textContent], ['cx-mp-heading', 'Select model']);
  const rows = list.querySelectorAll('.cx-mp-row');
  assert.deepEqual(rows.map((r) => [r.getAttribute('role'), r.getAttribute('aria-checked'), r.tagName]), [['menuitemradio', 'false', 'BUTTON'], ['menuitemradio', 'true', 'BUTTON'],
    ['menuitemradio', 'false', 'BUTTON'], ['menuitemradio', 'false', 'BUTTON'], ['menuitemradio', 'false', 'BUTTON']]);
  assert.deepEqual(rows[0].querySelectorAll('.cx-mp-row-name, .cx-mp-row-line').map((x) => x.textContent), ['Default', 'Recommended set of models']);
  assert.deepEqual(rows.map((r) => r.querySelectorAll('.cx-mp-check').length), [0, 1, 0, 0, 0]);
  assert.match(rows[1].querySelector('.cx-mp-check').innerHTML, /<svg width="16" height="16"/);
  assert.equal(list.querySelectorAll('input').length, 0, 'no filter, as on Codex\'s list');
  /* Models Codex could not list: its words and Retry loading models. */
  const asked = [];
  p.shell.fill([], { error: 'no answer', retry: () => asked.push(1) });
  assert.deepEqual(list.children.map((c) => c.textContent), ['Select model', 'Locked, opens access options', 'Usage limit reached', 'Could not load models', 'Retry loading models']);
  list.children[4].click();
  assert.deepEqual(asked, [1]);
});

test('Escape closes the popup from either view, Tab, Down and Up go round the view\'s controls, Home and End in the list', () => {
  const p = popup();
  p.shell.open(p.anchor);
  assert.equal(p.doc.activeElement, p.track);
  const order = [];
  for (let i = 0; i < 3; i++) { p.key('Tab'); order.push(p.doc.activeElement); }
  assert.deepEqual(order, [p.toggle, p.reset, p.track], 'the slider\'s view: the button, Reset to default, the slider, round');
  p.key('Tab', { shiftKey: true });
  assert.equal(p.doc.activeElement, p.reset);
  p.key('ArrowDown');
  assert.equal(p.doc.activeElement, p.track);
  const left = p.key('ArrowLeft');
  assert.equal(left.defaultPrevented, false, 'Left and Right stay the slider\'s');
  p.toggle.click(0);
  const rows = p.shell.list.querySelectorAll('.cx-mp-row');
  p.key('ArrowDown');
  assert.equal(p.doc.activeElement, rows[2]);
  p.key('End');
  assert.equal(p.doc.activeElement, rows[4]);
  p.key('Home');
  assert.equal(p.doc.activeElement, rows[0]);
  p.key('ArrowUp');
  assert.equal(p.doc.activeElement, rows[4], 'round from the first to the last');
  const esc = p.key('Escape');
  assert.equal(esc.defaultPrevented, true, 'before the page takes it to stop a turn');
  assert.deepEqual(p.closed, [true], 'closed, the focus back to its button');
  /* A row under the mouse takes the focus, as Codex's do. */
  const q = popup();
  q.shell.open(q.anchor);
  q.shell.flip('advanced');
  const r3 = q.shell.list.querySelectorAll('.cx-mp-row')[3];
  q.shell.list.fire('pointermove', { target: r3 });
  assert.equal(q.doc.activeElement, r3);
  q.shell.list.fire('pointerout', { target: r3, relatedTarget: null });
  assert.equal(q.doc.activeElement, q.box, 'and leaving it, the focus goes back to the box');
  /* The page losing the focus closes it. */
  const blurred = [];
  const P2 = fakePage();
  const box2 = P2.make('div');
  P2.body.append(box2);
  const winListeners = {};
  P2.win.addEventListener = (type, fn) => { winListeners[type] = fn; };
  const s2 = CH.pickerShell(box2, { doc: P2.doc, win: P2.win, close: (refocus) => blurred.push(refocus) });
  s2.fill([]);
  s2.open(null);
  winListeners.blur();
  assert.deepEqual(blurred, [false]);
});

test('a popup with no slider opens on its list', () => {
  const P = fakePage();
  const box = P.make('div');
  P.body.append(box);
  const anchor = P.make('button');
  anchor.rect = { left: 700, right: 816, top: 747, bottom: 775, width: 116, height: 28 };
  const shell = CH.pickerShell(box, { doc: P.doc, win: P.win });
  shell.fill(CH.pickerRows({ models: MODELS, model: 'codex/gpt-5.5', effort: 'high', set: [], explicit: true }));
  shell.open(anchor);
  assert.equal(shell.view(), 'advanced');
  assert.equal(P.doc.activeElement, shell.list.querySelectorAll('.cx-mp-row')[3], 'on the row in use');
});

test('the box, the views\' motion and the list drawn at Codex\'s sizes and colours', () => {
  const box = rule(CSS, '#modelMenu.cx-mp-box, .home-pop.cx-mp-box');
  for (const re of [/position: fixed;/, /width: 254px;/, /padding: 0;/, /border: none;/, /border-radius: 16px;/, /overflow: hidden;/,
    /background: color-mix\(in srgb, var\(--vscode-input-background\) 90%, transparent\);/, /backdrop-filter: blur\(8px\);/,
    /box-shadow: 0 0 0 0\.5px color-mix\(in srgb, var\(--vscode-foreground\) 8%, transparent\), 0 0 0 0\.5px color-mix\(in srgb, var\(--vscode-foreground\) 8%, transparent\),\n\s+0 8px 16px -4px rgb\(0 0 0 \/ 0\.12\);/]) assert.match(box, re);
  assert.match(rule(CSS, '.cx-mp-list'), /scrollbar-width: thin;\s*scrollbar-color: color-mix\(in srgb, var\(--vscode-foreground\) 30%, transparent\) transparent;/, 'the thin scrollbar Codex\'s list has');
  assert.match(rule(CSS, '#modelMenu.cx-mp-box > :not(.cx-mp)'), /display: none;/, 'no filter, actions or list of the page\'s own');
  assert.match(rule(CSS, '.cx-mp[data-ready="true"]'), /transition: height 0\.32s cubic-bezier\(0\.19, 1, 0\.22, 1\);/);
  assert.match(rule(CSS, '.cx-mp[data-ready="true"] :is(.cx-mp-top, .cx-mp-slide, .cx-mp-list-motion)'), /transition: opacity 0\.2s cubic-bezier\(0\.23, 1, 0\.32, 1\), translate 0\.32s cubic-bezier\(0\.19, 1, 0\.22, 1\);/);
  assert.match(rule(CSS, '[data-cx-side="top"] .cx-mp-track[data-active="false"] :is(.cx-mp-top, .cx-mp-slide)'), /translate: 0 -10px;/);
  assert.match(rule(CSS, '[data-cx-side="top"] .cx-mp-track[data-active="false"] .cx-mp-list-motion'), /translate: 0 10px;/);
  assert.match(rule(CSS, '.cx-mp-track + .cx-mp-track'), /position: absolute;\s*top: 0;/);
  assert.match(CSS, /@media \(prefers-reduced-motion: reduce\) \{\n\s+\.cx-mp, \.cx-mp :is\(\.cx-mp-top, \.cx-mp-slide, \.cx-mp-list-motion\) \{\n\s+transition: none !important;/);
  assert.match(rule(CSS, '.cx-mp-panel'), /padding: 4px;/);
  assert.match(rule(CSS, '\n.cx-mp-top'), /min-height: 36px;\s*padding: 0 8px;/);
  assert.match(rule(CSS, '.cx-mp-top[data-explicit="true"]'), /padding: 0 32px;/);
  assert.match(rule(CSS, '.cx-mp-toggle'), /min-height: 32px;[\s\S]*padding: 4px;[\s\S]*border-radius: 8px;[\s\S]*font-size: 14px;\s*line-height: 20px;\s*font-weight: 500;/);
  assert.match(rule(CSS, '.cx-mp-toggle:hover .cx-mp-toggle-in, .cx-mp-toggle:focus .cx-mp-toggle-in'), /background: var\(--vscode-list-hoverBackground\);/);
  assert.match(rule(CSS, '.cx-mp-top[data-explicit="true"] .cx-mp-toggle-in'), /grid-template-rows: 20px 14\.6667px;\s*grid-template-columns: minmax\(16px, 1fr\) minmax\(0, auto\) minmax\(16px, 1fr\);/);
  assert.match(rule(CSS, '.cx-mp-reset'), /width: 32px;\s*height: 32px;/);
  assert.match(rule(CSS, '.cx-mp-reset-in'), /width: 26px;\s*height: 26px;\s*border-radius: 7px;/);
  assert.match(rule(CSS, '\n.cx-mp-slide'), /padding: 6px 8px;/);
  assert.match(rule(CSS, '.cx-mp-slide .cx-effort-track[data-keyboard-focused="true"]:focus .cx-effort-stop.current, .cx-mp-slide .home-effort-track[data-keyboard-focused="true"]:focus .home-effort-stop.current'),
    /outline: 2px solid var\(--vscode-focusBorder\);\s*outline-offset: 0;/, 'the knob\'s ring while the keys gave the slider the focus');
  assert.match(rule(CSS, '\n.cx-mp-list-motion'), /max-height: min\(316px, calc\(var\(--cx-mp-room, 316px\) - 4px\)\);\s*margin: 0 -4px -4px;/);
  assert.match(rule(CSS, '.cx-mp-list'), /padding: 0 4px 4px;\s*overflow-y: auto;/);
  assert.match(rule(CSS, '.cx-mp-heading, .cx-mp-status'), /padding: 4px 8px;\s*font-size: 12px;\s*line-height: 17\.1429px;\s*color: var\(--vscode-descriptionForeground\);/);
  const row = rule(CSS, '.cx-mp-row, .cx-mp-list .menu-item');
  for (const re of [/gap: 6px;/, /padding: 4px 8px;/, /border-radius: 12px;/, /font-size: 12px;\s*line-height: 17\.1429px;/, /color: var\(--vscode-foreground\);/]) assert.match(row, re);
  assert.match(rule(CSS, '.cx-mp-row:focus, .cx-mp-list .menu-item:focus'), /background: var\(--vscode-list-hoverBackground\);/);
  assert.match(rule(CSS, '.cx-mp-row-line'), /font-size: 11px;\s*line-height: 14\.6667px;\s*color: var\(--vscode-descriptionForeground\);/);
  assert.match(rule(CSS, '.cx-mp-check'), /width: 16px;\s*height: 16px;/);
});

test('a Codex page hands its popup to codex-chrome.js; the home page builds the same views and embeds their style', () => {
  const page = read('media', 'chat.js');
  assert.match(page, /if \(CH\) CH\.paintModels\(\{ list: models\.list, error: models\.error, current, speed: CX \? CX\.speedRows\(modelRow\) : \[\] \}\);/);
  assert.match(page, /if \(!\(CH && CH\.modelsOpened\(\)\)\) \(modelFilter\.hidden \? modelMenu : modelFilter\)\.focus\(\);/,
    'an OpenCode page keeps its filter and its focus, a Claude Code page its menu');
  assert.match(page, /const CH = AGENT === 'Codex' && window\.CodexChrome \? window\.CodexChrome\.create\(/, 'the Codex module is a Codex page\'s only');
  const own = read('media', 'codex-chrome.js');
  assert.match(own, /const shell = menuEl \? pickerShell\(menuEl, \{ doc: document, win: window, close: closeModels \}\) : null;/);
  assert.match(own, /if \(shell && box\.parentNode !== shell\.simple\) shell\.simple\.append\(box\);/, 'the efforts chat.js draws in the slider\'s view');
  assert.match(own, /toggle\.addEventListener\('click', \(c\) => \{ c\.stopPropagation\(\); hideTip\(\); if \(shell\) shell\.flip\('advanced', \{ keyboard: c\.detail === 0 \}\); \}\);/);
  assert.match(own, /picked = true;\n\s+if \(r\.id !== modelNow\(\)\) api\.postMessage\(\{ type: 'setModel', id: r\.id \}\);/, 'a model picked makes the choice explicit, its effort the engine\'s');
  assert.match(own, /if \(shell\) shell\.flip\('simple'\);/, 'and flips back to the slider');
  const home = read('media', 'codex-home.js');
  assert.match(home, /if \(!modelShell\) modelShell = CH\.pickerShell\(pop, \{ doc: document, win: window, close: \(refocus\) => closePop\(refocus\) \}\);/);
  assert.match(home, /modelShell\.slider\(modelShell\.simple, top, slide, \{ track, persistent: persistentBtn, words: said \}\);/);
  assert.match(home, /const rows = CH\.pickerRows\(\{ models, model: H\.model, effort: H\.effort, set, explicit: s\.kind !== 'default' \}\);/);
  assert.match(home, /paint\(\);\n\s+drawModel\(\);\n\s+modelShell\.flip\('simple'\);/);
  assert.doesNotMatch(home, /listOpen/, 'no list unfolding under the slider');
  const html = homeHtml();
  assert.ok(html.includes('/* ---- Model popup: start ----') && html.includes('/* ---- Model popup: end ---- */'), 'the home page embeds the popup\'s part of the style');
  assert.ok(html.indexOf('#modelMenu.cx-mp-box, .home-pop.cx-mp-box {') > html.indexOf('.home-pop {'), 'after its own popups\' rules, which it takes over');
  assert.doesNotMatch(html, /\.home-model-list \{|\.home-effort-model \{/, 'none of the unfolding list\'s rules left');
});
