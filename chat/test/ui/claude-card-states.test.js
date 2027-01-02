// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The three ways a Claude Code page shows the request that waits first, as the Claude Code panel's new look shows its
 * card (media/claude-card-states.js, wired in media/chat.js, its look media/claude-card-states.css): over the message
 * box; folded to its title over the box, as a request comes in while the box holds text or a file and no request was
 * answered since the box last changed; in the box's place once a folded card opens, and for the request that waits
 * next after one answered there. Folded or over, the card is a group and the box says Shift+Tab goes to it; opened, the
 * card is no group, the box is out of the page and the card's view is the whole page, as it is folded.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const S = require('../../media/claude-card-states.js');
const C = require('../../media/claude-command-cap.js');
const CG = require('../../media/claude-card-groups.js');
const { at } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-card-states.css'), 'utf8');

/* An element with children, attributes and the focus of its page. */
function element(doc, tag, id) {
  const e = {
    tagName: tag.toUpperCase(), id: id || '', children: [], parent: null, attrs: {}, hidden: false, className: '', textContent: '',
    append(...kids) { for (const k of kids) { k.parent = this; this.children.push(k); } },
    contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); },
    removeAttribute(k) { delete this.attrs[k]; },
    toggleAttribute(k, on) { if (on) this.attrs[k] = ''; else delete this.attrs[k]; return !!on; },
    /* [aria-expanded="false"] alone, the one selector the states ask for. */
    querySelector(sel) {
      const m = /^\[aria-expanded="false"\]$/.test(sel);
      const walk = (n) => { for (const c of n.children) { if (m && c.getAttribute('aria-expanded') === 'false') return c; const d = walk(c); if (d) return d; } return null; };
      return m ? walk(this) : null;
    },
    focus() { doc.activeElement = this; },
  };
  return e;
}

/*
 * A page with a message box and the bar under the log, and the request cards it waits on: `cards` in the order they
 * came, each { el, fold, item }. The page's own folded list, what it says to a screen reader and the cards it fills
 * again are kept for the checks.
 */
function page() {
  const listeners = [];
  const doc = { activeElement: null, addEventListener: (t, fn, capture) => { if (t === 'keydown' && capture) listeners.push(fn); } };
  doc.body = element(doc, 'body');
  doc.activeElement = doc.body;
  const box = element(doc, 'textarea', 'input');
  box.value = '';
  const bar = element(doc, 'footer', 'bottom');
  doc.body.append(bar);
  bar.append(box);
  const cards = [];
  const folded = [];
  const said = [];
  const filled = [];
  let files = 0;
  let list = false;
  const states = S.create({
    doc, box, bar, listOpen: () => list,
    first: () => cards.find((c) => !c.item.decision && !c.sent) || null,
    cardAt: (t) => cards.find((c) => !c.item.decision && !c.sent && c.el.contains(t)) || null,
    holds: () => box.value !== '' || files > 0,
    isFolded: (id) => folded.includes(id),
    setFolded: (id, on) => { const i = folded.indexOf(id); if (on && i < 0) folded.push(id); if (!on && i >= 0) folded.splice(i, 1); },
    say: (w) => said.push(w),
    waits: () => 'Waiting for permission',
    repaint: (c) => filled.push(c.item.requestId),
  });
  /* A request coming in, its card filled as the page fills one: its fold button says whether the card is folded, as the
     page's does, and an answer's list has its shut arrow (`arrow`). */
  function ask(id, { arrow = false } = {}) {
    const card = { el: element(doc, 'div'), fold: element(doc, 'button'), item: { requestId: id, kind: 'permission' } };
    card.el.append(card.fold);
    if (arrow) { card.arrow = element(doc, 'button'); card.arrow.setAttribute('aria-expanded', 'false'); card.el.append(card.arrow); }
    const paint = card.el.setAttribute.bind(card.el);
    card.el.setAttribute = (k, v) => { paint(k, v); if (k === S.STATE) card.fold.setAttribute('aria-expanded', v === S.FOLDED ? 'false' : 'true'); };
    doc.body.append(card.el);
    cards.push(card);
    states.sync(card);
    states.paint(card);
    return card;
  }
  /* Answered here: the page marks it sent, then the host settles it. */
  function answer(card) {
    card.sent = true;
    states.sync();
    card.item.decision = 'allowOnce';
    const i = folded.indexOf(card.item.requestId);
    if (i >= 0) folded.splice(i, 1);
    states.sync(card);
    states.paint(card);
  }
  /* The fold button pressed, by the pointer unless `keys`. */
  function toggle(card, keys) {
    const on = !folded.includes(card.item.requestId);
    if (on) folded.push(card.item.requestId); else folded.splice(folded.indexOf(card.item.requestId), 1);
    states.folded(card, on, !keys);
    states.sync(card);
    states.paint(card);
  }
  function key(target, k, more = {}) {
    let prevented = false;
    const e = { key: k, target, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, keyCode: 0, defaultPrevented: false,
      getModifierState: () => false, preventDefault() { prevented = true; this.defaultPrevented = true; }, stopImmediatePropagation() {}, ...more };
    for (const fn of listeners) fn(e);
    return prevented;
  }
  return { doc, box, bar, cards, folded, said, filled, states, ask, answer, toggle, key, listeners, openList: (on) => { list = on; }, type: (t) => { box.value = t; states.edited(); }, attach: () => { files++; } };
}

test('a request comes in over an empty box, folded over one holding text or a file, and opened after one answered opened', () => {
  assert.equal(S.firstState({}), S.OVER);
  assert.equal(S.firstState({ holds: true }), S.FOLDED);
  assert.equal(S.firstState({ holds: true, answered: true }), S.OVER);
  assert.equal(S.firstState({ before: S.OPENED }), S.OPENED);
  assert.equal(S.firstState({ before: S.OPENED, holds: true }), S.OPENED);
  assert.equal(S.firstState({ before: S.OVER, holds: true }), S.FOLDED);
  assert.equal(S.foldTo(true), S.FOLDED);
  assert.equal(S.foldTo(false), S.OPENED);
  assert.equal(S.overBox(S.OVER), true);
  assert.equal(S.overBox(S.FOLDED), true);
  assert.equal(S.overBox(S.OPENED), false);
});

test('the panel\'s words: the box\'s description, and what a screen reader hears as the card comes to sit over the box', () => {
  assert.equal(S.boxWords('Waiting for permission'), 'Waiting for permission. Shift+Tab goes to the request.');
  assert.equal(S.boxWords('Waiting for your review'), 'Waiting for your review. Shift+Tab goes to the request.');
  assert.equal(S.sitWords('Waiting for permission', false), 'Shift+Tab in the message box goes to the request.');
  assert.equal(S.sitWords('Waiting for permission', true), 'Waiting for permission. The message box is back.');
});

test('a key typed on a card over the box goes to the box: a letter or a sign, a dead key, one being composed; not a digit, a space, Enter, or one with Cmd or Ctrl', () => {
  const k = (key, more = {}) => S.typesToBox({ key, getModifierState: () => false, ...more });
  assert.equal(k('a'), true);
  assert.equal(k('Z'), true);
  assert.equal(k('?'), true);
  assert.equal(k('é'), true);
  assert.equal(k('Dead'), true);
  assert.equal(k('Process', { isComposing: true }), true);
  assert.equal(k('a', { keyCode: 229 }), true);
  assert.equal(k('1'), false);
  assert.equal(k(' '), false);
  assert.equal(k('Enter'), false);
  assert.equal(k('ArrowDown'), false);
  assert.equal(k('a', { ctrlKey: true }), false);
  assert.equal(k('a', { metaKey: true }), false);
  assert.equal(k('@', { ctrlKey: true, altKey: true, getModifierState: (m) => m === 'AltGraph' }), true);
  assert.equal(k('a', { defaultPrevented: true }), false);
  assert.equal(S.shiftTab({ key: 'Tab', shiftKey: true }), true);
  assert.equal(S.shiftTab({ key: 'Tab', shiftKey: false }), false);
  assert.equal(S.shiftTab({ key: 'Tab', shiftKey: true, ctrlKey: true }), false);
});

test('over an empty box: the card is over, the box says Shift+Tab goes to it, and the bar keeps the box', () => {
  const p = page();
  const a = p.ask('req-a');
  assert.equal(a.el.getAttribute(S.STATE), S.OVER);
  assert.equal(p.box.getAttribute('aria-description'), 'Waiting for permission. Shift+Tab goes to the request.');
  assert.equal(p.box.getAttribute('data-under-fold'), 'open');
  assert.equal(p.bar.hasAttribute(S.COVERED), false);
  assert.deepEqual(p.said, ['Shift+Tab in the message box goes to the request.']);
  assert.equal(p.states.keepsKeys(a), false);
  /* Shift+Tab in the box goes to the card itself, which has nothing shut in it. */
  p.box.focus();
  assert.equal(p.key(p.box, 'Tab', { shiftKey: true }), true);
  assert.equal(p.doc.activeElement, a.el);
  /* A letter typed on the card goes to the box; a digit stays with the card. */
  p.key(a.el, '1');
  assert.equal(p.doc.activeElement, a.el);
  p.key(a.el, 'x');
  assert.equal(p.doc.activeElement, p.box);
  /* Answered, the box says nothing of a request. */
  p.answer(a);
  assert.equal(a.el.getAttribute(S.STATE), null);
  assert.equal(p.box.getAttribute('aria-description'), null);
  assert.equal(p.box.getAttribute('data-under-fold'), null);
});

test('over a box holding text the card comes in folded; its box keys leave it alone, and Shift+Tab goes to its fold button', () => {
  const p = page();
  p.type('a draft left in the box');
  const a = p.ask('req-a');
  assert.equal(a.el.getAttribute(S.STATE), S.FOLDED);
  assert.deepEqual(p.folded, ['req-a']);
  assert.equal(p.box.getAttribute('data-under-fold'), '');
  assert.equal(p.box.getAttribute('aria-description'), 'Waiting for permission. Shift+Tab goes to the request.');
  assert.equal(p.bar.hasAttribute(S.COVERED), false);
  assert.equal(p.states.keepsKeys(a), true);
  p.box.focus();
  assert.equal(p.key(p.box, 'Tab', { shiftKey: true }), true);
  assert.equal(p.doc.activeElement, a.fold);
  /* Tab alone is the box's own. */
  p.box.focus();
  assert.equal(p.key(p.box, 'Tab'), false);
  assert.equal(p.doc.activeElement, p.box);
});

test('over the box, Shift+Tab goes to the first part of the card that opens something and is shut, as an answer\'s list arrow', () => {
  const p = page();
  const a = p.ask('req-a', { arrow: true });
  assert.equal(a.el.getAttribute(S.STATE), S.OVER);
  assert.equal(a.fold.getAttribute('aria-expanded'), 'true');
  p.box.focus();
  assert.equal(p.key(p.box, 'Tab', { shiftKey: true }), true);
  assert.equal(p.doc.activeElement, a.arrow);
  assert.equal(S.shiftTabTo(null), null);
});

test('a folded card is answered by no key from the box or from nowhere: the page\'s own keys do not hear them, and the box types the number', () => {
  const p = page();
  p.type('draft');
  const a = p.ask('req-a');
  assert.equal(a.el.getAttribute(S.STATE), S.FOLDED);
  const stops = (target, key, more = {}) => {
    let stopped = false;
    const e = { key, target, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, keyCode: 0, defaultPrevented: false,
      getModifierState: () => false, preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() { stopped = true; }, ...more };
    for (const fn of p.listeners) fn(e);
    return [stopped, e.defaultPrevented];
  };
  assert.deepEqual(stops(p.box, '1'), [true, false]);
  assert.deepEqual(stops(p.doc.body, '2'), [true, false]);
  assert.deepEqual(stops(a.fold, '3'), [true, false]);
  /* Enter in the box holding words is the box's own, sending them; in the empty box it answers nothing and does nothing. */
  assert.deepEqual(stops(p.box, 'Enter'), [false, false]);
  p.box.value = '';
  assert.deepEqual(stops(p.box, 'Enter'), [true, true]);
  assert.deepEqual(stops(p.box, 'Enter', { shiftKey: true }), [false, false]);
  assert.deepEqual(stops(p.box, '1', { ctrlKey: true }), [false, false]);
  /* Opened, the card takes its keys again. */
  p.toggle(a, true);
  assert.equal(a.el.getAttribute(S.STATE), S.OPENED);
  assert.deepEqual(stops(p.doc.body, '1'), [false, false]);
});

/* Card `card` given the panel's answers: three buttons, the first lit, and the box for other words, each shown. */
function answers(p, card) {
  const mk = (tag, lit) => { const b = element(p.doc, tag); b.classList = { contains: (c) => c === 'primary' && lit }; b.getClientRects = () => [1]; card.el.append(b); return b; };
  const buttons = [mk('button', true), mk('button', false), mk('button', false)];
  card.denyBox = mk('textarea', false);
  card.el.querySelectorAll = (sel) => (sel === '.perm-actions button[data-decision]' ? buttons : []);
  return [...buttons, card.denyBox];
}

test('of two requests waiting, Up and Down on the second one\'s answers go round its own, as the keys answer the card with the focus in it', () => {
  const p = page();
  const a = p.ask('req-a');
  const b = p.ask('req-b');
  const first = answers(p, a);
  const second = answers(p, b);
  assert.equal(a.el.getAttribute(S.STATE), S.OVER, 'the first is the one over the box');
  second[0].focus();
  assert.equal(p.key(second[0], 'ArrowDown'), true, 'Down on the second card\'s first answer is its own');
  assert.equal(p.doc.activeElement, second[1], 'to its second answer, not the first card\'s');
  assert.equal(p.key(second[1], 'ArrowUp'), true);
  assert.equal(p.doc.activeElement, second[0]);
  assert.equal(p.key(second[0], 'ArrowUp'), true, 'and round them');
  assert.equal(p.doc.activeElement, second[3]);
  /* From the second card itself, Down goes to the one after its lit one. */
  assert.equal(p.key(b.el, 'ArrowDown'), true);
  assert.equal(p.doc.activeElement, second[1]);
  /* The first card's keep going round the first's. */
  first[0].focus();
  assert.equal(p.key(first[0], 'ArrowDown'), true);
  assert.equal(p.doc.activeElement, first[1]);
  /* Folded, the second card takes no arrows, as the first does not. */
  p.folded.push('req-b');
  second[0].focus();
  assert.equal(p.key(second[0], 'ArrowDown'), false);
  assert.equal(p.doc.activeElement, second[0]);
});

test('over the box, Up and Down in the empty box go into the card\'s answers from the lit one and round them, as the panel\'s', () => {
  const p = page();
  const a = p.ask('req-a');
  const list = answers(p, a);
  p.box.focus();
  assert.equal(p.key(p.box, 'ArrowDown'), true);
  assert.equal(p.doc.activeElement, list[1]);
  assert.equal(p.key(list[1], 'ArrowDown'), true);
  assert.equal(p.doc.activeElement, list[2]);
  assert.equal(p.key(list[2], 'ArrowDown'), true);
  assert.equal(p.doc.activeElement, list[3]);
  /* The box for other words keeps its own arrows. */
  assert.equal(p.key(list[3], 'ArrowDown'), false);
  assert.equal(p.doc.activeElement, list[3]);
  /* Up from the box goes round to the box for other words, the last of them. */
  p.box.focus();
  assert.equal(p.key(p.box, 'ArrowUp'), true);
  assert.equal(p.doc.activeElement, list[3]);
  /* From the fold button, Down goes to the one after the lit one. */
  a.fold.focus();
  assert.equal(p.key(a.fold, 'ArrowDown'), true);
  assert.equal(p.doc.activeElement, list[1]);
  /* With a list of the box open, or with a modifier, the arrows are the box's. */
  p.box.focus();
  p.openList(true);
  assert.equal(p.key(p.box, 'ArrowDown'), false);
  p.openList(false);
  assert.equal(p.key(p.box, 'ArrowDown', { shiftKey: true }), false);
  assert.equal(p.doc.activeElement, p.box);
  /* Once a message was sent under the card, Up in the empty box is the box's own, Down still the card's: Enter in the
     box is the box's own, the page telling the states of the send, by Enter or Ctrl+Enter alike. */
  p.box.value = 'a message';
  assert.equal(p.key(p.box, 'Enter'), false);
  p.box.value = '';
  assert.equal(p.key(p.box, 'ArrowUp'), true);
  p.box.focus();
  p.states.sent();
  assert.equal(p.key(p.box, 'ArrowUp'), false);
  assert.equal(p.doc.activeElement, p.box);
  assert.equal(p.key(p.box, 'ArrowDown'), true);
  assert.equal(p.doc.activeElement, list[1]);
});

test('over the box, Esc in the empty box goes to the card, which declines; with words in the box it is the box\'s', () => {
  const p = page();
  const a = p.ask('req-a');
  const sent = [];
  p.doc.defaultView = { KeyboardEvent: class { constructor(type, o) { Object.assign(this, o, { type }); } } };
  a.el.dispatchEvent = (ev) => { sent.push([ev.type, ev.key, p.doc.activeElement === a.el]); return true; };
  p.box.focus();
  assert.equal(p.key(p.box, 'Escape', { repeat: true }), false);
  assert.equal(p.key(p.box, 'Escape'), true);
  assert.deepEqual(sent, [['keydown', 'Escape', true]]);
  p.box.value = 'words';
  p.box.focus();
  assert.equal(p.key(p.box, 'Escape'), false);
  assert.equal(sent.length, 1);
});

test('opened, Up and Down go round the card\'s answers from its fold button; folded, they do nothing to it', () => {
  const p = page();
  p.type('draft');
  const a = p.ask('req-a');
  const list = answers(p, a);
  assert.equal(a.el.getAttribute(S.STATE), S.FOLDED);
  a.fold.focus();
  assert.equal(p.key(a.fold, 'ArrowDown'), false);
  assert.equal(p.doc.activeElement, a.fold);
  p.toggle(a, true);
  assert.equal(a.el.getAttribute(S.STATE), S.OPENED);
  a.fold.focus();
  assert.equal(p.key(a.fold, 'ArrowDown'), true);
  assert.equal(p.doc.activeElement, list[1]);
  assert.equal(p.key(list[1], 'ArrowUp'), true);
  assert.equal(p.doc.activeElement, list[0]);
});

test('a file in the box folds a request coming in too', () => {
  const p = page();
  p.attach();
  const a = p.ask('req-a');
  assert.equal(a.el.getAttribute(S.STATE), S.FOLDED);
});

test('once a request was answered, one coming in over the box\'s unchanged text is over; changed text folds the next', () => {
  const p = page();
  p.type('kept text');
  const a = p.ask('req-a');
  assert.equal(a.el.getAttribute(S.STATE), S.FOLDED);
  p.answer(a);
  const b = p.ask('req-b');
  assert.equal(b.el.getAttribute(S.STATE), S.OVER);
  p.answer(b);
  p.type('kept text, and more');
  const c = p.ask('req-c');
  assert.equal(c.el.getAttribute(S.STATE), S.FOLDED);
});

test('a folded card opens in the box\'s place: the bar covers the box, the card is its state on it, and the box says nothing of it', () => {
  const p = page();
  p.type('draft');
  const a = p.ask('req-a');
  a.fold.focus();
  p.toggle(a, true);
  assert.equal(a.el.getAttribute(S.STATE), S.OPENED);
  assert.equal(p.bar.hasAttribute(S.COVERED), true);
  assert.equal(p.box.getAttribute('aria-description'), null);
  assert.equal(p.box.getAttribute('data-under-fold'), null);
  assert.deepEqual(p.folded, []);
  /* The focus stays on the fold button the keys pressed. */
  assert.equal(p.doc.activeElement, a.fold);
  /* The box keeps its text for when it comes back. */
  assert.equal(p.box.value, 'draft');
  /* Folded again with the pointer, the box is back and takes the focus. */
  p.toggle(a);
  assert.equal(a.el.getAttribute(S.STATE), S.FOLDED);
  assert.equal(p.bar.hasAttribute(S.COVERED), false);
  assert.equal(p.said.at(-1), 'Waiting for permission. The message box is back.');
  assert.equal(p.doc.activeElement, p.box);
});

test('an over card folded and opened again is opened, not over; the request after it comes in opened, and the box is back once none waits', () => {
  const p = page();
  const a = p.ask('req-a');
  const b = p.ask('req-b');
  assert.equal(a.el.getAttribute(S.STATE), S.OVER);
  assert.equal(b.el.getAttribute(S.STATE), null);
  p.toggle(a, true);
  assert.equal(a.el.getAttribute(S.STATE), S.FOLDED);
  p.toggle(a, true);
  assert.equal(a.el.getAttribute(S.STATE), S.OPENED);
  p.doc.activeElement = p.doc.body;
  p.answer(a);
  assert.equal(b.el.getAttribute(S.STATE), null);
  /* The page fills the next card again as its state changes, and the focus goes to it from nowhere. */
  assert.ok(p.filled.includes('req-b'));
  p.states.paint(b);
  assert.equal(b.el.getAttribute(S.STATE), S.OPENED);
  assert.equal(p.bar.hasAttribute(S.COVERED), true);
  assert.equal(p.doc.activeElement, b.el);
  p.answer(b);
  assert.equal(p.bar.hasAttribute(S.COVERED), false);
  /* With none waiting between, a request later comes in over again. */
  const c = p.ask('req-c');
  assert.equal(c.el.getAttribute(S.STATE), S.OVER);
});

test('a withdrawn request lets the box come back as an answered one does', () => {
  const p = page();
  p.type('draft');
  const a = p.ask('req-a');
  p.toggle(a, true);
  assert.equal(p.bar.hasAttribute(S.COVERED), true);
  a.item.decision = 'cancelled';
  p.folded.splice(0);
  p.states.sync(a);
  p.states.paint(a);
  assert.equal(p.bar.hasAttribute(S.COVERED), false);
  assert.equal(a.el.getAttribute(S.STATE), null);
  assert.equal(p.box.value, 'draft');
});

test('the card\'s view is the whole page while it is folded or opened, and the page less the blocks under the log while it is over', () => {
  const ids = {
    log: { clientHeight: 764 },
    bottom: { children: [{ clientHeight: 76, hidden: false }] },
    toBottom: { hidden: true, clientHeight: 0 },
  };
  const JUMP = { height: '28px', boxSizing: 'border-box', borderTopWidth: '1px', borderBottomWidth: '1px', display: 'none' };
  const doc = { body: { offsetHeight: 799 }, getElementById: (id) => ids[id] || null };
  doc.defaultView = { innerHeight: 799, getComputedStyle: (e) => (e === ids.toBottom ? JUMP : { display: 'block', position: 'static' }) };
  const card = (state) => ({ getAttribute: (k) => (k === 'data-card-state' ? state : null) });
  assert.equal(C.viewFor(doc), 697);
  assert.equal(C.viewFor(doc, card(null)), 697);
  assert.equal(C.viewFor(doc, card('over')), 697);
  assert.equal(C.viewFor(doc, card('folded')), 799);
  assert.equal(C.viewFor(doc, card('opened')), 799);
});

test('opened, the card is no group, only its details are, as the panel\'s card in the box\'s place', () => {
  const kids = [];
  const mk = (cls) => ({
    className: cls, children: [], attrs: {}, hidden: false, id: '', parentNode: null, previousElementSibling: null,
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }, removeAttribute(k) { delete this.attrs[k]; },
  });
  const el = mk('permission');
  const heading = mk('perm-title');
  const fold = mk('perm-fold');
  heading.children.push(fold);
  const actions = mk('perm-actions');
  el.children.push(heading, actions);
  heading.after = (g) => { g.parentNode = el; g.previousElementSibling = heading; el.children.splice(1, 0, g); kids.push(g); };
  const entry = { el, heading, fold, actions, reason: null };
  CG.paintRequest(entry, { pending: true, doc: { createElement: () => mk('') } });
  assert.equal(el.getAttribute('role'), 'group');
  assert.equal(el.getAttribute('aria-label'), 'Waiting for permission');
  CG.paintRequest(entry, { pending: true, inBoxPlace: true, doc: { createElement: () => mk('') } });
  assert.equal(el.getAttribute('role'), null);
  assert.equal(el.getAttribute('aria-label'), null);
  assert.equal(entry.detailsGroup.getAttribute('role'), 'group');
  assert.equal(entry.detailsGroup.getAttribute('aria-label'), 'Details of the request');
  CG.paintRequest(entry, { pending: true, doc: { createElement: () => mk('') } });
  assert.equal(el.getAttribute('aria-label'), 'Waiting for permission');
});

test('the page takes the box out while the bar is covered, and the bar fades no strip over the card', () => {
  assert.match(SHEET, /body\[data-agent="Claude Code"\] #bottom\[data-covered\] #composer \{\s*display: none;\s*\}/);
  assert.match(SHEET, /body\[data-agent="Claude Code"\] #bottom\[data-covered\] \{\s*padding-top: 0;\s*background: none;\s*\}/);
});

test('chat.js wires the states on a Claude Code page alone: the first card\'s state, its fold button, answers, the box\'s text and keys', () => {
  assert.match(PAGE, /const CS = AGENT === 'Claude Code' && window\.ClaudeCardStates \? window\.ClaudeCardStates\.create\(/);
  assert.match(PAGE, /if \(CS && !resetting\) CS\.sync\(entry\);/);
  assert.match(PAGE, /const inBoxPlace = !!CS && CS\.paint\(entry\) === 'opened';/);
  assert.match(PAGE, /CG\.paintRequest\(entry, \{ pending: !decided, plan: typeof req\.plan === 'string', doc: document, inBoxPlace \}\)/);
  assert.match(PAGE, /if \(CS\) CS\.folded\(entry, on, e\.detail > 0\);/);
  assert.match(PAGE, /if \(CS && kept && document\.activeElement !== entry\.fold && document\.activeElement !== input\) entry\.fold\.focus\(\{ preventScroll: true \}\);/);
  assert.match(PAGE, /if \(CS\) \{ entry\.fold\.title = folded \? 'Expand' : 'Collapse'; entry\.fold\.setAttribute\('aria-label', entry\.fold\.title\); \}/);
  assert.match(PAGE, /if \(CS\) CS\.edited\(\);/);
  assert.match(PAGE, /function noteAsks\(here\) \{\n    if \(CS\) CS\.sync\(\);/);
});

test('the page loads the states before chat.js, and their sheet after the sheets whose rules for the bar it replaces', () => {
  assert.ok(at('claude-card-states.js') >= 0);
  assert.ok(at('claude-card-states.js') < at('chat.js'));
  assert.ok(at('claude-card-states.css') > at('chat.css'));
  assert.ok(at('claude-card-states.css') > at('claude-row-look.css'));
});

test('a question waits in the same line: over an empty box, folded over text, opened from folded, a group until then, and answering it counts as an answer', () => {
  const p = page();
  p.type('draft');
  const q = p.ask('ask-q');
  q.item.kind = 'question';
  assert.equal(q.el.getAttribute(S.STATE), S.FOLDED);
  p.toggle(q, true);
  assert.equal(q.el.getAttribute(S.STATE), S.OPENED);
  assert.equal(p.bar.hasAttribute(S.COVERED), true);
  /* Opened, the card takes the focus, a tab stop of its own given it as the panel's card has. */
  assert.equal(q.el.getAttribute('tabindex'), '-1');
  assert.equal(p.doc.activeElement, q.el);
  p.answer(q);
  assert.equal(p.bar.hasAttribute(S.COVERED), false);
  /* Answered, the next request over the box's unchanged text is over, not folded; changed text folds the one after. */
  const a = p.ask('req-a');
  assert.equal(a.el.getAttribute(S.STATE), S.OVER);
  p.answer(a);
  p.type('draft, changed');
  const b = p.ask('req-b');
  assert.equal(b.el.getAttribute(S.STATE), S.FOLDED);
});

test('a number key in the box under a card over it answers while the box is empty or unchanged since an answer, and is typed otherwise', () => {
  const p = page();
  const a = p.ask('req-a');
  assert.equal(a.el.getAttribute(S.STATE), S.OVER);
  assert.equal(p.states.numberAnswers(p.box, false), true);
  assert.equal(p.states.numberAnswers(p.box, true), false);
  /* Out of the box the page's own rule decides. */
  assert.equal(p.states.numberAnswers(p.doc.body, false), null);
  p.box.value = 'draft';
  assert.equal(p.states.numberAnswers(p.box, false), false);
  p.answer(a);
  const b = p.ask('req-b');
  assert.equal(b.el.getAttribute(S.STATE), S.OVER);
  assert.equal(p.states.numberAnswers(p.box, false), true);
  p.type('draft, changed');
  assert.equal(p.states.numberAnswers(p.box, false), false);
  /* No card over the box: the page's own rule. */
  p.answer(b);
  assert.equal(p.states.numberAnswers(p.box, false), null);
});

test('a message sent under a question over the box leaves Up to the question, as the panel counts no send under one', () => {
  const p = page();
  const q = p.ask('ask-q');
  q.item.kind = 'question';
  p.states.sent();
  p.box.focus();
  assert.equal(p.key(p.box, 'ArrowUp'), true);
  /* Where the question's card puts the focus (askLanding): this card has none of a question's parts, so the card. */
  assert.equal(p.doc.activeElement, q.el);
});

test('Shift+Tab from the box skips a shut control that is not shown', () => {
  const doc = { activeElement: null };
  const card = element(doc, 'div');
  const hidden = element(doc, 'button');
  hidden.setAttribute('aria-expanded', 'false');
  hidden.hidden = true;
  const arrow = element(doc, 'button');
  arrow.setAttribute('aria-expanded', 'false');
  card.append(hidden, arrow);
  card.querySelectorAll = () => [hidden, arrow];
  assert.equal(S.shiftTabTo(card), arrow);
  arrow.hidden = true;
  assert.equal(S.shiftTabTo(card), card);
});

test('chat.js puts a question in the line of the states, its fold through them, a send counted by whichever key sends, and the box\'s number keys by their rule', () => {
  assert.match(PAGE, /first: \(\) => \{ const e = openPermission\(\); return e \? \(e\.approvalCard \? null : e\) : dockedAsk\(\); \}/);
  assert.match(PAGE, /e\.item\.kind === 'question' \? 'question'/);
  assert.match(PAGE, /entry\.toggleAsk = \(on, withPointer\) => \{/);
  assert.match(PAGE, /states\.folded\(entry, on, withPointer\);/);
  assert.match(PAGE, /if \(typeof CS !== 'undefined' && CS\) \{\n            if \(!resetting\) CS\.sync\(entry\);\n            const state = CS\.paint\(entry\);/);
  assert.match(PAGE, /CG\.paintQuestion\(entry, \{ pending: !decided && state !== 'opened' \}\)/);
  assert.match(PAGE, /const msg = \{ type: 'send', text \};\n[^\n]*\n    if \(CS\) CS\.sent\(\);/);
  assert.match(PAGE, /\(CS && CS\.numberAnswers\(document\.activeElement, !!menu\) !== null \? CS\.numberAnswers\(document\.activeElement, !!menu\) : P\.keysAnswer\(/);
});
