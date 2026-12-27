// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When media/composer-fit.js fits the row under the message box, run here in a stand-in page: the row is fitted in the
 * same frame that shows a change. A change to the row's parts or the page's looks (its mutation observers) is fitted at
 * once, in the microtask after it, even when the page makes the change while drawing in an animation frame, as chat.js
 * does when it shows the sub-agent filter; fitting it in a later animation frame would show the change a frame late. A
 * new width, as the page resizes with its tab or the side bar, is fitted in the resize event's frame: the event
 * requests an animation frame callback, which runs before that frame is laid out, while the box's ResizeObserver
 * reports the width only after the frame was laid out with the old one; the observer then fits nothing more for that
 * width. When the observer reports a width the row has not been fitted at, as when the resize event comes a frame late,
 * the row is fitted at once in the observer, before the frame is drawn, only if the page's root, which the observer
 * also watches, took a new width with it: the root's observers are called in the frame's first round, as it is
 * shallower than anything else, so what the fitting resizes still reaches its observers in that frame. A width only the
 * box took is fitted on the next animation frame, never in the observer: fitted there, the row would resize the bottom
 * bar and the log under the box after their observers had been called, which the browser leaves to the next frame and
 * reports as "ResizeObserver loop completed with undelivered notifications". A change to the row's parts or the page's
 * looks while the row waits for that frame, as pick-room.js sets the channel picker's room in its own observer in the same
 * round, waits for that fitting too. The window steps narrow-row-frames and cx-jumps read the row on every frame, and
 * narrow-row-frames narrows the box alone and checks the row is not fitted in the box's observer and the page reports
 * no loop.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SCRIPT = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'composer-fit.js'), 'utf8');

/* A page with the box, its row and the agent map's pill, and observers and animation frames the test runs itself. A
   fitting takes data-fit off the box (composer-fit.js fit()), which the test puts on to tell one has run. The script
   adds the … button to the row and its menu to the page, which take attributes and listeners here and do nothing. */
function page(agent, { parts = [], narrow = false } = {}) {
  const made = [];
  const el = (id) => {
    const attrs = new Map();
    const on = {};
    const e = { id, dataset: {}, hidden: false, open: false, children: [], clientWidth: 380, classList: { contains: () => false, toggle: () => {} }, style: {},
      textContent: '', title: '', on,
      getClientRects: () => [{}], getBoundingClientRect: () => ({ left: 0, right: 380, top: 0, bottom: 26, width: 380, height: 26 }),
      querySelector: () => null, querySelectorAll: () => [], contains: () => false, hasAttribute: (n) => attrs.has(n),
      setAttribute: (n, v) => attrs.set(n, String(v)), removeAttribute: (n) => attrs.delete(n), getAttribute: (n) => (attrs.has(n) ? attrs.get(n) : null),
      append: () => {}, after: () => {}, insertBefore: () => {}, replaceChildren: (...c) => { e.children = c; },
      addEventListener: (type, fn) => { on[type] = fn; }, focus: () => {}, click: () => {}, getContext: () => null };
    made.push(e);
    return e;
  };
  const tools = el('tools'), composer = el('composer'), background = el('background'), dock = el('dock');
  tools.children = parts.map((p) => { const e = el(p.id); e.parentElement = tools; for (const a of p.attrs || []) e.setAttribute(a, ''); return e; });
  const byId = { tools, composer, background, dock, ...Object.fromEntries(tools.children.map((e) => [e.id, e])) };
  const frames = [], resized = [], resizes = [], mutations = [];
  const window = {
    requestAnimationFrame: (f) => { frames.push(f); return frames.length; },
    addEventListener: (type, fn) => { if (type === 'resize') resized.push(fn); },
    devicePixelRatio: 1,
  };
  window.window = window;
  window.self = window;
  class ResizeObserver { constructor(cb) { this.cb = cb; this.targets = []; resizes.push(this); } observe(t) { this.targets.push(t); } }
  class MutationObserver { constructor(cb) { this.cb = cb; mutations.push(this); } observe() {} }
  const root = { id: 'root' };
  const document = { getElementById: (id) => byId[id] || null, body: { dataset: { agent } }, documentElement: root, fonts: null, activeElement: null,
    createElement: () => el('') };
  /* The box is wider than the narrow box (no break before the buttons' line), so fitting the row only removes its marks. */
  const getComputedStyle = () => ({ content: narrow ? '""' : 'none', columnGap: '0px', paddingRight: '0px', borderRightWidth: '0px', fontSize: '12px', order: '0',
    position: 'static', display: 'block', maxWidth: 'none', marginLeft: '0px', marginRight: '0px', getPropertyValue: () => '' });
  Object.assign(window, { document, getComputedStyle, ResizeObserver, MutationObserver, HTMLElement: class HTMLElement {} });
  vm.runInNewContext(SCRIPT, window);
  const run = () => { for (const f of frames.splice(0)) f(performanceNow()); };
  let clock = 0;
  const performanceNow = () => (clock += 16);
  run();
  /* Calls the box's observer with the box alone, or with the page's root too (`withPage`), as the browser passes it
     the entries of the round it is called in. */
  const sized = (withPage = false) => resizes[0].cb(withPage ? [{ target: root }, { target: composer }] : [{ target: composer }]);
  return { tools, composer, root, frames, run, resize: () => resized.forEach((fn) => fn()), sized, changed: () => mutations[0].cb([]),
    looked: () => mutations[1].cb([]), fits: () => window.ComposerFit.fits || 0, watched: () => resizes[0].targets, resized, resizes, mutations, made, document, F: window.ComposerFit };
}

test('a change to the row\'s parts is fitted at once, with no animation frame requested', () => {
  for (const agent of ['Claude Code', 'Codex', 'OpenCode']) {
    const p = page(agent);
    assert.equal(p.mutations.length, 2, `${agent}: both the row's parts and the page's look are observed`);
    const was = p.fits();
    p.composer.dataset.fit = 'probe';
    p.changed();
    assert.equal(p.composer.dataset.fit, undefined, `${agent}: fitted in the observer's microtask`);
    assert.equal(p.frames.length, 0, `${agent}: not on an animation frame`);
    assert.equal(p.fits(), was + 1, `${agent}: counted once`);
    p.composer.dataset.fit = 'probe';
    p.looked();
    assert.equal(p.composer.dataset.fit, undefined, `${agent}: and a change of the page's looks the same way`);
  }
});

test('a new width is fitted in the resize event\'s frame, and the box\'s observer then fits nothing more for it', () => {
  const p = page('OpenCode');
  assert.equal(p.resized.length, 1, 'the page listens for resize');
  p.composer.clientWidth = 262;
  p.composer.dataset.fit = 'probe';
  p.resize();
  assert.equal(p.frames.length, 1, 'the resize requests an animation frame callback');
  p.run();
  assert.equal(p.composer.dataset.fit, undefined, 'the callbacks fit the row before the frame is laid out');
  p.sized();
  assert.equal(p.frames.length, 0, 'when the observer then reports the same width, it asks for no more frames');
  p.resize();
  assert.equal(p.frames.length, 0, 'a resize that keeps the box\'s width asks for none either');
  p.composer.clientWidth = 300;
  p.composer.dataset.fit = 'probe';
  p.sized(true);
  assert.equal(p.composer.dataset.fit, undefined, 'a width of the page\'s that the observer reports first is fitted at once');
  assert.equal(p.frames.length, 0, 'and not again on the next frame');
});

test('a page width laid out before the row was fitted for it is fitted at once in the box\'s observer, before the frame is drawn', () => {
  /* A page dragged in a side bar now and then has a new width laid out with no fitting for it on that frame, as when its
     resize event comes a frame late: the box's observer is then the first to hear of it, after the frame was laid out
     with the old width's fitting steps, and hears of the page's root with it. */
  for (const agent of ['Claude Code', 'Codex', 'OpenCode']) {
    const p = page(agent);
    p.composer.clientWidth = 266;
    p.composer.dataset.fit = 'probe';
    p.sized(true);
    assert.equal(p.composer.dataset.fit, undefined, `${agent}: fitted in the observer's callback`);
    assert.equal(p.frames.length, 0, `${agent}: not on the next frame`);
    p.composer.dataset.fit = 'probe';
    p.resize();
    assert.equal(p.frames.length, 0, `${agent}: a resize event for that width that comes later asks for no fitting`);
    assert.equal(p.composer.dataset.fit, 'probe', `${agent}: and the row is not fitted again`);
    p.composer.clientWidth = 228;
    p.resize();
    assert.equal(p.frames.length, 1, `${agent}: a width whose resize event comes in time is fitted on that frame`);
    p.run();
    p.composer.dataset.fit = 'probe';
    p.sized(true);
    assert.equal(p.frames.length, 0, `${agent}: and the observer then does not fit it again`);
    assert.equal(p.composer.dataset.fit, 'probe', `${agent}: not even at once`);
  }
});

test('a width only the box took is fitted on the next animation frame, never in the box\'s observer', () => {
  /* The box's width changes with the page's root unchanged, as when a scrollbar or a part beside the box takes room.
     Fitted in the observer, the row would change the box's height, and the bottom bar's and the log's under it, after
     their observers had been called for the frame: the browser leaves those to the next frame and reports
     "ResizeObserver loop completed with undelivered notifications" (the window steps claude-long-word-marks,
     claude-out-lines and others fail on it). */
  for (const agent of ['Claude Code', 'Codex', 'OpenCode']) {
    const p = page(agent);
    assert.deepEqual(p.watched(), [p.composer, p.root], `${agent}: the observer watches the box and the page's root`);
    for (const w of [266, 300, 228]) {
      p.composer.clientWidth = w;
      p.composer.dataset.fit = 'probe';
      const was = p.fits();
      p.sized();
      assert.equal(p.composer.dataset.fit, 'probe', `${agent} ${w}px: not fitted in the observer`);
      assert.equal(p.frames.length, 1, `${agent} ${w}px: an animation frame is requested`);
      assert.equal(p.fits(), was + 1, `${agent} ${w}px: one fitting counted`);
      p.run();
      assert.equal(p.composer.dataset.fit, undefined, `${agent} ${w}px: fitted on that frame`);
      p.composer.dataset.fit = 'probe';
      p.sized();
      assert.equal(p.frames.length, 0, `${agent} ${w}px: when the observer reports the width it was fitted at again, it asks for no more frames`);
      assert.equal(p.composer.dataset.fit, 'probe', `${agent} ${w}px: and fits nothing`);
    }
    /* The page's root alone, its height changed, the box's width as it was: nothing to fit. */
    const was = p.fits();
    p.sized(true);
    assert.equal(p.fits(), was, `${agent}: nothing is fitted when only the page's height changed`);
    assert.equal(p.frames.length, 0);
  }
});

test('a change to the row\'s parts or the page\'s looks while a width only the box took waits to be fitted is fitted with it on the next frame', () => {
  /* A part beside the box that squeezes it squeezes the channel picker too, and pick-room.js sets the picker's room in its own
     observer, in the same round as the box's observer: fitted at once through the row's mutation observer, the row would
     change the box's height after the bottom bar's and the log's observers had been called, the loop the box's
     observer leaves the fitting to the next frame for. */
  for (const agent of ['Claude Code', 'Codex', 'OpenCode']) {
    const p = page(agent);
    p.composer.clientWidth = 300;
    p.composer.dataset.fit = 'probe';
    p.sized();
    const was = p.fits();
    p.changed();
    p.looked();
    assert.equal(p.composer.dataset.fit, 'probe', `${agent}: not fitted in that round`);
    assert.equal(p.frames.length, 1, `${agent}: still the one animation frame`);
    assert.equal(p.fits(), was, `${agent}: no other fitting counted`);
    p.run();
    assert.equal(p.composer.dataset.fit, undefined, `${agent}: fitted on that frame`);
    p.composer.dataset.fit = 'probe';
    p.changed();
    assert.equal(p.composer.dataset.fit, undefined, `${agent}: a change after that frame is again fitted at once`);
    assert.equal(p.frames.length, 0, `${agent}: with no animation frame requested`);
    /* A width the page's root took with the box is fitted in the observer, and a change in that round at once. */
    p.composer.clientWidth = 262;
    p.sized(true);
    p.composer.dataset.fit = 'probe';
    p.changed();
    assert.equal(p.composer.dataset.fit, undefined, `${agent}: a change in a round with the page's root is fitted at once`);
    assert.equal(p.frames.length, 0, `${agent}: and asks for no animation frame`);
  }
});

test('the … button\'s open menu stays open as the row is fitted again while it lists a button, and closes once it lists none', () => {
  /* A narrow box whose fitting puts the information button into the menu (the steps are given here). Each fitting
     starts from none of the steps, the button back in the row, before it takes them (composer-fit.js fit()). */
  const p = page('OpenCode', { parts: [{ id: 'infoBtn' }], narrow: true });
  let steps = ['fold'];
  p.F.lower = () => steps;
  p.changed();
  const info = p.tools.children[0];
  assert.ok(info.hasAttribute('data-folded'), 'the button in the menu');
  const more = p.made.find((e) => e.id === 'toolsMore'), menu = p.made.find((e) => e.id === 'toolsMenu');
  assert.ok(more && menu, 'the page has the button and its menu');
  more.on.click({ stopPropagation: () => {} });
  assert.equal(menu.hidden, false, 'a click opens it');
  assert.equal(menu.children.length, 1, 'with a row for the button in it');
  p.changed();
  assert.equal(menu.hidden, false, 'fitted again, it stays open');
  assert.equal(menu.children.length, 1);
  steps = [];
  p.changed();
  assert.ok(!info.hasAttribute('data-folded'), 'the button back in the row');
  assert.equal(menu.hidden, true, 'with nothing left in it, the fitting closes it');
});

test('a width of the box that differs by less than a pixel, its clientWidth the same, is fitted on the next frame', () => {
  /* Where a CSS pixel is not a whole number of the screen's, as in a window zoomed out, the box can widen by a fraction
     of a pixel after the row was fitted, and that fraction may be all the mode picker's words were short of when the
     row was fitted. */
  for (const agent of ['Claude Code', 'OpenCode']) {
    const p = page(agent);
    const fine = p.resizes.find((r) => r !== p.resizes[0] && r.targets.length === 1 && r.targets[0] === p.composer);
    assert.ok(fine, `${agent}: the box has an observer of its own for its exact width`);
    p.composer.getBoundingClientRect = () => ({ left: 0, right: 380.5, top: 0, bottom: 26, width: 380.5, height: 26 });
    p.composer.dataset.fit = 'probe';
    p.sized();
    assert.equal(p.frames.length, 0, `${agent}: the observer the box shares with the page's root sees no new clientWidth`);
    fine.cb([{ target: p.composer }]);
    assert.equal(p.frames.length, 1, `${agent}: the exact width's observer asks for a frame`);
    p.run();
    assert.equal(p.composer.dataset.fit, undefined, `${agent}: and the row is fitted on that frame`);
    fine.cb([{ target: p.composer }]);
    assert.equal(p.frames.length, 0, `${agent}: with the width it was fitted at, nothing more`);
    p.composer.clientWidth = 300;
    fine.cb([{ target: p.composer }]);
    assert.equal(p.frames.length, 0, `${agent}: a new clientWidth is left to the box's width observer`);
  }
});

test('the box that measures the mode\'s words is kept off the body, whose other children a sign-in page makes inert, and is out of reach itself', () => {
  /* Claude Code's sign-in page (claude-signin.js cover()) makes the body's children inert as it comes up, and leaves the
     page's dialogs, which come over it later, in reach; a measuring box added to the body after it would be left in
     reach under it. */
  for (const agent of ['Claude Code', 'OpenCode']) {
    const p = page(agent, { narrow: true });
    const onBody = [], onRoot = [];
    p.document.body.append = (...n) => onBody.push(...n);
    p.root.append = (...n) => onRoot.push(...n);
    p.document.createElement = (tag) => {
      const attrs = {};
      return { tagName: String(tag).toUpperCase(), style: {}, inert: false, isConnected: true, textContent: '', setAttribute: (k, v) => { attrs[k] = String(v); }, attrs,
        attachShadow: () => ({ append: () => {} }), getBoundingClientRect: () => ({ width: 48 }) };
    };
    const select = { hidden: false, selectedIndex: 0, options: [{ text: 'Ask before edits' }], getClientRects: () => [{}], getBoundingClientRect: () => ({ width: 100 }) };
    p.tools.querySelector = (sel) => (sel === '.send-group .mode-pick select' ? select : null);
    p.changed();
    assert.deepEqual(onBody, [], `${agent}: nothing is added to the body`);
    assert.deepEqual(onRoot.map((n) => [n.tagName, n.attrs['aria-hidden'], n.inert]), [['DIV', 'true', true]],
      `${agent}: the measuring box goes on the page's root element once, hidden from screen readers and inert`);
  }
});
