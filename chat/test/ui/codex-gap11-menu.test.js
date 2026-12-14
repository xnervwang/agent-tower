// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * More of the model popup of a Codex conversation's page and of the sidebar's home page, as Codex's composer has them:
 *   the screen reader  the head's button and Reset to default are menu items; the track a menu item named Power,
 *                      described by a live line ("6.3 Astra Standard, 2 of 6.") and the words for its keys, its stops
 *                      hidden; both views one group; only the button and the control with the focus in the Tab order;
 *                      the list says what it says of locked and used-up models, its check an image
 *   the pointer        the knob dragged along the stops, a pull past the last towards Persistent held for 1s, a press
 *                      on the knob let go without a move confirming, the wheel a stop a notch
 *   the speeds         a switch or a menu at the head's left, no rows in the list
 *   experiments        the experimental models in a section of the list that opens in place
 *   the models' state  the model button while they load and once they could not be listed
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CSS = read('media', 'codex-chrome.css');

/* A clock for the page's timers and its performance.now: advance(ms) runs those due. */
function clock() {
  let now = 0;
  let seq = 0;
  const timers = new Map();
  return {
    now: () => now,
    setTimeout(fn, ms) { timers.set(++seq, { fn, at: now + (ms || 0) }); return seq; },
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

/* A page of elements enough for the popup and the slider: classes, attributes, data, children, a few selectors, the
   focus, keys that report whether the page would have got them, and events fired at an element with its own listeners
   (capture ones first) and its parents'. */
function fakePage({ width = 900, height = 800 } = {}) {
  const docListeners = [];
  const winListeners = [];
  const doc = { activeElement: null, hidden: false, addEventListener(type, fn, capture) { docListeners.push({ type, fn, capture }); } };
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
      disabled: false, text: '', html: '', tabIndex: -1, h: 0, scrollTop: 0, id: '', captured: null,
      style: { setProperty(k, v) { this[k] = v; } },
      get childElementCount() { return this.children.length; },
      get firstElementChild() { return this.children[0] || null; },
      get textContent() { return this.text + this.children.map((c) => c.textContent).join(''); },
      set textContent(t) { this.text = String(t); this.children = []; },
      set innerHTML(h) { this.html = String(h); this.children = []; },
      get innerHTML() { return this.html; },
      get offsetHeight() { return this.h; },
      get scrollHeight() { return this.h; },
      get isConnected() { let x = this; while (x.parentNode) x = x.parentNode; return x === body; },
      append(...xs) { for (const x of xs) { if (x.parentNode) x.parentNode.children = x.parentNode.children.filter((c) => c !== x); x.parentNode = this; this.children.push(x); } },
      insertBefore(x, ref) { if (x.parentNode) x.parentNode.children = x.parentNode.children.filter((c) => c !== x); x.parentNode = this; const i = this.children.indexOf(ref); if (i < 0) this.children.push(x); else this.children.splice(i, 0, x); },
      remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((c) => c !== this); this.parentNode = null; },
      replaceWith(x) { const p = this.parentNode; if (!p) return; p.insertBefore(x, this); this.remove(); },
      replaceChildren(...xs) { for (const c of this.children) c.parentNode = null; this.children = []; this.append(...xs); },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
      hasAttribute(k) { return k in this.attrs; },
      removeAttribute(k) { delete this.attrs[k]; },
      addEventListener(type, fn, opts) { const capture = opts === true || !!(opts && opts.capture); (this.listeners[type] = this.listeners[type] || []).push({ fn, capture }); },
      /* An event at this element: the capture listeners from the top down, then the bubbling ones from here up. */
      fire(type, ev = {}) {
        let stopped = false;
        const ev2 = { target: this, detail: 1, button: 0, buttons: 1, pointerId: 1, isPrimary: true, defaultPrevented: false, ...ev,
          preventDefault() { ev2.defaultPrevented = true; }, stopPropagation() { stopped = true; }, stopImmediatePropagation() { stopped = true; } };
        const path = [];
        for (let y = this; y; y = y.parentNode) path.push(y);
        for (const y of [...path].reverse()) { for (const l of (y.listeners[type] || []).filter((x) => x.capture)) { if (stopped) break; l.fn(ev2); } if (stopped) return ev2; }
        for (const y of path) { for (const l of (y.listeners[type] || []).filter((x) => !x.capture)) { if (stopped) break; l.fn(ev2); } if (stopped) return ev2; }
        return ev2;
      },
      click(detail = 1) { return this.fire('click', { detail }); },
      focus() { for (let y = this; y; y = y.parentNode) if (y.inert) return; doc.activeElement = this; },
      contains(x) { for (let y = x; y; y = y.parentNode) if (y === this) return true; return false; },
      closest(sel) { for (let y = this; y; y = y.parentNode) if (y.classList && matches(y, sel)) return y; return null; },
      all() { return this.children.flatMap((c) => [c, ...c.all()]); },
      querySelectorAll(sel) { return this.all().filter((x) => matches(x, sel)); },
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
      getClientRects() { for (let y = this; y; y = y.parentNode) if (y.hidden) return []; return this.isConnected ? [1] : []; },
      getBoundingClientRect() { return this.rect || { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; },
      setPointerCapture(id) { this.captured = id; },
      releasePointerCapture() { this.captured = null; },
    };
    e.classList = {
      contains: (c) => e.className.split(/\s+/).includes(c),
      add: (c) => { if (!e.classList.contains(c)) e.className = `${e.className} ${c}`.trim(); },
      remove: (c) => { e.className = e.className.split(/\s+/).filter((x) => x && x !== c).join(' '); },
      toggle: (c, on) => { const want = on === undefined ? !e.classList.contains(c) : !!on; if (want) e.classList.add(c); else e.classList.remove(c); return want; },
    };
    return e;
  };
  doc.createElement = make;
  const body = make('body');
  doc.body = body;
  const time = clock();
  const win = { innerWidth: width, innerHeight: height, requestAnimationFrame: () => 0, setTimeout: time.setTimeout, clearTimeout: time.clearTimeout, performance: { now: time.now },
    addEventListener(type, fn, capture) { winListeners.push({ type, fn, capture }); } };
  doc.defaultView = win;
  /* A key pressed: the window's capture listeners first, then the page's; `reached` whether it went on past them. */
  const key = (key, more = {}) => {
    let stopped = false;
    const ev = { key, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, defaultPrevented: false, ...more,
      preventDefault() { ev.defaultPrevented = true; }, stopPropagation() { stopped = true; }, stopImmediatePropagation() { stopped = true; } };
    for (const l of winListeners) if (l.type === 'keydown' && l.capture && !stopped) l.fn(ev);
    for (const l of docListeners) if (l.type === 'keydown' && !stopped) l.fn(ev);
    ev.reached = !stopped;
    return ev;
  };
  const winFire = (type, ev = {}) => { for (const l of winListeners) if (l.type === type) l.fn(ev); };
  /* An event the page's own listeners alone hear, as one at an element outside those made here. */
  const docFire = (type, ev = {}) => { for (const l of docListeners) if (l.type === type) l.fn(ev); };
  return { doc, win, body, make, key, time, winFire, docFire };
}
const at = (x, w = 4) => ({ left: x - w / 2, right: x + w / 2, top: 708, bottom: 712, width: w, height: 4 });

/* A slider as a conversation's page draws it: five stops 42px apart from x 45, the knob at `at`, and Persistent's
   button at 248 after them, in Codex's room in the popup's shell. */
function slider({ at: knob = 0, persistent = true, on = false } = {}) {
  const P = fakePage();
  const box = P.make('div');
  P.body.append(box);
  const anchor = P.make('button');
  anchor.id = 'model';
  anchor.rect = { left: 700, right: 816, top: 747, bottom: 775, width: 116, height: 28 };
  P.body.append(anchor);
  const shell = CH.pickerShell(box, { doc: P.doc, win: P.win, close: () => { box.hidden = true; } });
  const reset = P.make('button');
  reset.setAttribute('aria-label', CH.RESET_WORDS);
  const { top, toggle } = CH.pickerHead(P.doc, { effort: { text: 'Medium', cls: 'cx-effort-name' }, model: '6.3 Astra', reset });
  const row = P.make('div');
  row.className = 'cx-effort-row';
  const track = P.make('div');
  track.className = 'cx-effort-track';
  track.rect = { left: 31, right: 227, top: 698, bottom: 722, width: 196, height: 24 };
  const fill = P.make('span');
  fill.className = 'cx-effort-fill';
  track.append(fill);
  const stops = [45, 87, 129, 171, 213].map((x, i) => {
    const s = P.make('button');
    s.className = `effort-step cx-effort-stop${!on && i === knob ? ' current' : ''}`;
    s.rect = at(x, !on && i === knob ? 28 : 4);
    track.append(s);
    return s;
  });
  let pers = null;
  row.append(track);
  if (persistent) {
    pers = P.make('button');
    pers.className = `cx-effort-persistent${on ? ' current' : ''}`;
    pers.setAttribute('aria-label', 'Persistent');
    pers.rect = at(248, 28);
    row.append(pers);
  }
  const slide = P.make('div');
  slide.className = 'cx-mp-slide';
  slide.append(row);
  const effort = P.make('div');
  effort.className = 'model-effort-box cx-effort';
  shell.simple.append(effort);
  shell.slider(effort, top, slide, { track, persistent: pers, words: '6.3 Astra Light, 1 of 6.' });
  return { ...P, box, anchor, shell, top, toggle, reset, track, fill, stops, pers, effort, slide };
}
/* The pointer on `el` at x: down, moves, up, with what the drag's callbacks were called with. */
function dragged(s, opts = {}) {
  const calls = [];
  const d = CH.pickerDrag(s.track, { doc: s.doc, win: s.win, persistent: s.pers, at: opts.at === undefined ? 0 : opts.at, on: !!opts.on, pull: opts.pull !== false,
    start: () => calls.push(['start']), show: (i, picked) => calls.push(['show', i, !!picked]), pick: (i) => calls.push(['pick', i]), pickPersistent: () => calls.push(['persistent']),
    confirm: () => calls.push(['confirm']), hold: (st) => calls.push(['hold', st]), end: () => calls.push(['end']) });
  const down = (el, x) => el.fire('pointerdown', { clientX: x });
  const move = (x) => s.track.fire('pointermove', { clientX: x });
  const up = (el = s.track) => el.fire('pointerup', {});
  return { d, calls, down, move, up };
}

test('the head\'s button and Reset to default are menu items, as Codex\'s, the button with no popup of its own', () => {
  const s = slider();
  assert.deepEqual([s.toggle.getAttribute('role'), s.toggle.getAttribute('aria-label'), s.toggle.getAttribute('aria-haspopup')], ['menuitem', 'Select model', null]);
  assert.deepEqual([s.reset.getAttribute('role'), s.reset.getAttribute('aria-label')], ['menuitem', 'Reset to default']);
  assert.equal(s.shell.root.getAttribute('role'), 'group', 'both views in one group, as Codex\'s menu has them');
});

test('the track is the Power menu item, described by a live line and the words for its keys; its stops are hidden', () => {
  const s = slider();
  assert.deepEqual([s.track.getAttribute('role'), s.track.getAttribute('aria-label'), s.track.getAttribute('aria-keyshortcuts'), s.track.getAttribute('aria-valuenow')],
    ['menuitem', 'Power', 'ArrowLeft ArrowRight', null]);
  const ids = s.track.getAttribute('aria-describedby').split(' ');
  assert.deepEqual(ids, [s.shell.said.id, s.shell.how.id]);
  assert.deepEqual([s.shell.said.getAttribute('role'), s.shell.said.getAttribute('aria-live'), s.shell.said.textContent], ['status', 'polite', '6.3 Astra Light, 1 of 6.']);
  assert.equal(s.shell.how.textContent, 'Use Left and Right arrow keys to adjust power');
  assert.deepEqual(s.stops.map((x) => [x.getAttribute('aria-hidden'), x.getAttribute('tabindex')]), Array(5).fill(['true', '-1']));
  assert.deepEqual([s.pers.getAttribute('aria-describedby'), s.pers.getAttribute('aria-keyshortcuts')], [ids.join(' '), 'ArrowLeft ArrowRight'], 'Persistent described the same, as Codex\'s');
  /* In the view, in Codex's order: the head, the live line, the words, the slider. */
  assert.deepEqual(s.effort.children.map((c) => c.className), ['cx-mp-top', 'cx-mp-said', 'cx-mp-said', 'cx-mp-slide']);
  /* Drawn again for another stop, the live line is the same element with the new words, so that it is read out. */
  const said = s.shell.said;
  const top2 = CH.pickerHead(s.doc, { effort: { text: 'High', cls: '' }, model: '6.3 Astra' }).top;
  const slide2 = s.make('div');
  slide2.className = 'cx-mp-slide';
  s.shell.slider(s.effort, top2, slide2, { track: s.track, words: '6.3 Astra Extended, 3 of 6.' });
  assert.equal(s.effort.children[1], said);
  assert.equal(said.textContent, '6.3 Astra Extended, 3 of 6.');
  assert.deepEqual(s.effort.children.map((c) => c.className), ['cx-mp-top', 'cx-mp-said', 'cx-mp-said', 'cx-mp-slide']);
  assert.match(rule('.cx-mp-said'), /clip-path: inset\(50%\);/, 'out of sight, as Codex\'s');
});

test('the live line names the stop as Codex\'s slider does: Medium is Standard, High is Extended', () => {
  assert.equal(CH.powerSaid({ model: '6.3 Astra', effort: 'medium', place: 2, all: 6 }), '6.3 Astra Standard, 2 of 6.');
  assert.equal(CH.powerSaid({ model: '6.3 Astra', effort: 'high', place: 3, all: 6 }), '6.3 Astra Extended, 3 of 6.');
  assert.equal(CH.powerSaid({ model: '5.6 Sol', effort: 'xhigh', place: 5, all: 6 }), '5.6 Sol Extra High, 5 of 6.');
  assert.equal(CH.powerSaid({ model: 'Custom', effort: 'low', place: 1, all: 4 }), 'Custom Light, 1 of 4.');
  assert.equal(CH.powerSaid({ model: '6.3 Astra', effort: 'persistent', place: 6, all: 6 }), '6.3 Astra Persistent, 6 of 6.');
  const own = read('media', 'codex-chrome.js');
  assert.match(own, /box\.removeAttribute\('role'\);\n\s+box\.removeAttribute\('aria-label'\);/, 'the effort box is no group of its own on a Codex page');
  const home = read('media', 'codex-home.js');
  assert.match(home, /const said = CH\.powerSaid\(\{ model: s\.kind === 'default' \? CH\.shortName\(names\[s\.stops\[at\]\.model\] \|\| s\.stops\[at\]\.model\) : CH\.modelShort\(H\.model, known\), effort: H\.effort, place, all \}\);/);
});

test('only the head\'s button and the control with the focus are in the Tab order, as in Codex\'s menu', () => {
  const s = slider();
  s.shell.open(s.anchor);
  assert.equal(s.doc.activeElement, s.track, 'the box opens with the focus on Power');
  const order = () => [s.toggle, s.reset, s.track, s.pers].map((x) => x.getAttribute('tabindex'));
  assert.deepEqual(order(), ['0', '-1', '0', '-1']);
  s.key('Tab');
  assert.equal(s.doc.activeElement, s.pers);
  assert.deepEqual(order(), ['0', '-1', '-1', '0']);
  s.key('ArrowDown');
  assert.equal(s.doc.activeElement, s.toggle);
  assert.deepEqual(order(), ['0', '-1', '-1', '-1']);
});

test('the list says, for a screen reader, what Codex\'s says of locked and used-up models; the check is an image', () => {
  const s = slider();
  s.shell.fill(CH.pickerRows({ models: [{ id: 'codex/gpt-6.3-astra', name: 'GPT-6.3-Astra' }, { id: 'codex/gpt-5.5', name: 'GPT-5.5' }], model: 'codex/gpt-6.3-astra', explicit: true }), { pick: () => {} });
  const kids = s.shell.list.children;
  assert.deepEqual(kids.slice(0, 3).map((c) => [c.className, c.textContent]), [['cx-mp-heading', 'Select model'], ['cx-mp-said', 'Locked, opens access options'], ['cx-mp-said', 'Usage limit reached']]);
  const check = s.shell.list.querySelector('.cx-mp-check');
  assert.match(check.innerHTML, /role="img"/);
  assert.doesNotMatch(check.innerHTML, /aria-hidden/);
});

test('dragged, the knob follows the pointer and the stop nearest is shown, picked once it is let go', () => {
  const s = slider({ at: 0 });
  const { calls, down, move, up } = dragged(s, { at: 0 });
  down(s.stops[0], 45);
  assert.deepEqual(calls, [], 'a press on the knob keeps the usage words, as Codex\'s');
  assert.equal(s.track.getAttribute('data-pointer-down'), 'true');
  assert.equal(s.track.captured, 1);
  move(52);
  assert.deepEqual(calls, [['start']], 'they go once the knob moves');
  assert.equal(s.track.getAttribute('data-dragging'), 'true');
  assert.match(s.stops[0].style.left, /^calc\(13px \+ \(100% - 26px\) \* 0\.0417\)$/, 'the knob between the stops');
  move(70);
  move(110);
  assert.deepEqual(calls.slice(1), [['show', 1, false], ['show', 2, false]], 'each stop nearest shown, none picked yet');
  up();
  assert.deepEqual(calls.slice(3), [['pick', 2], ['end']]);
  assert.equal(s.track.getAttribute('data-dragging'), null);
  /* The click the pointer's press makes picks nothing more. */
  const ev = s.stops[2].click();
  assert.equal(ev.defaultPrevented, true);
});

test('a pull past the last stop held for 1s picks Persistent; let go sooner, the last stop shown', () => {
  const s = slider({ at: 2 });
  const { calls, down, move, up } = dragged(s, { at: 2 });
  down(s.stops[2], 129);
  move(171);
  move(213);
  move(213 + 79);
  assert.deepEqual(calls.filter((c) => c[0] === 'hold'), [], 'not before 80px past it');
  assert.ok(s.track.parentNode.classList.contains('pulling'));
  move(213 + 80);
  assert.deepEqual(calls.filter((c) => c[0] === 'hold'), [['hold', 'holding']], 'Keep holding to enable');
  assert.match(s.stops[2].style.left, /\* 1\)$/, 'the knob stays at the last stop');
  s.time.advance(999);
  assert.deepEqual(calls.filter((c) => c[0] === 'hold').length, 1);
  s.time.advance(1);
  assert.deepEqual(calls.filter((c) => c[0] === 'hold'), [['hold', 'holding'], ['hold', 'ready']]);
  up();
  assert.deepEqual(calls.slice(-2), [['persistent'], ['end']], 'the page draws what was picked');
  /* Let go after half a second: the last stop the knob was on. */
  const t = slider({ at: 2 });
  const b = dragged(t, { at: 2 });
  b.down(t.stops[2], 129);
  b.move(213 + 90);
  t.time.advance(500);
  b.up();
  assert.deepEqual(b.calls.filter((c) => c[0] === 'pick' || c[0] === 'persistent'), [['pick', 4]]);
  /* Back within 7px of the 80: the hold starts again. */
  const u = slider({ at: 2 });
  const c = dragged(u, { at: 2 });
  c.down(u.stops[2], 129);
  c.move(213 + 85);
  c.move(213 + 72);
  assert.deepEqual(c.calls.filter((x) => x[0] === 'hold'), [['hold', 'holding'], ['hold', null]]);
  assert.deepEqual([CH.PULL, CH.KEEP_WORDS], [{ distance: 80, retreat: 7, ms: 1000, unlock: 15 }, 'Keep holding to enable']);
});

test('without the pull (Codex\'s default slider), each stop passed is picked at once', () => {
  const s = slider({ at: 0, persistent: false });
  const { calls, down, move, up } = dragged(s, { at: 0, pull: false });
  down(s.stops[0], 45);
  move(90);
  move(140);
  move(400);
  up();
  assert.deepEqual(calls.filter((c) => c[0] === 'pick'), [['pick', 1], ['pick', 2], ['pick', 4]], 'the stop nearest each move, as Codex\'s');
  assert.deepEqual(calls.filter((c) => c[0] === 'hold'), [], 'nothing held');
  assert.deepEqual(calls.filter((c) => c[0] === 'show'), [['show', 1, true], ['show', 2, true], ['show', 4, true]], 'each drawn as it is picked, its live line too');
});

test('a press on the knob let go without a move confirms, which closes the popup; a press elsewhere jumps', () => {
  const s = slider({ at: 1 });
  const a = dragged(s, { at: 1 });
  a.down(s.stops[1], 87);
  a.move(89);
  a.up();
  assert.deepEqual(a.calls, [['confirm'], ['end']], 'the usage words stay up to then, as Codex\'s');
  const t = slider({ at: 1 });
  const b = dragged(t, { at: 1 });
  b.down(t.track, 175);
  assert.deepEqual(b.calls, [['start'], ['show', 3, false]], 'the stop nearest the press');
  b.up();
  assert.deepEqual(b.calls.slice(2), [['pick', 3], ['end']]);
  /* Persistent's button not in use is its own click, which picks it. */
  const u = slider({ at: 1 });
  const c = dragged(u, { at: 1 });
  c.down(u.pers, 248);
  assert.deepEqual(c.calls, []);
});

test('Escape, the page losing the focus or going out of sight cancel a drag: what was only shown goes', () => {
  const s = slider({ at: 0 });
  const { calls, down, move } = dragged(s, { at: 0 });
  down(s.stops[0], 45);
  move(130);
  s.key('Escape');
  assert.deepEqual(calls.slice(-2), [['show', null, false], ['end']]);
  const t = slider({ at: 0 });
  const b = dragged(t, { at: 0 });
  b.down(t.stops[0], 45);
  b.move(130);
  t.winFire('blur');
  assert.deepEqual(b.calls.slice(-2), [['show', null, false], ['end']]);
});

test('over the slider each 30px of the wheel goes a stop, picked at once, never to Persistent', () => {
  const s = slider({ at: 3 });
  const { calls } = dragged(s, { at: 3 });
  const wheel = (dy, more = {}) => s.track.fire('wheel', { deltaY: dy, deltaX: 0, deltaMode: 0, timeStamp: (more.t || 0), ...more });
  wheel(-20, { t: 0 });
  assert.deepEqual(calls, [], 'less than a notch');
  wheel(-20, { t: 50 });
  assert.deepEqual(calls, [['pick', 4]], 'up is right');
  wheel(-40, { t: 100 });
  assert.deepEqual(calls, [['pick', 4]], 'no further than the last stop');
  wheel(40, { t: 400 });
  assert.deepEqual(calls.slice(1), [['pick', 3]]);
  const ev = wheel(-40, { t: 800, ctrlKey: true });
  assert.equal(ev.defaultPrevented, false, 'a zoom is the page\'s');
  assert.equal(CH.stopAt([45, 87, 129], 108), 1.5);
  assert.equal(CH.stopAt([45, 87, 129], 10), 0);
  assert.equal(CH.stopAt([45, 87, 129], 300), 2);
});

test('both pages hand their sliders to the drag, drawing the head for what it shows and Keep holding while it holds', () => {
  const own = read('media', 'codex-chrome.js');
  assert.match(own, /effortDrag = pickerDrag\(track, \{\n\s+doc: document, win: window, persistent: persistentBtn, at, on: apart\.on, pull: !pair && !e\.given && !!apart\.persistent,/);
  assert.match(own, /confirm: \(\) => \{ closeModels\(false\); const input = \$\('input'\); if \(input\) input\.focus\(\); \},/, 'a press on the knob in use closes the popup, the focus to the message box');
  assert.match(own, /if \(effortDrag && effortDrag\.dragging\(\)\) \{ effortHeld = true; lastEffort = e; return true; \}/, 'not drawn again under the pointer');
  assert.match(own, /hold: \(state\) => redrawHead\(state === 'holding' \? \{ value: 'persistent', note: KEEP_WORDS, held: true \}/);
  const home = read('media', 'codex-home.js');
  assert.match(home, /homeDrag = CH\.pickerDrag\(track, \{\n\s+doc: document, win: window, persistent: persistentBtn, at, on: apart\.on, pull: !pair && !!apart\.persistent,/);
  assert.match(home, /if \(homeDrag && homeDrag\.dragging\(\)\) \{ homeHeld = true; return; \}/);
  const held = CH.pickerHead(fakePage().doc, { effort: { text: 'Persistent', cls: 'cx-effort-name cx-orbit cx-mp-hold' }, model: '6.3 Astra', note: CH.KEEP_WORDS });
  assert.deepEqual(held.toggle.children[0].children.map((c) => c.textContent), ['Keep holding to enable', 'Persistent'], 'in the model\'s place, without the arrow');
  assert.match(rule('.cx-mp-hold'), /animation: cx-mp-hold 1s linear both;/, 'the name lit from left to right over the hold');
});

test('one fast speed is a switch at the head\'s left, as Codex\'s: its bolt, its names, its hover, a click turning it on and off', () => {
  assert.equal(CH.speedShape(null), '');
  assert.equal(CH.speedShape({ tiers: [{ id: 'priority', name: 'Fast' }] }), 'switch');
  assert.equal(CH.speedShape({ tiers: [{ id: 'priority', name: 'Fast' }, { id: 'ultrafast', name: 'Ultrafast' }] }), 'menu');
  assert.equal(CH.speedShape({ tiers: [{ id: 'flex', name: 'Flex' }] }), 'menu');
  const P = fakePage();
  const sets = [];
  const tips = [];
  const off = CH.speedControl(P.doc, { speeds: { tiers: [{ id: 'priority', name: 'Fast', description: '' }], selected: null }, set: (t) => sets.push(t), tip: (e, l) => tips.push(l), win: P.win });
  assert.deepEqual([off.getAttribute('role'), off.getAttribute('aria-label'), off.getAttribute('aria-checked')], ['menuitemcheckbox', 'Enable fast mode', 'false']);
  const said = off.children.find((c) => c.id === off.getAttribute('aria-describedby'));
  assert.equal(said.textContent, ' More usage');
  assert.equal(off.querySelector('.cx-mp-speed-in').innerHTML, CH.BOLT_MARK);
  assert.deepEqual(tips, [['1.5x speed', 'More usage']]);
  off.click();
  assert.deepEqual(sets, ['priority']);
  const on = CH.speedControl(P.doc, { speeds: { tiers: [{ id: 'priority', name: 'Fast' }], selected: 'priority' }, set: (t) => sets.push(t), win: P.win });
  assert.deepEqual([on.getAttribute('aria-label'), on.getAttribute('aria-checked'), on.dataset.on], ['Enable standard mode', 'true', 'true']);
  assert.equal(on.querySelector('.cx-mp-speed-in').innerHTML, CH.BOLT_FILLED);
  on.click();
  assert.deepEqual(sets, ['priority', null]);
  /* In the head after the button and before Reset to default, for a screen reader as on Codex's. */
  const reset = P.make('button');
  const h = CH.pickerHead(P.doc, { effort: { text: 'Medium', cls: '' }, model: '6.3 Astra', reset, speed: off });
  assert.deepEqual(h.top.children.map((c) => c.className.split(' ')[0]), ['cx-mp-toggle', 'cx-mp-speed', 'cx-effort-reset'].map((x, i) => (i === 2 ? h.top.children[2].className.split(' ')[0] : x)));
  assert.equal(h.top.dataset.speed, 'true');
  assert.match(rule('.cx-mp-speed'), /width: 26px;\n\s+height: 32px;/);
});

test('more speeds are a menu over the button: Standard and each with its line, the one in use checked, a pick leaving the popup open', () => {
  const P = fakePage();
  const sets = [];
  const tiers = [{ id: 'priority', name: 'Fast', description: '1.5x speed, more usage' }, { id: 'ultrafast', name: 'Ultrafast', description: '2x speed, most usage' }];
  const b = CH.speedControl(P.doc, { speeds: { tiers, selected: null }, set: (t) => sets.push(t), win: P.win });
  P.body.append(b);
  b.rect = { left: 671, right: 697, top: 648, bottom: 680, width: 26, height: 32 };
  assert.deepEqual([b.getAttribute('role'), b.getAttribute('aria-label'), b.getAttribute('aria-haspopup'), b.getAttribute('aria-expanded')], ['menuitem', 'Speed Standard', 'menu', 'false']);
  b.click();
  const menu = P.body.querySelector('.cx-mp-speeds');
  assert.ok(menu);
  assert.equal(b.getAttribute('aria-expanded'), 'true');
  const rows = menu.querySelectorAll('.cx-mp-row');
  assert.deepEqual(rows.map((r) => [r.getAttribute('role'), r.querySelector('.cx-mp-row-name').textContent, (r.querySelector('.cx-mp-row-line') || {}).textContent, r.getAttribute('aria-checked')]),
    [['menuitemradio', 'Standard', 'Default speed', 'true'], ['menuitemradio', 'Fast', '1.5x speed, more usage', 'false'], ['menuitemradio', 'Ultrafast', '2x speed, most usage', 'false']]);
  assert.equal(P.doc.activeElement, menu, 'opened by the mouse, the focus on the menu, no row lit');
  /* Escape closes the menu alone, before the popup hears it. */
  const esc = P.key('Escape');
  assert.equal(esc.reached, false);
  assert.equal(P.body.querySelector('.cx-mp-speeds'), null);
  assert.equal(P.doc.activeElement, b);
  b.click(0);
  assert.equal(P.doc.activeElement, P.body.querySelector('.cx-mp-speeds').querySelectorAll('.cx-mp-row')[0], 'by the keys, on the one in use');
  P.key('Escape');
  b.click();
  P.body.querySelector('.cx-mp-speeds').querySelectorAll('.cx-mp-row')[1].click();
  assert.deepEqual(sets, ['priority']);
  assert.equal(P.body.querySelector('.cx-mp-speeds'), null);
  const fast = CH.speedControl(P.doc, { speeds: { tiers, selected: 'priority' }, win: P.win });
  assert.equal(fast.getAttribute('aria-label'), 'Speed Fast');
});

test('the popup\'s rows, head button, Reset and speed show the focus by their colour, with no ring, as Codex\'s menu', () => {
  assert.match(rule('.cx-mp-row:focus-visible, .cx-mp-list .menu-item:focus-visible, .cx-mp-toggle:focus-visible, .cx-mp-reset:focus-visible, .cx-mp-speed:focus-visible'), /outline: none;/);
  assert.ok(CSS.indexOf('.cx-mp-speed:focus-visible {') < CSS.indexOf('/* ---- Model popup: end ---- */'), 'in the part the home page has too');
});

test('the speeds are the head\'s on both pages, none in the list', () => {
  const own = read('media', 'codex-chrome.js');
  assert.doesNotMatch(own, /PICKER_WORDS\.speed\), \.\.\.speed\]/, 'no Speed rows after the models');
  assert.match(own, /if \(!m \|\| m\.type !== 'codexSpeeds'\) return;/, 'a conversation\'s page hears the speeds the host tells it');
  assert.match(own, /speedControl\(document, \{ speeds: speedsNow, set: \(tier\) => api\.postMessage\(\{ type: 'codexSpeed', tier: tier \|\| '' \}\), tip, win: window \}\);/);
  const home = read('media', 'codex-home.js');
  assert.match(home, /api\.postMessage\(\{ type: more\.type \|\| 'homeSpeeds', seq: \+\+speedSeq, model: H\.model,/, 'the home page asks for the speeds of the model it runs');
  assert.match(home, /if \(e\.target && e\.target\.closest && e\.target\.closest\('\.cx-mp-speeds'\)\) return;/, 'a click in the speed menu does not close the box');
  const side = read('src', 'host', 'chat-sidebar.js');
  assert.match(side, /'homeSpeeds', 'homeSpeed'\]\);/);
  const cmds = read('src', 'host', 'codex-cmds.js');
  assert.match(cmds, /if \(m && \(m\.type === 'homeSpeeds' \|\| m\.type === 'homeSpeed'\)\) return \{ type: 'homeSpeeds', seq, speeds: await homeSpeeds\(m\) \};/);
  assert.match(cmds, /const st = await e\.serviceTiers\(\{ cwd: homeFolder\(\), model: word\(m\.model, 200\) \}\);/);
});

test('the experimental models are in an Experiments section after the others, opening in place as Codex\'s in the editor', () => {
  const MODELS = [{ id: 'codex/gpt-6.3-astra', name: 'GPT-6.3-Astra' }, { id: 'codex/codex_experiment:gpt-6.4-astra-preview', name: 'GPT-6.4-Astra Preview with a long experimental name' },
    { id: 'codex/gpt-5.5', name: 'GPT-5.5' }, { id: 'codex/codex_experiment:gpt-6.4-sol-preview', name: 'GPT-6.4-Sol Preview' }];
  const rows = CH.pickerRows({ models: MODELS, model: 'codex/gpt-5.5', explicit: true });
  assert.deepEqual(rows.map((r) => [r.name, r.group || '']), [['6.3 Astra', ''], ['6.4 Astra Preview with a long experimental name', 'experiment'], ['5.5', ''], ['6.4 Sol Preview', 'experiment']]);
  const s = slider();
  const picked = [];
  s.shell.fill(rows, { pick: (r) => picked.push(r.id) });
  const list = s.shell.list;
  const head = list.querySelector('.cx-mp-group');
  assert.deepEqual([head.getAttribute('role'), head.textContent, head.getAttribute('aria-expanded')], ['menuitem', 'Experiments', 'false']);
  const named = () => list.querySelectorAll('.cx-mp-row').map((r) => r.textContent);
  assert.deepEqual(named(), ['6.3 Astra', '5.5', 'Experiments'], 'closed, its rows are not there');
  head.click();
  assert.equal(head.getAttribute('aria-expanded'), 'true');
  assert.deepEqual(named(), ['6.3 Astra', '5.5', 'Experiments', '6.4 Astra Preview with a long experimental name', '6.4 Sol Preview']);
  assert.equal(s.doc.activeElement, head, 'the focus stays on it');
  list.querySelectorAll('.cx-mp-row')[4].click();
  assert.deepEqual(picked, ['codex/codex_experiment:gpt-6.4-sol-preview']);
  /* Drawn again while the box is open, it stays open; the box opened again, it is closed. */
  s.shell.fill(rows, { pick: () => {} });
  assert.equal(list.querySelector('.cx-mp-group').getAttribute('aria-expanded'), 'true');
  s.shell.open(s.anchor);
  s.shell.fill(rows, { pick: () => {} });
  assert.equal(list.querySelector('.cx-mp-group').getAttribute('aria-expanded'), 'false');
  list.querySelector('.cx-mp-group').click();
  list.querySelector('.cx-mp-group').click();
  assert.deepEqual(named(), ['6.3 Astra', '5.5', 'Experiments'], 'clicked again, closed');
  /* Closed by the keys under a pointer that stays still, the list scrolling away from under it: the focus stays on it,
     as on Codex's; the pointer moved off it, the focus goes back to the box. */
  s.shell.flip('advanced');
  const g = list.querySelector('.cx-mp-group');
  g.focus();
  assert.equal(s.doc.activeElement, g);
  s.docFire('pointermove', { clientX: 204, clientY: 663 });
  list.fire('pointerout', { target: g, relatedTarget: null, clientX: 204, clientY: 663 });
  assert.equal(s.doc.activeElement, g);
  list.fire('pointerout', { target: g, relatedTarget: null, clientX: 204, clientY: 690 });
  assert.equal(s.doc.activeElement, s.box);
  assert.match(rule('.cx-mp-group[aria-expanded="true"] .cx-mp-group-chev'), /rotate: 90deg;/, 'its arrow a quarter turned while open');
  assert.match(rule('.cx-mp-row[data-group] .cx-mp-row-name'), /white-space: normal;/, 'a long name wraps');
});

test('while Codex\'s models load the model button is off, busy, a shimmering bar; once they could not be listed, Retry loading models', () => {
  const P = fakePage();
  const b = P.make('button');
  b.setAttribute('aria-label', 'x');
  const ico = P.make('span');
  assert.equal(CH.modelPillState(b, 'loading', { icon: ico }), true);
  assert.deepEqual([b.getAttribute('aria-busy'), b.getAttribute('aria-disabled'), b.getAttribute('aria-label'), b.dataset.cxModelState], ['true', 'true', 'Loading model…', 'loading']);
  assert.deepEqual(b.children.map((c) => c.className), ['', 'cx-model-shimmer'], 'its icon, then the bar');
  assert.equal(CH.modelPillState(b, 'failed'), true);
  assert.deepEqual([b.getAttribute('aria-busy'), b.getAttribute('aria-disabled'), b.getAttribute('aria-label'), b.textContent], [null, null, null, 'Retry loading models']);
  assert.equal(CH.modelPillState(b, 'ready'), false);
  assert.equal(b.dataset.cxModelState, undefined);
  assert.deepEqual(CH.MODEL_STATE_WORDS, { loading: 'Loading model…', unavailable: 'Could not load models', retry: 'Retry loading models' });
  assert.match(rule('[data-cx-model-state="loading"]'), /opacity: 0\.4;/);
  assert.match(rule('.cx-model-shimmer::before'), /animation: cx-model-shimmer 3s linear infinite;/);
  const own = read('media', 'codex-chrome.js');
  assert.match(own, /if \(m && m\.type === 'models'\) modelsState = Array\.isArray\(m\.models\) && m\.models\.length \? 'ready' : 'failed';/, 'a list without a Codex model is one Codex could not give');
  assert.match(read('media', 'codex-home.js'), /CH\.modelPillState\(modelBtn, state, \{ icon: ico, words: 'home-words' \}\);/, 'the home page\'s bar and words fit its toolbar as its words do');
  assert.match(own, /modelsState = 'loading';\n\s+modelPillState\(\$\('model'\), 'loading', \{ icon: pillIcon\(\) \}\);\n\s+api\.postMessage\(\{ type: 'reloadModels' \}\);/, 'Retry asks the host again');
  assert.match(own, /if \(modelsState === 'loading'\) return \[MODEL_STATE_WORDS\.loading\];\n\s+if \(modelsState === 'failed'\) return \[MODEL_STATE_WORDS\.unavailable\];/, 'the hovers, as Codex\'s');
  const home = read('media', 'codex-home.js');
  assert.match(home, /if \(modelState\(\) === 'failed'\) \{ H\.codex\.modelState = 'loading'; paint\(\); api\.postMessage\(\{ type: 'homeRetryModels' \}\); return; \}/);
  assert.match(home, /fitOf\(modelBtn\)\.classList\.toggle\('home-fit-loading', state === 'loading'\);/);
  const side = read('src', 'host', 'chat-sidebar.js');
  assert.match(side, /\.home-fit\.home-fit-loading \{ flex: none; \}\n\.home-fit\.home-fit-loading \.home-fit-size \{ width: 83px; box-sizing: content-box; \}/, 'the bar keeps its width in a short row, as Codex\'s');
  assert.match(side, /else if \(m\.type === 'homeRetryModels'\) tellHome\(\);/);
  assert.match(side, /if \(homeInfo && homeInfo\.later && typeof homeInfo\.later\.then === 'function'\) homeInfo\.later\.then\(\(\) => \{ if \(n === homeSeq\) tellHome\(\); \}\);/, 'told again once they are listed');
  const cmds = read('src', 'host', 'codex-cmds.js');
  assert.match(cmds, /if \(first === waiting\) \{ modelState = 'loading'; later = asked\.then\(\(\) => \{\}, \(\) => \{\}\); \} else model = first;/);
  assert.match(cmds, /catch \(err\) \{ modelState = 'failed';/);
});

test('a conversation opens while Codex lists its models, and has its efforts once they come', () => {
  const engine = fs.readFileSync(path.join(ROOT, '..', 'src', 'engines', 'codex', 'index.js'), 'utf8');
  const session = engine.slice(engine.indexOf('async session(id, opts = {}) {'), engine.indexOf('const waitMs = h ?'));
  assert.match(session, /modelList\(s\)\.catch\(\(e\) => log\(`model\/list: \$\{e\.message\}`\)\);\n\s+await Promise\.all\(\[collabList\(s\), opts\.cwd \? prepareWindow\(s, opts\.cwd\) : null\]\);/);
  assert.match(engine, /if \(!had && models\.length\) for \(const c of open\.values\(\)\) if \(c && typeof c\.modelsListed === 'function'\)/);
  const conv = fs.readFileSync(path.join(ROOT, '..', 'src', 'engines', 'codex', 'conversation.js'), 'utf8');
  assert.match(conv, /modelsListed\(\) \{ emit\(\{ type: 'options', options: options\(\) \}\); \},/);
});

test('a hover box shows at once for the focus come from the keys, and describes its control while it shows, as Codex\'s', () => {
  const own = read('media', 'codex-chrome.js');
  assert.match(own, /target\.addEventListener\('focus', \(\) => \{\n\s+let keys = false;\n\s+try \{ keys = target\.matches\(':focus-visible'\); \} catch \(_\) \{ keys = false; \}\n\s+if \(keys\) showTip\(target, lines\);/);
  assert.match(own, /if \(!target\.hasAttribute\('aria-describedby'\)\) \{ target\.dataset\.cxTipId = tipBox\.id; target\.setAttribute\('aria-describedby', tipBox\.id\); \}/);
  assert.match(own, /if \(tipFor && tipFor\.getAttribute\('aria-describedby'\) === tipFor\.dataset\.cxTipId\) tipFor\.removeAttribute\('aria-describedby'\);/, 'and no more once it goes');
  const home = read('media', 'codex-home.js');
  assert.match(home, /btn\.addEventListener\('focus', \(\) => \{\n\s+let keys = false;\n\s+try \{ keys = btn\.matches\(':focus-visible'\); \} catch \(_\) \{ keys = false; \}\n\s+if \(keys\) showTip\(btn, lines\);/, 'the home page\'s as well');
  assert.match(home, /if \(!btn\.hasAttribute\('aria-describedby'\)\) \{ btn\.dataset\.homeTipId = tipBox\.id; btn\.setAttribute\('aria-describedby', tipBox\.id\); \}/);
  assert.match(home, /if \(tipFor && tipFor\.getAttribute\('aria-describedby'\) === tipFor\.dataset\.homeTipId\) tipFor\.removeAttribute\('aria-describedby'\);/);
});

function rule(sel) {
  const i = CSS.indexOf(`${sel} {`);
  assert.ok(i >= 0, `no rule ${sel}`);
  return CSS.slice(i, CSS.indexOf('}', i));
}
