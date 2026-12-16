// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the keys pressed in the menu of places of Claude Code's request card go, as from the Claude Code panel's new
 * look (media/claude-request-card.js openPlaceMenu): every key goes on to the page's window, which hands it to VS Code,
 * save Up, Down, Home and End without a modifier, which move in the menu and go no further. No key answers the request:
 * Esc and Tab close the menu, and they and any other key without Ctrl, Meta or Alt are marked taken, which the page's
 * own keys (media/chat.js) skip; Enter and Space are left to press the item with the focus; a key with Ctrl, Meta or
 * Alt, as VS Code's Ctrl+Shift+E, is left as it is.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const { fakeEl } = require('./codex-fake-page');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const PLACES = ['localSettings', 'userSettings', 'projectSettings', 'session'];
const MODS = ['ctrlKey', 'metaKey', 'altKey', 'shiftKey'];

/* Something listeners are added to and removed from, as a document or a window is. */
function target(extra = {}) {
  return {
    listeners: {},
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
    removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter((x) => x !== fn); },
    ...extra,
  };
}

/* A page with the menu of places open on it: its document and window, the cover and the menu, the places picked and
   what each close told onClose. Elements take the focus as a page's do. The page's own keys are heard on the document
   as the page hears them, once the menu's own handler ran: a number key without a modifier answers the request unless
   it was taken. */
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
    if (cls === 'cc-place-cover') cover = e;
    return e;
  };
  const anchor = fakeEl('span');
  body.append(anchor);
  const picked = [];
  const closes = [];
  const answered = [];
  doc.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing) return;
    if (/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) answered.push(e.key);
  });
  RC.openPlaceMenu({ doc, el, anchor, places: PLACES, place: 'localSettings', tips: {}, onPick: (p) => picked.push(p), onClose: (left) => closes.push(left) });
  return { doc, view, body, cover, menu: cover.children[0], picked, closes, answered, open: () => body.children.includes(cover) };
}

/*
 * Key `key` with `mods` pressed with the focus in the menu, going up from the menu through the cover, the page's body
 * and document to its window, as a key goes up a page: { reached, prevented, stopped } tells whether it reached the
 * window, where VS Code takes keys from, whether its default was prevented, and whether a handler stopped it.
 */
function press(p, key, mods = {}) {
  let prevented = false;
  let stopped = false;
  const ev = { type: 'keydown', key, target: p.doc.activeElement, isComposing: false, ...Object.fromEntries(MODS.map((m) => [m, !!mods[m]])),
    get defaultPrevented() { return prevented; }, preventDefault() { prevented = true; }, stopPropagation() { stopped = true; }, stopImmediatePropagation() { stopped = true; } };
  let reached = false;
  for (const node of [p.menu, p.cover, p.body, p.doc, p.view]) {
    if (node === p.view) { reached = true; break; }
    for (const fn of ((node.listeners && node.listeners.keydown) || []).slice()) fn(ev);
    if (stopped) break;
  }
  return { reached, prevented, stopped };
}

const label = (p) => (p.doc.activeElement && p.doc.activeElement.dataset ? p.doc.activeElement.dataset.place : null);

test('a key without a modifier that the menu does not use goes on to the page\'s window, taken, and answers nothing', () => {
  for (const [key, mods] of [['1'], ['2'], ['3'], ['4'], ['a'], [','], ['.'], ['F1'], ['F2'], ['PageDown'], ['ArrowLeft'], ['ArrowRight'], ['ArrowDown', { shiftKey: true }], ['!', { shiftKey: true }]]) {
    const p = opened();
    const at = label(p);
    const r = press(p, key, mods);
    assert.deepEqual(r, { reached: true, prevented: true, stopped: false }, `${key}: it reaches the window, marked taken`);
    assert.deepEqual([p.open(), label(p), p.picked, p.closes, p.answered], [true, at, [], [], []], `${key}: the menu stays open, the focus where it was, nothing picked or answered`);
  }
});

test('a key with Ctrl, Meta or Alt goes on to the page\'s window as it is, as VS Code\'s Ctrl+Shift+E does', () => {
  for (const [key, mods] of [['E', { ctrlKey: true, shiftKey: true }], ['p', { metaKey: true, shiftKey: true }], ['o', { ctrlKey: true }], ['1', { altKey: true }], ['ArrowDown', { ctrlKey: true }], ['End', { altKey: true }]]) {
    const p = opened();
    const at = label(p);
    const r = press(p, key, mods);
    assert.deepEqual(r, { reached: true, prevented: false, stopped: false }, `${key} ${JSON.stringify(mods)}: it reaches the window untouched`);
    assert.deepEqual([p.open(), label(p), p.picked, p.closes, p.answered], [true, at, [], [], []], `${key}: the menu stays open, the focus where it was`);
  }
});

test('Up, Down, Home and End without a modifier move in the menu and go no further', () => {
  const p = opened();
  assert.equal(label(p), 'localSettings', 'the place checked has the focus');
  const walk = [];
  for (const key of ['ArrowDown', 'ArrowDown', 'ArrowUp', 'End', 'Home', 'ArrowUp']) {
    const r = press(p, key);
    assert.deepEqual([r.reached, r.prevented, r.stopped], [false, true, true], `${key} stops in the menu`);
    walk.push(label(p));
  }
  assert.deepEqual(walk, ['projectSettings', 'userSettings', 'projectSettings', 'userSettings', 'session', 'userSettings'], 'in the panel\'s order, round the list');
  assert.deepEqual([p.open(), p.picked, p.closes], [true, [], []]);
});

test('Esc and Tab close the menu, picking nothing, and go on to the page\'s window taken, so that Esc declines nothing', () => {
  for (const [key, mods] of [['Escape'], ['Escape', { altKey: true }], ['Escape', { shiftKey: true }], ['Tab'], ['Tab', { shiftKey: true }]]) {
    const p = opened();
    const r = press(p, key, mods);
    assert.deepEqual(r, { reached: true, prevented: true, stopped: false }, `${key} ${JSON.stringify(mods || {})}: it reaches the window, taken`);
    assert.deepEqual([p.open(), p.picked, p.closes, p.answered], [false, [], [false], []], `${key}: the menu is closed, nothing picked, the second answer to take the focus again`);
  }
});

test('Enter and Space are left to press the item with the focus, and go on to the page\'s window', () => {
  for (const key of ['Enter', ' ']) {
    const p = opened();
    const r = press(p, key);
    assert.deepEqual(r, { reached: true, prevented: false, stopped: false }, `${JSON.stringify(key)} keeps its default, which presses the button`);
    assert.deepEqual([p.open(), p.answered], [true, []], 'the key itself answers nothing');
  }
});

test('the page\'s keys that answer, decline or step skip a key whose default was prevented', () => {
  const at = PAGE.indexOf('  /* Esc closes the open box or list, and otherwise declines the request');
  assert.ok(at > 0, 'the page has its handler of Esc and the number keys');
  const head = PAGE.slice(PAGE.indexOf("document.addEventListener('keydown', (e) => {", at)).split('\n').slice(0, 2).join('\n');
  assert.match(head, /^document\.addEventListener\('keydown', \(e\) => \{\n\s+if \(e\.defaultPrevented \|\| e\.isComposing\) return;$/,
    'it returns at once for a key already taken, so that a key the menu took neither answers nor declines the request');
});
