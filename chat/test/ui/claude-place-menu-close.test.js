// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the menu of places of Claude Code's request card closes besides a click beside it, Esc, Tab or a place picked, as
 * the Claude Code panel's new look closes it (media/claude-request-card.js openPlaceMenu, wired in media/chat.js
 * openPlaces): a turn of the wheel or a right click on the cover beside the menu closes it, the right click showing no
 * menu of its own, and the second answer has the focus again; the focus moving anywhere else than in the menu, in the
 * page or as its window loses the focus, closes it and leaves the focus where it went.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const { fakeEl, fire } = require('./codex-fake-page');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const PLACES = ['localSettings', 'userSettings', 'projectSettings', 'session'];

/* Something listeners are added to and removed from, as a document or a window is. */
function target(extra = {}) {
  return {
    listeners: {},
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
    removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter((x) => x !== fn); },
    ...extra,
  };
}
const watched = (p) => [(p.doc.listeners.focusin || []).length, (p.view.listeners.blur || []).length];

/* A page with the menu of places open on it, opened from `anchor`: its document and window, the cover and the menu, a
   message box beside them, the places picked and what each close told onClose. Elements take the focus as a page's do. */
function opened() {
  const body = fakeEl('body');
  body.root = true;
  const view = target({ innerWidth: 1000, innerHeight: 800 });
  const doc = target({ body, activeElement: null, defaultView: view });
  const takesFocus = (e) => { e.focus = () => { doc.activeElement = e; }; return e; };
  let cover = null;
  const el = (tag, cls, text) => {
    const e = takesFocus(fakeEl(tag));
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (cls === 'cc-place-cover') {
      /* The options each listener of the cover is added with. */
      const add = e.addEventListener;
      e.options = {};
      e.addEventListener = (type, fn, options) => { e.options[type] = options; add.call(e, type, fn); };
      cover = e;
    }
    return e;
  };
  const anchor = fakeEl('span');
  const box = takesFocus(fakeEl('textarea'));
  body.append(anchor, box);
  const picked = [];
  const closes = [];
  RC.openPlaceMenu({ doc, el, anchor, places: PLACES, place: 'localSettings', tips: {}, onPick: (p) => picked.push(p), onClose: (left) => closes.push(left) });
  return { doc, view, body, cover, menu: cover.children[0], anchor, box, picked, closes, open: () => body.children.includes(cover) };
}

test('a turn of the wheel on the cover beside the menu closes it, picking nothing, and one on the menu leaves it open', () => {
  const p = opened();
  assert.equal(p.doc.activeElement, p.menu.children[1], 'the place checked has the focus');
  assert.equal(p.cover.options.wheel && p.cover.options.wheel.passive, true, 'the wheel is heard without holding up a scroll');
  const onMenu = fire(p.cover, 'wheel', { target: p.menu.children[1] });
  assert.ok(p.open(), 'a turn of the wheel on the menu leaves it open');
  const beside = fire(p.cover, 'wheel');
  assert.deepEqual([p.open(), p.picked, p.closes, p.anchor.getAttribute('data-open')], [false, [], [false], null],
    'a turn of the wheel beside it closes it, nothing picked, the second answer to take the focus again');
  assert.ok(!onMenu.prevented && !beside.prevented, 'the wheel does nothing else');
  assert.deepEqual(watched(p), [0, 0], 'the focus is no longer watched');
});

test('a right click on the cover beside the menu closes it, and neither on the menu nor beside it shows a menu of its own', () => {
  const p = opened();
  const onMenu = fire(p.cover, 'contextmenu', { target: p.menu.children[2] });
  assert.ok(p.open() && onMenu.prevented, 'a right click on the menu leaves it open and shows no menu');
  const beside = fire(p.cover, 'contextmenu');
  assert.ok(beside.prevented, 'beside it no menu is shown either');
  assert.deepEqual([p.open(), p.picked, p.closes, p.anchor.getAttribute('data-open')], [false, [], [false], null],
    'and the menu is closed, nothing picked, the second answer to take the focus again');
  assert.deepEqual(watched(p), [0, 0]);
});

test('the focus moving anywhere else than in the menu closes it, the focus left where it went', () => {
  const p = opened();
  p.menu.children[3].focus();
  fire(p.doc, 'focusin', { target: p.menu.children[3] });
  assert.ok(p.open(), 'from one place to another it stays open');
  p.box.focus();
  fire(p.doc, 'focusin', { target: p.box });
  assert.deepEqual([p.open(), p.picked, p.closes, p.doc.activeElement, p.anchor.getAttribute('data-open')], [false, [], [true], p.box, null],
    'into the message box it closes, nothing picked, telling onClose the focus left it');
  assert.deepEqual(watched(p), [0, 0], 'and stops watching the focus');
});

test('the window losing the focus closes the menu only when the focus is not in it, as when it went into a frame of the page', () => {
  const p = opened();
  fire(p.view, 'blur', { target: p.view });
  assert.ok(p.open(), 'the focus still in the menu, it stays open');
  const frame = fakeEl('iframe');
  p.body.append(frame);
  p.doc.activeElement = frame;
  fire(p.view, 'blur', { target: p.view });
  assert.deepEqual([p.open(), p.picked, p.closes], [false, [], [true]], 'the focus in a frame of the page, it closes as the focus left it');
  assert.deepEqual(watched(p), [0, 0]);
});

test('closed in any other way, the menu stops watching the focus, and the focus moving later closes nothing again', () => {
  for (const close of [(p) => fire(p.menu, 'keydown', { key: 'Escape' }), (p) => fire(p.cover, 'click'), (p) => fire(p.menu, 'click', { target: p.menu.children[0] })]) {
    const p = opened();
    assert.deepEqual(watched(p), [1, 1], 'while open the page\'s focus and its window are watched');
    close(p);
    assert.deepEqual([p.open(), p.closes, watched(p)], [false, [false], [0, 0]]);
    p.box.focus();
    fire(p.doc, 'focusin', { target: p.box });
    fire(p.view, 'blur', { target: p.view });
    assert.deepEqual(p.closes, [false], 'nothing more is closed');
  }
});

test('the page gives the second answer the focus again once the menu closes, unless the focus left the menu or the page does not have it', () => {
  const from = PAGE.indexOf('  function openPlaces(entry, anchor) {');
  const to = PAGE.indexOf("  /* The answer Claude Code's card lights", from);
  assert.ok(from > 0 && to > from, 'the page has openPlaces');
  let onClose = null;
  let has = true;
  const openPlaces = new Function('RC', 'P', 'el', 'document', 'turnPlace', `${PAGE.slice(from, to)}\nreturn openPlaces;`)(
    { openPlaceMenu: (o) => { onClose = o.onClose; return {}; } }, { PLACE_TIPS: {} }, () => null, { hasFocus: () => has }, () => {});
  let focused = 0;
  /* The second answer with a height and a style, which opening the menu holds it at (claude-place-hold.test.js). */
  const entry = { item: {}, sent: false, places: PLACES, place: 'localSettings', decide: [{}, { hidden: false, offsetHeight: 28, style: {}, focus: () => { focused++; } }, {}], el: {} };
  const after = (left, pageHasFocus) => {
    has = pageHasFocus;
    focused = 0;
    openPlaces(entry, {});
    onClose(left);
    return [focused, entry.placeMenu];
  };
  assert.deepEqual(after(false, true), [1, null], 'closed by a click, the wheel, a right click, Esc or Tab: the second answer has the focus');
  assert.deepEqual(after(true, true), [0, null], 'closed as the focus left it: the focus stays where it went');
  assert.deepEqual(after(false, false), [0, null], 'the page without the focus: none is taken');
});
