// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for when a command's output box on a Claude Code or OpenCode page (media/claude-out-lines.js, and
 * media/claude-failed-out.js for a command that failed) updates its footer after its ResizeObserver reports a new size:
 * in the next animation frame, not during the observer callback. Show more, Open in editor and a spared row change the
 * height of the box's row, which chat.js watches as a row of the log. If that height changes during the callback, the
 * browser defers the row's new height to the next frame and reports "ResizeObserver loop completed with undelivered
 * notifications" as a page error. A window without requestAnimationFrame updates the footer at once.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const L = require(path.join(ROOT, 'media', 'claude-out-lines.js'));
const F = require(path.join(ROOT, 'media', 'claude-failed-out.js'));

const LH = 20;
const classList = (o) => ({
  add: (...cs) => { const s = new Set(o.className.split(' ').filter(Boolean)); cs.forEach((c) => s.add(c)); o.className = [...s].join(' '); },
  remove: (...cs) => { o.className = o.className.split(' ').filter((x) => x && !cs.includes(x)).join(' '); },
  toggle: (c, on) => { const has = o.className.split(' ').includes(c); const want = on === undefined ? !has : !!on; if (want) o.classList.add(c); else o.classList.remove(c); return want; },
  contains: (c) => o.className.split(' ').includes(c),
});

/* A page window whose ResizeObserver the test fires itself and, unless `frames` is false, whose requestAnimationFrame
   frames the test runs: fire() delivers each observer's boxes, frame() runs the frames requested so far and returns
   their count, asked() returns how many are pending. */
function fakeWindow(frames, computed) {
  const observers = [];
  class RO {
    constructor(cb) { this.cb = cb; this.on = new Set(); observers.push(this); }
    observe(t) { this.on.add(t); }
    unobserve(t) { this.on.delete(t); }
  }
  const queue = [];
  const win = { ResizeObserver: RO, getComputedStyle: computed };
  if (frames) win.requestAnimationFrame = (fn) => { queue.push(fn); return queue.length; };
  const doc = { defaultView: win, activeElement: null };
  return {
    win, doc, observers,
    fire: () => { for (const o of observers) o.cb([...o.on].map((target) => ({ target }))); },
    frame: () => { const due = queue.splice(0); for (const fn of due) fn(); return due.length; },
    asked: () => queue.length,
  };
}

/* A successful command's box, as claude-out-lines.js draws it; the test sets the sizes of its lines. */
function outBox({ frames = true } = {}) {
  const w = fakeWindow(frames, () => ({ lineHeight: `${LH}px`, paddingTop: '0px', paddingBottom: '0px' }));
  const make = (tag) => {
    const o = { tagName: tag.toUpperCase(), className: '', textContent: '', props: {}, attrs: {}, dataset: {}, scrollWidth: 100, clientWidth: 100, scrollHeight: LH, clientHeight: LH };
    o.ownerDocument = w.doc;
    o.classList = classList(o);
    o.style = { setProperty: (k, v) => { o.props[k] = v; }, removeProperty: (k) => { delete o.props[k]; } };
    o.setAttribute = (k, v) => { o.attrs[k] = String(v); };
    o.getAttribute = (k) => (k in o.attrs ? o.attrs[k] : null);
    o.removeAttribute = (k) => { delete o.attrs[k]; };
    o.addEventListener = () => {};
    return o;
  };
  w.doc.createElement = make;
  const pre = make('pre');
  pre.children = [];
  pre.replaceChildren = (...kids) => { pre.children = kids; pre.textContent = kids.map((k) => k.textContent).join(''); };
  const entry = { outPre: pre, outBox: make('div'), outMore: make('button'), outOpen: make('button') };
  entry.outMore.hidden = true;
  entry.outOpen.hidden = true;
  return { ...w, entry, pre };
}

/* Whether the box's Show more and Open in editor are hidden. */
const feet = (entry) => [entry.outMore.hidden, entry.outOpen.hidden];

test('a box shows Show more and Open in editor in the next frame after its observer reports a cut line, not during the callback', () => {
  const { entry, pre, fire, frame, observers } = outBox();
  L.paint(entry, 'alpha\nbeta\nomega', 'cat short.txt', false);
  assert.ok(observers[0].on.has(pre), 'the box is watched');
  pre.children[1].scrollWidth = 400;
  fire();
  assert.deepEqual(feet(entry), [true, true], 'unchanged during the callback');
  assert.equal(frame(), 1, 'one frame requested');
  assert.deepEqual(feet(entry), [false, false], 'both shown in the next frame');
  assert.equal(entry.outMore.textContent, L.SHOW_MORE);
  pre.children[1].scrollWidth = 100;
  fire();
  assert.deepEqual(feet(entry), [false, false], 'once nothing is cut, both stay visible until the next frame');
  assert.equal(frame(), 1);
  assert.deepEqual(feet(entry), [true, true], 'and are hidden in the next frame');
});

test('when its lines leave out a single row, a box adds that row back in the next frame', () => {
  const { entry, pre, fire, frame } = outBox();
  L.paint(entry, 'x'.repeat(300), 'python3 -c "print(1)"', false);
  pre.children[0].scrollHeight = 3 * LH;
  pre.children[0].clientHeight = 2 * LH;
  fire();
  assert.equal(pre.classList.contains('out-row-spare'), false, 'no extra row during the callback');
  assert.equal(frame(), 1);
  assert.equal(pre.classList.contains('out-row-spare'), true, 'the missing row appears in the next frame');
  assert.deepEqual(feet(entry), [true, true], 'and nothing is cut');
});

test('several callbacks before the next frame request a single frame, and a box repainted folded, whole or cleared in the meantime keeps the footer the page gave it', () => {
  const { entry, pre, fire, frame, asked } = outBox();
  L.paint(entry, 'alpha\nbeta\nomega', 'cat short.txt', false);
  pre.children[1].scrollWidth = 400;
  fire();
  fire();
  fire();
  assert.equal(asked(), 1, 'three callbacks, one frame');
  assert.equal(frame(), 1);
  assert.deepEqual(feet(entry), [false, false]);
  /* Folded before its frame: the page's count stays. */
  L.paint(entry, 'a\nb\nc', 'sh x.sh', false);
  pre.children[1].scrollWidth = 400;
  fire();
  entry.outMore.hidden = false;
  entry.outMore.textContent = '7 more lines';
  entry.outOpen.hidden = false;
  L.paint(entry, 'a\nb\nc\nd\ne', 'grep x', true);
  assert.equal(frame(), 1);
  assert.equal(entry.outMore.textContent, '7 more lines', 'a folded box is not updated in that frame');
  assert.deepEqual(feet(entry), [false, false]);
  /* Shown whole, or cleared, before its frame: no Show more of its own. */
  for (const after of [() => L.paint(entry, 'a\nb', 'sh x.sh', false, true), () => L.clear(entry)]) {
    entry.outMore.hidden = true;
    entry.outOpen.hidden = true;
    L.paint(entry, 'a\nb', 'sh x.sh', false);
    pre.children[0].scrollWidth = 400;
    fire();
    after();
    assert.equal(frame(), 1);
    assert.deepEqual(feet(entry), [true, true], 'left as the page painted it');
  }
});

test('in a window without requestAnimationFrame a box updates its footer at once', () => {
  const { entry, pre, fire } = outBox({ frames: false });
  L.paint(entry, 'alpha\nbeta\nomega', 'cat short.txt', false);
  pre.children[1].scrollWidth = 400;
  fire();
  assert.deepEqual(feet(entry), [false, false]);
});

/* The box of a command that failed, as claude-failed-out.js draws it: each part's computed style is its own `cs`. */
function failedBox({ frames = true } = {}) {
  const w = fakeWindow(frames, (o) => o.cs);
  const make = (tag) => {
    const o = { tagName: tag.toUpperCase(), className: '', props: {}, dataset: {}, kids: [], scrollWidth: 100, clientWidth: 100, scrollHeight: 20, clientHeight: 20,
      cs: { webkitLineClamp: 'none', lineHeight: '16.575px' } };
    o.classList = classList(o);
    o.style = { setProperty: (k, v) => { o.props[k] = String(v); }, getPropertyValue: (k) => o.props[k] || '', removeProperty: (k) => { delete o.props[k]; } };
    o.append = (...k) => { o.kids.push(...k); };
    Object.defineProperty(o, 'textContent', { configurable: true, get: () => (o.text !== undefined ? o.text : o.kids.map((k) => k.textContent).join('')), set: (t) => { o.text = t; o.kids = []; } });
    return o;
  };
  w.doc.createElement = make;
  w.doc.createTextNode = (t) => ({ textContent: t });
  const pre = make('pre');
  pre.ownerDocument = w.doc;
  pre.children = [];
  pre.cs = { paddingLeft: '4px', paddingRight: '4px', fontSize: '11.05px' };
  pre.clientWidth = 676;
  pre.replaceChildren = (...kids) => { pre.children = kids; };
  const entry = { outPre: pre, outBox: make('div'), outMore: make('button'), outOpen: make('button') };
  entry.outMore.hidden = true;
  entry.outOpen.hidden = true;
  /* Line `i` held to `clamp` rows and needing `rows`. */
  const hold = (i, clamp, rows) => { const s = pre.children[i]; s.cs = { webkitLineClamp: String(clamp), lineHeight: '16.575px' }; s.scrollHeight = rows * 16.575; s.clientHeight = Math.min(rows, clamp) * 16.575; };
  return { ...w, entry, pre, hold };
}

const FAILED = ['step one', 'step two', 'step three', 'step four', 'error: the build stopped'].join('\n');

test('a failed command\'s box adds a row, or shows Show more, in the next frame after its observer reports a clamped line', () => {
  const { entry, pre, fire, frame, hold, observers } = failedBox();
  F.paint(entry, { text: FAILED, all: '', folded: false, whole: false, opens: true });
  assert.ok(observers[0].on.has(pre), 'the box is watched');
  [6, 4, 4, 2, 4].forEach((c, i) => hold(i, c, 1));
  hold(3, 2, 3);
  fire();
  assert.equal(pre.classList.contains('out-spare'), false, 'no added row during the callback');
  assert.equal(frame(), 1, 'one frame requested');
  assert.equal(pre.classList.contains('out-spare'), true, 'one hidden row: the box grows by a row in the next frame');
  assert.deepEqual(feet(entry), [true, true]);
  hold(3, 2, 7);
  fire();
  assert.deepEqual([pre.classList.contains('out-spare'), ...feet(entry)], [true, true, true], 'several hidden rows: nothing changes during the callback');
  assert.equal(frame(), 1);
  assert.deepEqual([pre.classList.contains('out-spare'), ...feet(entry)], [false, false, false], 'Show more and Open in editor appear in the next frame');
  /* Cleared before its frame: the page's state stays. */
  hold(3, 2, 3);
  fire();
  F.clear(entry);
  entry.outMore.hidden = true;
  entry.outOpen.hidden = true;
  assert.equal(frame(), 1);
  assert.deepEqual(feet(entry), [true, true], 'a cleared box is not measured in the frame');
});

test('when its width limits a failed command\'s box to a few rows, the box is measured again in the next frame after its observer reports the change', () => {
  const { entry, pre, fire, frame, asked } = failedBox();
  const far = `${'x '.repeat(75)}error: there`;
  F.paint(entry, { text: `running\n${far}`, all: '', folded: false, whole: false, opens: true });
  fire();
  frame();
  assert.equal(pre.children[1].props['--out-rows'], '8');
  pre.clientWidth = 1200;
  fire();
  fire();
  assert.equal(pre.children[1].props['--out-rows'], '8', 'still set during the callback');
  assert.equal(asked(), 1, 'one frame for both deliveries');
  frame();
  assert.equal(pre.children[1].props['--out-rows'], undefined, 'a wide box has no error past its first row');
});

test('in a window without requestAnimationFrame a failed command\'s box is measured at once', () => {
  const { entry, pre, fire, hold } = failedBox({ frames: false });
  F.paint(entry, { text: FAILED, all: '', folded: false, whole: false, opens: true });
  [6, 4, 4, 2, 4].forEach((c, i) => hold(i, c, 1));
  hold(3, 2, 7);
  fire();
  assert.deepEqual(feet(entry), [false, false]);
});
