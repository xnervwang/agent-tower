// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The keys the message box hands to a Claude Code question's card over it, as the Claude Code panel's new look hands
 * them to its card (media/claude-card-states.js askLanding and its keys, media/chat.js): Up, Down and Esc in the empty
 * box go to where the card puts the focus, its main button while that can be pressed, else the answer picked of the
 * question shown, else that question's first answer, and are given again there for the card's own keys; Esc with the
 * focus on the card, not folded, cancels the question rather than stopping the turn.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const S = require('../../media/claude-card-states.js');
const C = require('../../media/composer.js');
const chatText = require('./page-text');

const PAGE = chatText.script();

/* An element of a page `doc`: children, attributes, the focus, the classes asked for, and the keys given to it. */
function element(doc, tag, { cls = [], type = '' } = {}) {
  const e = {
    tagName: tag.toUpperCase(), type, checked: false, disabled: false, hidden: false, children: [], parent: null, attrs: {}, classes: new Set(cls), got: [],
    append(...kids) { for (const k of kids) { k.parent = this; this.children.push(k); } },
    contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); },
    removeAttribute(k) { delete this.attrs[k]; },
    toggleAttribute(k, on) { if (on) this.attrs[k] = ''; else delete this.attrs[k]; return !!on; },
    getClientRects() { return this.hidden ? [] : [{}]; },
    /* The few selectors the states ask for. */
    querySelectorAll(sel) {
      const ok = (c) => (sel === '.q-field' ? c.classes.has('q-field') : sel === 'input' ? c.tagName === 'INPUT' : sel === '[aria-expanded="false"]' ? c.getAttribute('aria-expanded') === 'false' : false);
      const out = [];
      const walk = (n) => { for (const c of n.children) { if (ok(c)) out.push(c); walk(c); } };
      walk(this);
      return out;
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
    focus() { doc.activeElement = this; },
    dispatchEvent(ev) { this.got.push([ev.type, ev.key, doc.activeElement === this]); return true; },
  };
  return e;
}

/* A question's card: its fold button, its questions (`fields` of `answers` each, Other the last of them, the box for
   Other's words after it) and its main button, Submit answer, which can be pressed once the question is answered. */
function questionCard(doc, { fields = 1, answers = 3 } = {}) {
  const el = element(doc, 'div', { cls: ['question'] });
  const fold = element(doc, 'button');
  const form = element(doc, 'form', { cls: ['q-form'] });
  const boxes = [];
  for (let n = 0; n < fields; n++) {
    const field = element(doc, 'fieldset', { cls: ['q-field'] });
    field.hidden = n > 0;
    const list = [];
    for (let i = 0; i < answers; i++) { const r = element(doc, 'input', { type: 'radio' }); list.push(r); field.append(r); }
    field.append(element(doc, 'input', { type: 'text' }));
    form.append(field);
    boxes.push({ field, list });
  }
  const submit = element(doc, 'button', { cls: ['q-submit'] });
  submit.disabled = true;
  el.append(fold, form, submit);
  return { el, fold, form, submit, boxes, answers: boxes[0].list };
}

/* A page with a message box and the bar under the log; `asks` are the cards waiting, the first of them waiting first. */
function page() {
  const listeners = [];
  const doc = { activeElement: null, addEventListener: (t, fn, capture) => { if (t === 'keydown' && capture) listeners.push(fn); } };
  doc.defaultView = { KeyboardEvent: class { constructor(type, o) { Object.assign(this, o, { type }); } } };
  doc.body = element(doc, 'body');
  doc.activeElement = doc.body;
  const box = element(doc, 'textarea');
  box.value = '';
  const bar = element(doc, 'footer');
  doc.body.append(bar);
  bar.append(box);
  const asks = [];
  const folded = [];
  let list = false;
  const states = S.create({
    doc, box, bar, listOpen: () => list,
    first: () => asks.find((c) => !c.sent) || null,
    holds: () => box.value !== '',
    isFolded: (id) => folded.includes(id),
    setFolded: (id, on) => { const i = folded.indexOf(id); if (on && i < 0) folded.push(id); if (!on && i >= 0) folded.splice(i, 1); },
    say: () => {}, waits: () => 'Waiting for your answer', repaint: () => {},
  });
  function ask(id, kind = 'question', o = {}) {
    const card = { ...questionCard(doc, o), item: { requestId: id, kind } };
    doc.body.append(card.el);
    asks.push(card);
    states.sync(card);
    states.paint(card);
    return card;
  }
  function key(target, k, more = {}) {
    let prevented = false;
    const e = { key: k, code: k, target, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, keyCode: 0, defaultPrevented: false,
      getModifierState: () => false, preventDefault() { prevented = true; this.defaultPrevented = true; }, stopImmediatePropagation() {}, ...more };
    for (const fn of listeners) fn(e);
    return prevented;
  }
  return { doc, box, states, ask, key, openList: (on) => { list = on; } };
}

test('a question\'s card puts the focus on its main button while it can be pressed, else on the answer picked, else on the first answer', () => {
  const doc = { activeElement: null };
  const q = questionCard(doc);
  assert.equal(S.askLanding(q), q.answers[0], 'nothing picked, Submit answer not to be pressed: the first answer');
  q.answers[1].checked = true;
  assert.equal(S.askLanding(q), q.answers[1], 'an answer picked, Submit answer still not to be pressed: that answer');
  q.submit.disabled = false;
  assert.equal(S.askLanding(q), q.submit, 'Submit answer to be pressed: Submit answer');
  q.submit.hidden = true;
  assert.equal(S.askLanding(q), q.answers[1], 'a main button not shown is passed over');
  /* Of several questions, the one shown. */
  const two = questionCard(doc, { fields: 2 });
  two.boxes[0].field.hidden = true;
  two.boxes[1].field.hidden = false;
  two.boxes[0].list[0].checked = true;
  assert.equal(S.askLanding(two), two.boxes[1].list[0], 'the question shown, not the one picked before it');
  const none = questionCard(doc, { answers: 0 });
  assert.equal(S.askLanding(none), none.el, 'no answer: the card itself');
  assert.equal(S.askLanding(null), null);
});

test('over the empty box, Down and Up go to where the question\'s card puts the focus, and are given again there', () => {
  const p = page();
  const q = p.ask('ask-1');
  assert.equal(p.states.stateOf('ask-1'), S.OVER);
  p.box.focus();
  assert.equal(p.key(p.box, 'ArrowDown'), true, 'Down is taken from the box');
  assert.equal(p.doc.activeElement, q.answers[0]);
  assert.deepEqual(q.answers[0].got, [['keydown', 'ArrowDown', true]], 'and given again on the first answer, which has the focus, for the card\'s keys to go on from');
  p.box.focus();
  assert.equal(p.key(p.box, 'ArrowUp'), true);
  assert.deepEqual(q.answers[0].got[1], ['keydown', 'ArrowUp', true]);
  /* An answer picked: from it; Submit answer to be pressed: to it. */
  q.answers[2].checked = true;
  p.box.focus();
  p.key(p.box, 'ArrowDown');
  assert.equal(p.doc.activeElement, q.answers[2]);
  q.submit.disabled = false;
  p.box.focus();
  p.key(p.box, 'ArrowUp');
  assert.equal(p.doc.activeElement, q.submit);
  assert.deepEqual(q.submit.got, [['keydown', 'ArrowUp', true]]);
  /* A message sent under a question leaves Up to it, as the panel counts no send under one. */
  p.states.sent();
  p.box.focus();
  assert.equal(p.key(p.box, 'ArrowUp'), true);
  assert.equal(p.doc.activeElement, q.submit);
});

test('over the empty box, Esc goes to where the question\'s card puts the focus; held down, or with words in the box, it is the box\'s', () => {
  const p = page();
  const q = p.ask('ask-1');
  p.box.focus();
  assert.equal(p.key(p.box, 'Escape', { repeat: true }), false, 'a held key\'s repeat is the box\'s');
  assert.equal(p.key(p.box, 'Escape'), true);
  assert.equal(p.doc.activeElement, q.answers[0]);
  assert.deepEqual(q.answers[0].got, [['keydown', 'Escape', true]]);
  p.box.value = 'words';
  p.box.focus();
  assert.equal(p.key(p.box, 'Escape'), false);
  assert.equal(p.doc.activeElement, p.box);
});

test('the box keeps its keys while it holds words, a list of it is open, a modifier is held, or the question is folded over it', () => {
  const p = page();
  const q = p.ask('ask-1');
  p.box.focus();
  p.box.value = 'words';
  assert.equal(p.key(p.box, 'ArrowDown'), false, 'words in the box');
  p.box.value = '';
  p.openList(true);
  assert.equal(p.key(p.box, 'ArrowDown'), false, 'a list of the box open');
  p.openList(false);
  assert.equal(p.key(p.box, 'ArrowDown', { shiftKey: true }), false, 'Shift held');
  assert.equal(p.key(p.box, 'ArrowUp', { altKey: true }), false, 'Alt held');
  assert.equal(p.doc.activeElement, p.box);
  assert.deepEqual(q.answers[0].got, []);
  /* A question coming in while the box holds words folds over it: its keys are the box's. */
  const f = page();
  f.box.value = 'a draft';
  const folded = f.ask('ask-2');
  assert.equal(f.states.stateOf('ask-2'), S.FOLDED);
  f.box.value = '';
  f.box.focus();
  assert.equal(f.key(f.box, 'ArrowDown'), false);
  assert.equal(f.key(f.box, 'Escape'), false);
  assert.deepEqual(folded.answers[0].got, []);
});

test('a request\'s card is still handed Esc itself, and its own answers take the arrows', () => {
  const p = page();
  const r = p.ask('req-1', 'permission');
  p.box.focus();
  assert.equal(p.key(p.box, 'Escape'), true);
  assert.equal(p.doc.activeElement, r.el);
  assert.deepEqual(r.el.got, [['keydown', 'Escape', true]]);
  /* It has no answers of a request's here: Down is the box's. */
  p.box.focus();
  assert.equal(p.key(p.box, 'ArrowDown'), false);
  assert.deepEqual(r.answers[0].got, []);
});

/* The page's handler of Esc, from its first line to the keys after Esc, run on stand-ins, as claude-card-escape.test.js
   runs it, with the card states and a question waiting over the box. */
const HEAD = "document.addEventListener('keydown', (e) => {";
const at = PAGE.indexOf('  /* Esc closes the open box or list, and otherwise declines the request');
const HANDLER = PAGE.slice(at, PAGE.indexOf('\n    /* The agent map covers the page', at));
const BODY = HANDLER.slice(HANDLER.indexOf(HEAD) + HEAD.length);
const NAMES = ['openPermission', 'dockedAsk', 'C', 'infoBox', 'bgEl', 'subMenu', 'ctxBox', 'menu', 'outlineOpen', 'outlineEl', 'head', 'composerSet',
  'CESC', 'NEW_LOOK', 'document', 'P', 'foldedAsks', 'escapeFromDeny', 'mapDetail', 'showDetail', 'closeInfo', 'closeSubMenu', 'closeCtxBox',
  'closeMenu', 'closeOutline', 'stopTurn', 'answer', 'answerAsk', 'CS', 'AGENT', 'LOOK', 'input', 'canFocus', 'selectedInLog', 'mapOn', 'setMapView'];

function escOn(o = {}) {
  const calls = [];
  const inCard = new Set();
  const card = { tagName: 'DIV', contains: (x) => x === card || inCard.has(x) };
  const answerEl = { tagName: 'INPUT' };
  const submit = { tagName: 'BUTTON' };
  inCard.add(answerEl).add(submit);
  const asked = { el: card, askFolded: !!o.folded, sent: false, item: { kind: 'question', requestId: 'ask-1', decision: null } };
  const input = { tagName: 'TEXTAREA' };
  const focus = o.focus === 'box' ? input : o.focus === 'submit' ? submit : o.focus === 'card' ? card : answerEl;
  const rec = (name) => () => { calls.push(name); };
  const env = {
    openPermission: () => null, dockedAsk: () => asked, C, infoBox: { hidden: !o.infoOpen }, bgEl: { open: false }, subMenu: { hidden: true }, ctxBox: { hidden: true },
    menu: null, outlineOpen: false, outlineEl: { hidden: true }, head: { status: o.status || 'running' }, composerSet: { escapeStops: o.stops === undefined ? true : o.stops },
    CESC: null, NEW_LOOK: true, document: { activeElement: focus }, P: { inTextField: (x) => !!x && x.tagName === 'TEXTAREA' }, foldedAsks: [],
    escapeFromDeny: () => false, mapDetail: '', showDetail: rec('showDetail'), closeInfo: rec('closeInfo'), closeSubMenu: rec('closeSubMenu'), closeCtxBox: rec('closeCtxBox'),
    closeMenu: rec('closeMenu'), closeOutline: rec('closeOutline'), stopTurn: rec('stopTurn'), answer: rec('answer'),
    answerAsk: (en, accepting) => calls.push(`answerAsk ${en.item.requestId} ${accepting}`), CS: o.states === undefined ? {} : o.states,
    AGENT: 'Claude Code', LOOK: 'panel', input, canFocus: () => true, selectedInLog: () => false, mapOn: false, setMapView: rec('setMapView'),
  };
  const onKey = new Function(...NAMES, `return (e) => {${BODY}};`)(...NAMES.map((n) => env[n]));
  const ev = { key: 'Escape', ctrlKey: false, metaKey: false, altKey: false, repeat: !!o.repeat, isComposing: false, defaultPrevented: false, prevented: false,
    preventDefault() { this.prevented = true; } };
  onKey(ev);
  return { calls, prevented: ev.prevented };
}

test('Esc with the focus on a Claude Code question\'s card is the card\'s own: it cancels the question rather than stopping the turn', () => {
  for (const focus of ['answer', 'submit', 'card']) {
    const r = escOn({ focus });
    assert.deepEqual([r.calls, r.prevented], [['answerAsk ask-1 false'], true], `the focus on ${focus}`);
  }
  assert.deepEqual(escOn({ stops: false }).calls, ['answerAsk ask-1 false'], 'where Esc does not stop turns, the same');
});

test('Esc elsewhere, on a folded question, held down, or on a page with no card states, does what the page\'s Esc does', () => {
  assert.deepEqual(escOn({ focus: 'box' }).calls, ['stopTurn'], 'the focus in the message box: the turn stopped');
  assert.deepEqual(escOn({ folded: true }).calls, ['stopTurn'], 'a folded question: the turn stopped');
  assert.deepEqual(escOn({ repeat: true }).calls, ['stopTurn'], 'a held key\'s repeat: the page\'s');
  assert.deepEqual(escOn({ states: null }).calls, ['stopTurn'], 'no card states (another agent\'s page)');
  assert.deepEqual(escOn({ infoOpen: true }).calls, ['closeInfo', 'closeSubMenu', 'closeCtxBox'], 'an open box is closed first');
});

test('chat.js gives a question\'s card its own Esc only with the card states, and the states hand a question its keys where it puts the focus', () => {
  assert.match(PAGE, /if \(typeof CS !== 'undefined' && CS && asked && !asked\.askFolded && !e\.repeat && \(act === 'abort' \|\| act === 'cancelAsk'\) && asked\.el\.contains\(document\.activeElement\)\) \{ e\.preventDefault\(\); answerAsk\(asked, false\); return; \}/);
  const STATES = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'claude-card-states.js'), 'utf8');
  assert.match(STATES, /if \(e\.key === 'Escape' && !e\.repeat\) \{ handOn\(e, ask \? askLanding\(firstEntry\) : firstEntry\.el\); return; \}/);
  assert.match(STATES, /if \(ask\) handOn\(e, askLanding\(firstEntry\)\);/);
});
