// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where Shift+Tab in the message box puts the focus on the Claude Code request card over it, as the Claude Code
 * panel's (media/claude-card-states.js): to the card's first part shown that opens something and is shut, the fold
 * button of a folded card among them; else, on a request's card, to the answer lit, the first answer or the one the
 * focus last lit, or the box for other words while it is lit; else to the card itself. From that answer the card's own
 * parts follow in their order, its command or change box and its fold button, before the focus leaves the card: the
 * card itself is no stop of the Tab order (chat.js gives it tabindex -1).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const S = require('../../media/claude-card-states.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');

/* An element of a page: its children, attributes, whether it is drawn, and the two selectors the states ask for. */
function element(doc, tag, { drawn = true, classes = [] } = {}) {
  const e = {
    tagName: tag.toUpperCase(), children: [], parent: null, attrs: {}, hidden: false, disabled: false,
    classList: { contains: (c) => classes.includes(c), set: (list) => { classes = list; } },
    append(...kids) { for (const k of kids) { k.parent = this; this.children.push(k); } },
    contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); },
    removeAttribute(k) { delete this.attrs[k]; },
    toggleAttribute(k, on) { if (on) this.attrs[k] = ''; else delete this.attrs[k]; return !!on; },
    getClientRects: () => (drawn && !e.hidden ? [1] : []),
    all() { const out = []; const walk = (n) => { for (const c of n.children) { out.push(c); walk(c); } }; walk(this); return out; },
    querySelectorAll(sel) {
      if (sel === '[aria-expanded="false"]') return this.all().filter((c) => c.getAttribute('aria-expanded') === 'false');
      if (sel === '.perm-actions button[data-decision]') return this.all().filter((c) => c.tagName === 'BUTTON' && c.hasAttribute('data-decision'));
      return [];
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
    focus() { doc.activeElement = this; },
  };
  return e;
}

/* A page with a message box under the log and the cards it waits on, each { el, fold, item, denyBox, lit }. */
function page() {
  const listeners = [];
  const doc = { activeElement: null, addEventListener: (t, fn, capture) => { if (t === 'keydown' && capture) listeners.push(fn); } };
  doc.body = element(doc, 'body');
  doc.activeElement = doc.body;
  const box = element(doc, 'textarea');
  box.value = '';
  const bar = element(doc, 'footer');
  doc.body.append(bar);
  bar.append(box);
  const cards = [];
  const folded = [];
  const states = S.create({
    doc, box, bar, listOpen: () => false,
    first: () => cards.find((c) => !c.item.decision) || null,
    holds: () => box.value !== '',
    isFolded: (id) => folded.includes(id),
    setFolded: (id, on) => { const i = folded.indexOf(id); if (on && i < 0) folded.push(id); if (!on && i >= 0) folded.splice(i, 1); },
    say: () => {}, waits: () => 'Waiting for permission', repaint: () => {},
  });
  /* A request's card in the order chat.js builds it: its title with the fold button, its command or change box, and
     its answers (Yes lit, the second, No) with the box for other words; `kind` 'question' for a question's card. */
  function ask(id, { kind = 'permission', answers = true, shut = false } = {}) {
    const el = element(doc, 'div');
    el.tabIndex = -1;
    const heading = element(doc, 'div');
    const fold = element(doc, 'button');
    heading.append(fold);
    const what = element(doc, 'div');
    el.append(heading, what);
    const card = { el, fold, what, item: { requestId: id, kind } };
    if (shut) { card.shut = element(doc, 'button'); card.shut.setAttribute('aria-expanded', 'false'); what.append(card.shut); }
    if (answers) {
      const actions = element(doc, 'div');
      const button = (decision, lit) => { const b = element(doc, 'button', { classes: lit ? ['primary'] : [] }); b.setAttribute('data-decision', decision); return b; };
      card.decide = [button('allowOnce', true), button('allowSession', false), button('deny', false)];
      card.denyBox = element(doc, 'input');
      actions.append(...card.decide, card.denyBox);
      el.append(actions);
    }
    const paint = el.setAttribute.bind(el);
    el.setAttribute = (k, v) => { paint(k, v); if (k === S.STATE) fold.setAttribute('aria-expanded', v === S.FOLDED ? 'false' : 'true'); };
    doc.body.append(el);
    cards.push(card);
    states.sync(card);
    states.paint(card);
    return card;
  }
  /* Sends key `k` to the listeners; whether it was prevented, and in `stopped` whether a listener kept it from the
     box's own keydown handler. */
  let stopped = false;
  function key(target, k, more = {}) {
    let prevented = false;
    stopped = false;
    const e = { key: k, target, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, keyCode: 0, defaultPrevented: false,
      getModifierState: () => false, preventDefault() { prevented = true; this.defaultPrevented = true; },
      stopImmediatePropagation() { stopped = true; }, stopPropagation() { stopped = true; }, ...more };
    for (const fn of listeners) fn(e);
    return prevented;
  }
  return { doc, box, states, ask, key, stopped: () => stopped, type: (t) => { box.value = t; states.edited(); } };
}

test('over the box, Shift+Tab goes to the request\'s answer lit, not to the card itself', () => {
  const p = page();
  const a = p.ask('req-b1');
  assert.equal(a.el.getAttribute(S.STATE), S.OVER);
  p.box.focus();
  assert.equal(p.key(p.box, 'Tab', { shiftKey: true }), true, 'the box\'s own Shift+Tab is held');
  /* The box's own Shift+Tab moves the permission mode on (chat.js stepMode); the key that goes to the request must
     not also reach it. */
  assert.equal(p.stopped(), true, 'the key goes no further, so the permission mode stays as it was');
  assert.equal(p.doc.activeElement, a.decide[0], 'Yes, the answer lit');
  assert.notEqual(p.doc.activeElement, a.el);
});

test('a folded card\'s Shift+Tab, and a question\'s, go no further either', () => {
  const p = page();
  p.type('a draft');
  const a = p.ask('req-b8');
  assert.equal(a.el.getAttribute(S.STATE), S.FOLDED);
  for (const x of [...a.decide, a.denyBox]) x.getClientRects = () => [];
  p.box.focus();
  p.key(p.box, 'Tab', { shiftKey: true });
  assert.equal(p.doc.activeElement, a.fold);
  assert.equal(p.stopped(), true, 'folded');
  const q = page();
  q.ask('ask-b9', { kind: 'question' });
  q.box.focus();
  q.key(q.box, 'Tab', { shiftKey: true });
  assert.equal(q.stopped(), true, 'a question');
});

test('the answer lit is the one the card shows lit: another answer once the focus lit it, the box for other words while it is lit', () => {
  const p = page();
  const a = p.ask('req-b2');
  a.decide[0].classList.set([]);
  a.decide[1].classList.set(['primary']);
  p.box.focus();
  p.key(p.box, 'Tab', { shiftKey: true });
  assert.equal(p.doc.activeElement, a.decide[1]);
  a.lit = 'reason';
  p.box.focus();
  p.key(p.box, 'Tab', { shiftKey: true });
  assert.equal(p.doc.activeElement, a.denyBox);
  /* An answer that is not shown is passed over: No lit once Yes and the second are hidden, as on a card that rejects all. */
  a.lit = '';
  a.decide[0].hidden = true;
  a.decide[1].hidden = true;
  a.decide[1].classList.set([]);
  a.decide[2].classList.set(['primary']);
  p.box.focus();
  p.key(p.box, 'Tab', { shiftKey: true });
  assert.equal(p.doc.activeElement, a.decide[2]);
});

test('a part of the card that opens something and is shut comes first, and a folded card\'s fold button', () => {
  const p = page();
  const a = p.ask('req-b3', { shut: true });
  p.box.focus();
  p.key(p.box, 'Tab', { shiftKey: true });
  assert.equal(p.doc.activeElement, a.shut);
  const q = page();
  q.type('a draft');
  const b = q.ask('req-b4');
  assert.equal(b.el.getAttribute(S.STATE), S.FOLDED);
  /* Folded, the card's answers are not drawn. */
  for (const x of [...b.decide, b.denyBox]) x.getClientRects = () => [];
  q.box.focus();
  q.key(q.box, 'Tab', { shiftKey: true });
  assert.equal(q.doc.activeElement, b.fold);
});

test('a card with no answer shown, and a question\'s card, take the focus themselves as before', () => {
  const p = page();
  const a = p.ask('req-b5', { answers: false });
  p.box.focus();
  p.key(p.box, 'Tab', { shiftKey: true });
  assert.equal(p.doc.activeElement, a.el);
  const q = page();
  const b = q.ask('ask-b6', { kind: 'question' });
  q.box.focus();
  q.key(q.box, 'Tab', { shiftKey: true });
  assert.equal(q.doc.activeElement, b.el);
  /* Shift+Tab from anywhere but the box is the page's own. */
  const r = page();
  const c = r.ask('req-b7');
  c.decide[0].focus();
  assert.equal(r.key(c.decide[0], 'Tab', { shiftKey: true }), false);
  assert.equal(r.doc.activeElement, c.decide[0]);
});

test('the card itself is no stop of the Tab order, and its fold button comes before its command box and its answers', () => {
  const page = chatText.script();
  const at = page.indexOf("case 'permission': {");
  assert.ok(at > 0);
  const body = page.slice(at, page.indexOf("case 'question': {", at));
  assert.match(body, /entry\.el\.tabIndex = -1;/);
  assert.match(body, /entry\.el\.append\(meta, entry\.heading, entry\.what, entry\.boxes, entry\.desc, entry\.reason, entry\.detail, entry\.path, entry\.cardDiff, entry\.actions,/);
  assert.match(page, /entry\.heading\.replaceChildren\([^\n]*, entry\.fold\);/);
});
