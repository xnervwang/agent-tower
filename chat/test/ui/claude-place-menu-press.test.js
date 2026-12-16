// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a mouse button pressed on the menu of places of Claude Code's request card does to the focus, as the Claude Code
 * panel's new look has it (media/claude-request-card.js openPlaceMenu): a press of any button, on an item, on the
 * menu's own edge or on the cover beside it, moves no focus, so the focus stays on the item it was on; the keys still
 * move it, and a click on an item still picks that place.
 *
 * The pages here do not move the focus on their own, so press() does what a browser does once a mousedown is not
 * prevented: the focus goes to the button pressed, or to the body when what was pressed takes no focus.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const RC = require('../../media/claude-request-card.js');
const { fakeEl, fire } = require('./codex-fake-page');

const PLACES = ['localSettings', 'userSettings', 'projectSettings', 'session'];
const BUTTONS = Object.freeze([[0, 'left'], [1, 'middle'], [2, 'right']]);

/* Something listeners are added to and removed from, as a document or a window is. */
function target(extra = {}) {
  return {
    listeners: {},
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
    removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter((x) => x !== fn); },
    ...extra,
  };
}

/* A page with the menu of places open on it, `place` checked: its document, the cover, the menu and its items, the
   places picked and how many times it closed. Elements take the focus as a page's do. */
function opened(place = 'localSettings') {
  const body = fakeEl('body');
  body.root = true;
  const view = target({ innerWidth: 1000, innerHeight: 800 });
  const doc = target({ body, activeElement: body, defaultView: view });
  const takesFocus = (e) => { e.focus = () => { doc.activeElement = e; }; return e; };
  let cover = null;
  const el = (tag, cls, text) => {
    const e = takesFocus(fakeEl(tag));
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (cls === 'cc-place-cover') cover = e;
    return e;
  };
  const anchor = fakeEl('span');
  body.append(anchor);
  const picked = [];
  let closed = 0;
  RC.openPlaceMenu({ doc, el, anchor, places: PLACES, place, tips: {}, onPick: (p) => picked.push(p), onClose: () => { closed++; } });
  const menu = cover.children[0];
  const items = menu.children;
  const label = (e) => (e && e.dataset && e.dataset.place) || (e === body ? 'body' : '?');
  /* A press of mouse `button` on `what` as it reaches the cover, and the browser's own focus move when not prevented. */
  const press = (what, button) => {
    const ev = fire(cover, 'mousedown', { target: what, button });
    if (!ev.prevented) {
      if (what.tagName === 'BUTTON') what.focus();
      else doc.activeElement = body;
    }
    return ev;
  };
  return { doc, cover, menu, items, picked, closed: () => closed, open: () => body.children.includes(cover), focus: () => label(doc.activeElement), press };
}

test('a press of any mouse button on an item other than the one with the focus leaves the focus where it is', () => {
  for (const [button, name] of BUTTONS) {
    const p = opened();
    assert.equal(p.focus(), 'localSettings', 'the place checked has the focus once the menu opens');
    const ev = p.press(p.items[2], button);
    assert.ok(ev.prevented, `a ${name} press on "${p.items[2].dataset.place}" is prevented`);
    assert.deepEqual([p.open(), p.focus(), p.picked, p.closed()], [true, 'localSettings', [], 0],
      `after a ${name} press on another item the menu is open, the focus still on the place checked, nothing picked`);
  }
});

test('a press on the menu\'s own edge or on the cover beside it moves no focus either', () => {
  for (const [button, name] of BUTTONS) {
    const p = opened();
    assert.ok(p.press(p.menu, button).prevented, `a ${name} press on the menu's edge is prevented`);
    assert.deepEqual([p.open(), p.focus()], [true, 'localSettings'], `the focus is not dropped to the body by a ${name} press on the menu's edge`);
    assert.ok(p.press(p.cover, button).prevented, `a ${name} press on the cover is prevented`);
    assert.equal(p.focus(), 'localSettings', `and a ${name} press on the cover leaves the focus in the menu`);
  }
});

test('the keys still move the focus, and a press after them leaves it on the item the keys moved it to', () => {
  const p = opened();
  fire(p.menu, 'keydown', { key: 'ArrowDown' });
  assert.equal(p.focus(), 'projectSettings', 'Down moves the focus to the next item');
  p.press(p.items[3], 2);
  assert.equal(p.focus(), 'projectSettings', 'a right press on another item leaves it there');
  fire(p.menu, 'keydown', { key: 'Home' });
  assert.equal(p.focus(), 'session', 'Home moves the focus to the first item');
  p.press(p.items[3], 1);
  assert.equal(p.focus(), 'session', 'a middle press on the last item leaves it there');
  assert.ok(p.open());
});

test('a click on an item still picks that place once its press was prevented', () => {
  const p = opened();
  assert.ok(p.press(p.items[2], 0).prevented);
  fire(p.menu, 'click', { target: p.items[2] });
  assert.deepEqual([p.open(), p.picked, p.closed()], [false, ['projectSettings'], 1], 'the click picks the place pressed and closes the menu');
  const q = opened();
  assert.ok(q.press(q.items[1], 0).prevented);
  fire(q.menu, 'click', { target: q.items[1] });
  assert.deepEqual([q.open(), q.picked, q.closed()], [false, [], 1], 'a click on the place checked closes the menu, picking nothing new');
});
