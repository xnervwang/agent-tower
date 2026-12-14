// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Three more things of the model popup of a Codex conversation's page and of the sidebar's home page, as Codex's
 * composer has them:
 *   the usage words  Ultra or Persistent picked on the slider while the choice is explicit: "Consumes usage limits
 *                    faster" in the model's place in the head for 2s, without the arrow, centred across the head; no
 *                    motion; another pick, the popup closing, or the default slider has none of it
 *   typed letters    go to the control whose words start with them, as Codex's menus do: what is typed within 1s
 *                    adds up, one letter typed again goes round, from the control with the focus on; the controls of
 *                    the view behind count but take no focus; a space while typing is part of it; the page's own keys
 *                    do not get them
 *   the name         the box is named by its button, as Codex's menu is, rather than by words of its own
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

const MODELS = [
  { id: 'codex/gpt-6.3-astra', name: 'GPT-6.3-Astra', efforts: ['low', 'medium', 'high', 'xhigh', 'ultra', 'persistent'] },
  { id: 'codex/gpt-5.6-sol', name: 'GPT-5.6-Sol', efforts: ['low', 'medium', 'high', 'xhigh', 'ultra'] },
  { id: 'codex/gpt-5.6-terra', name: 'GPT-5.6-Terra', efforts: ['low', 'medium', 'high', 'xhigh'] },
  { id: 'codex/gpt-5.5', name: 'GPT-5.5', efforts: ['low', 'medium', 'high'] },
];
const SET = CH.defaultSet(MODELS);

/* A clock for the page's timers: advance(ms) runs those due. */
function clock() {
  let now = 0;
  let seq = 0;
  const timers = new Map();
  return {
    setTimeout(fn, ms) { timers.set(++seq, { fn, at: now + ms }); return seq; },
    clearTimeout(id) { timers.delete(id); },
    advance(ms) {
      const until = now + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, t]) => t.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].fn();
      }
      now = until;
    },
  };
}

/* A page of elements enough for the popup: classes, attributes, data, children, a few selectors, the focus (which an
   element under an inert one does not take) and keys that report whether the page would have got them. */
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
      disabled: false, text: '', html: '', tabIndex: -1, h: 0, scrollTop: 0, id: '',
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
      focus() { for (let y = this; y; y = y.parentNode) if (y.inert) return; doc.activeElement = this; },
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
  const time = clock();
  const win = { innerWidth: width, innerHeight: height, requestAnimationFrame: () => 0, setTimeout: time.setTimeout, clearTimeout: time.clearTimeout };
  doc.defaultView = win;
  /* A key pressed: { defaultPrevented, reached } where `reached` is whether it went on past the popup to the page. */
  const key = (key, more = {}) => {
    let stopped = false;
    const ev = { key, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, defaultPrevented: false, ...more,
      preventDefault() { ev.defaultPrevented = true; }, stopPropagation() { stopped = true; }, stopImmediatePropagation() { stopped = true; } };
    for (const l of docListeners) if (l.type === 'keydown' && !stopped) l.fn(ev);
    ev.reached = !stopped;
    return ev;
  };
  return { doc, win, body, make, key, time };
}

/* A popup on a fake page: its box in the page, a model button at `pill`, a slider view as a conversation's page draws
   it (the head, Reset to default, the track), and the list of MODELS. */
function popup({ explicit = true, model = '6.3 Astra', label = 'Models' } = {}) {
  const P = fakePage();
  const box = P.make('div');
  box.hidden = false;
  if (label) box.setAttribute('aria-label', label);
  P.body.append(box);
  const anchor = P.make('button');
  anchor.id = 'model';
  anchor.rect = { left: 700, right: 816, top: 747, bottom: 775, width: 116, height: 28 };
  P.body.append(anchor);
  const shell = CH.pickerShell(box, { doc: P.doc, win: P.win, close: () => { box.hidden = true; } });
  const reset = P.make('button');
  reset.setAttribute('aria-label', CH.RESET_WORDS);
  const { top, toggle } = CH.pickerHead(P.doc, { pair: !explicit, effort: { text: 'Medium', cls: 'cx-effort-name' }, model, reset: explicit ? reset : null });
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
  shell.fill(CH.pickerRows({ models: MODELS, model: 'codex/gpt-6.3-astra', effort: 'medium', set: SET, explicit }), { pick: () => {} });
  const rows = () => shell.list.querySelectorAll('.cx-mp-row');
  const rowNamed = (name) => rows().find((r) => r.querySelector('.cx-mp-row-name').textContent === name);
  return { ...P, box, anchor, shell, top, toggle, reset, track, rows, rowNamed };
}
const named = (p) => (p.doc.activeElement === p.box ? '(box)' : p.doc.activeElement ? (p.doc.activeElement.textContent || p.doc.activeElement.getAttribute('aria-label') || p.doc.activeElement.getAttribute('role')) : '(none)');

test('a typed letter goes to the first control from the focus on that its words start with, as in Codex\'s menus', () => {
  const words = ['6.3 AstraMedium', '', '', 'DefaultRecommended set of models', '6.3 Astra', '6.2 Sol', '6.2 Astra', '6.1 Terra', '5.6 Sol', '5.6 Terra', '5.5'];
  assert.equal(CH.pickerMatch(words, '6', undefined), 0, 'from no control: the first whose words start with it, whichever view it is in');
  assert.equal(CH.pickerMatch(words, '6', ''), 0, 'from a control without words: from the first too');
  assert.equal(CH.pickerMatch(words, 'd', undefined), 3);
  assert.equal(CH.pickerMatch(words, 'D', undefined), 3, 'whatever the case');
  assert.equal(CH.pickerMatch(words, '6', '6.3 Astra'), 5, 'one letter goes on after the control with the focus');
  assert.equal(CH.pickerMatch(words, '666', '6.2 Sol'), 6, 'one letter typed again and again goes round as the letter alone does');
  assert.equal(CH.pickerMatch(words, '6', '6.1 Terra'), 0, 'past the last back to the first');
  assert.equal(CH.pickerMatch(words, '6.2', '6.2 Sol'), -1, 'more letters may match the control with the focus: it stays');
  assert.equal(CH.pickerMatch(words, '6.2', '6.3 Astra'), 5);
  assert.equal(CH.pickerMatch(words, '5.6 t', '5.6 Sol'), 9, 'a space is one of the letters');
  assert.equal(CH.pickerMatch(words, 'x', '6.3 Astra'), -1, 'none starts with it');
  assert.equal(CH.pickerMatch(['5.5', 'a', '5.5'], '5', 'a'), 0, 'of controls with the same words, the first');
  assert.equal(CH.pickerMatch([], '6', undefined), -1);
  assert.equal(CH.TYPE_MS, 1000);
});

test('letters typed in the list go to its rows, add up for a second, go round when one is typed again; the page does not get them', () => {
  const p = popup({ model: 'Custom' });
  p.shell.open(p.anchor);
  p.toggle.click(1);
  assert.equal(p.doc.activeElement, p.box);
  const seq = (keys, gap = 100) => keys.map((k) => { const ev = p.key(k); p.time.advance(gap); return [k, named(p), ev.reached]; });
  assert.deepEqual(seq(['5', '5', '5', '5']), [['5', '5.6 Sol', false], ['5', '5.6 Terra', false], ['5', '5.5', false], ['5', '5.6 Sol', false]]);
  p.time.advance(1000);
  assert.deepEqual(seq(['6', '.', '3']).map((x) => x[1]), ['6.3 Astra', '6.3 Astra', '6.3 Astra'], 'a prefix stays on the row it names');
  p.time.advance(1000);
  assert.deepEqual(seq(['5', '.', '6', ' ', 't']).map((x) => x[1]), ['5.6 Sol', '5.6 Sol', '5.6 Sol', '5.6 Sol', '5.6 Terra'], 'a space while typing is a letter');
  p.time.advance(1000);
  assert.deepEqual(seq(['5']).map((x) => x[1]), ['5.5'], 'after a pause one letter goes on from the row with the focus');
  p.time.advance(1000);
  assert.deepEqual(seq(['x']).map((x) => x[1]), ['5.5'], 'a letter nothing starts with leaves the focus');
  p.time.advance(1000);
  assert.deepEqual(seq(['D']).map((x) => x[1]), ['DefaultRecommended set of models'], 'a capital as a small one');
  p.time.advance(1000);
  /* The space: a letter while typing, which the row with the focus does not take as a press; otherwise the row's. */
  p.key('5');
  assert.equal(p.key(' ').defaultPrevented, true);
  p.time.advance(1000);
  assert.equal(p.key(' ').defaultPrevented, false, 'with nothing typed a space presses the row');
  /* Keys with Ctrl, Alt or Meta, and keys with the focus outside the box, are not its. */
  p.time.advance(1000);
  assert.equal(p.key('6', { ctrlKey: true }).reached, true);
  p.doc.activeElement = p.anchor;
  assert.equal(p.key('6').reached, true, 'the focus outside the box: the page\'s');
});

test('the view behind counts but takes no focus, as on Codex\'s: a letter its head starts with leaves the focus where it is', () => {
  const p = popup({ model: '5.5' });
  p.shell.open(p.anchor);
  p.toggle.click(1);
  p.key('5');
  assert.equal(p.doc.activeElement, p.box, 'the head\'s "5.5…" behind the list comes first and takes no focus');
  p.time.advance(1000);
  p.key('6');
  assert.equal(named(p), '6.3 Astra');
  p.time.advance(1000);
  p.key('5');
  assert.equal(named(p), '5.6 Sol', 'from a row on, the list\'s');
  /* On the slider's view the list is behind: its rows take no focus, the head does. */
  const q = popup({ model: '6.3 Astra' });
  q.shell.open(q.anchor);
  assert.equal(q.doc.activeElement, q.track);
  q.key('d');
  assert.equal(q.doc.activeElement, q.track, 'Default is in the list behind');
  q.time.advance(1000);
  q.key('6');
  assert.equal(q.doc.activeElement, q.toggle, 'the head\'s words start with it');
});

test('the box is named by its button, as Codex\'s menu is, not by words of its own', () => {
  const p = popup();
  assert.equal(p.box.getAttribute('aria-label'), 'Models');
  p.shell.open(p.anchor);
  assert.deepEqual([p.box.getAttribute('role'), p.box.getAttribute('aria-label'), p.box.getAttribute('aria-labelledby')], ['menu', null, 'model']);
  /* The head's button is described by its words, as Codex's is. */
  const inner = p.toggle.children[0];
  assert.ok(inner.id && p.toggle.getAttribute('aria-describedby') === inner.id);
  const again = CH.pickerHead(p.doc, { model: '6.3 Astra', effort: { text: 'Medium', cls: '' } });
  assert.notEqual(again.toggle.getAttribute('aria-describedby'), inner.id, 'each head its own');
  const home = read('media', 'codex-home.js');
  assert.match(home, /pop\.removeAttribute\('tabindex'\);\n\s+pop\.removeAttribute\('aria-labelledby'\);/, 'the home page\'s other popups are not named by the model\'s button');
  assert.match(home, /modelBtn\.setAttribute\('aria-label', label \|\| 'Model'\);/, 'the home page\'s button, and so its popup, named "5.5 High" as Codex\'s');
});

test('Ultra or Persistent picked while the choice is explicit: Codex\'s words in the model\'s place for 2s, without the arrow', () => {
  assert.deepEqual([CH.USAGE_WORDS, CH.USAGE_MS], ['Consumes usage limits faster', 2000]);
  const P = fakePage();
  const on = CH.pickerHead(P.doc, { model: '6.3 Astra', effort: { text: 'Ultra', cls: 'cx-effort-name cx-max' }, usage: true });
  const inner = on.toggle.children[0];
  assert.deepEqual(inner.children.map((c) => [c.className, c.textContent]), [['cx-mp-model', 'Consumes usage limits faster'], ['cx-mp-effort cx-effort-name cx-max', 'Ultra']], 'no arrow');
  assert.equal(on.top.dataset.usage, 'true');
  assert.equal(CH.pickerHeadPlain(on.top), true);
  assert.deepEqual(inner.children.map((c) => [c.className, c.textContent]), [['cx-mp-model', '6.3 Astra'], ['cx-mp-effort cx-effort-name cx-max', 'Ultra'], ['cx-mp-chev', '']], 'the model and the arrow back');
  assert.equal(on.top.dataset.usage, undefined);
  assert.equal(CH.pickerHeadPlain(on.top), false);
  const pair = CH.pickerHead(P.doc, { pair: true, model: '5.6 Sol', effort: { text: 'Ultra', cls: '' }, usage: true });
  assert.deepEqual([pair.top.dataset.usage, pair.top.querySelector('.cx-mp-model').textContent], [undefined, '5.6 Sol'], 'none on the default slider');
  /* The note: from a pick to USAGE_MS later. */
  const ends = [];
  const n = CH.usageNote({ win: P.win, end: () => ends.push(1) });
  assert.equal(n.active(), false);
  assert.equal(n.pick('codex/gpt-6.3-astra', 'ultra', true), true);
  assert.equal(n.shows('gpt-6.3-astra', 'ultra'), true);
  assert.equal(n.active(), true);
  assert.equal(n.shows('gpt-6.3-astra', 'xhigh'), false, 'a head drawn for another stop has none');
  P.time.advance(1999);
  assert.deepEqual([n.shows('gpt-6.3-astra', 'ultra'), ends.length], [true, 0]);
  P.time.advance(1);
  assert.deepEqual([n.shows('gpt-6.3-astra', 'ultra'), ends.length], [false, 1], 'then the model again');
  assert.equal(n.pick('gpt-6.3-astra', 'persistent', true), true, 'Persistent too');
  assert.equal(n.pick('gpt-6.3-astra', 'xhigh', true), false, 'another pick ends it at once');
  assert.equal(n.shows('gpt-6.3-astra', 'persistent'), false);
  assert.equal(n.pick('gpt-5.6-sol', 'ultra', false), false, 'not while the choice is not explicit');
  n.pick('gpt-6.3-astra', 'ultra', true);
  assert.deepEqual([n.clear(), n.clear()], [true, false], 'the popup closing ends it');
  P.time.advance(5000);
  assert.equal(ends.length, 1, 'no end of a note that was cleared');
});

test('the words drawn on both pages: a pick of Ultra or Persistent starts them, the head drawn with them, the popup closing ends them', () => {
  const own = read('media', 'codex-chrome.js');
  assert.match(own, /usage: !pair && !note && value === e\.value && usage\.shows\(current, e\.value\),/, 'the head of a conversation\'s page drawn with the words while they are on');
  assert.match(own, /if \(!stop \|\| \(stop\.model === current && stop\.effort === e\.value\)\) return;\n\s+picking\(stop\.model, stop\.effort, !pair\);/, 'a pick by the keys or Persistent\'s button');
  assert.match(own, /if \(b && b\.dataset\.effort !== e\.value\) picking\(current, b\.dataset\.effort, true\);/, 'a stop clicked, which the page sets');
  assert.match(own, /if \(usage\.clear\(\)\) pickerHeadPlain\(menuEl\.querySelector\('\.cx-mp-top'\)\);\n\s+shell\.open\(m\);/, 'none when the popup opens again');
  assert.match(own, /const was = usage\.clear\(\);\n\s+usage\.pick\(model, effort, explicit\);\n\s+if \(was\) setTimeout\(\(\) => \{ if \(!usage\.active\(\) && menuEl\) pickerHeadPlain/,
    'another pick: the head drawn for the new stop has no words, as on Codex\'s where the two change at once, else they go shortly after');
  const home = read('media', 'codex-home.js');
  assert.match(home, /usage: !pair && !note && value === H\.effort && homeUsage\.shows\(H\.model, H\.effort\),/);
  assert.match(home, /homeUsage\.pick\(model, stop\.effort, !pair && model === H\.model\);/);
  assert.match(home, /closePop\(false\);\n\s+homeUsage\.clear\(\);/);
  const r = rule(CSS, '.cx-mp-top[data-usage="true"] .cx-mp-model');
  for (const re of [/position: absolute;/, /inset-inline: 0;/, /grid-area: auto;/, /align-self: end;/, /text-align: center;/]) assert.match(r, re);
  assert.ok(CSS.indexOf('.cx-mp-top[data-usage="true"] .cx-mp-model {') < CSS.indexOf('/* ---- Model popup: end ---- */'), 'in the part the home page embeds');
  assert.doesNotMatch(r, /transition|animation/, 'no motion, as on Codex\'s');
  assert.match(rule(CSS, '.cx-mp-top[data-explicit="true"] .cx-mp-effort'), /margin-left: 0;/, 'the effort\'s name over the whole head, so that the button narrows round it to Codex\'s 50px');
});
