// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A header clicked on Claude Code's question card while the card is folded to its head, with the card built and filled
 * by the page's own code (media/chat.js create and fill for a question, questionForm, pageQuestions, oneQuestionTab,
 * ccAskCard), as on the Claude Code panel's new look: the card opens first; a header that goes to another question then
 * puts the focus on that question's picked answer, else on its first; the header of the question shown opens the card
 * and keeps the focus. The one question's header is a button in the tab order only while the card is folded; clicked
 * then, it opens the card and hands the focus on to the fold button, and clicked on the open card it does nothing.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { fakeEl } = require('./codex-fake-page');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();

/* The page's text from `from` up to `to`, the first `to` after it. */
function slice(from, to, after = 0) {
  const a = PAGE.indexOf(from, after);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(a >= 0 && b > a, `the page has ${from.trim().slice(0, 60)}`);
  return PAGE.slice(a, b);
}
const PARTS = slice('  const askedWords = (f) =>', '\n  /* P.inputText(raw) for a tool row');
const fillAt = PAGE.indexOf('  function fill(entry, item) {');
assert.ok(fillAt > 0, 'the page has fill');
const CREATE_Q = slice("      case 'question': {\n        if (A.approvalChoices(item))", "      case 'compaction': {");
const FILL_Q = slice("      case 'question': {\n        if (entry.approvalCard)", "      case 'compaction': {", fillAt);

/* The one element with the focus, as the page's document has it. */
const doc = { activeElement: null };
const inputsUnder = (node) => { const out = []; const walk = (x) => { for (const c of x.children) { if (c.tagName === 'INPUT') out.push(c); walk(c); } }; walk(node); return out; };
/* Fires `type` on `node` and on each element over it, as an event that bubbles does, until one stops it. */
function bubble(node, type, extra = {}) {
  const ev = { type, target: node, prevented: false, stopped: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false,
    preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, ...extra };
  for (let x = node; x && !ev.stopped; x = x.parent) for (const fn of (x.listeners[type] || []).slice()) fn(ev);
  return ev;
}
function mk(tag, cls, text) {
  const e = fakeEl(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  Object.defineProperty(e, 'parentElement', { get() { return this.parent; } });
  e.appendChild = (k) => { e.append(k); return k; };
  e.insertBefore = (k, ref) => { if (k.parent) k.remove(); const i = ref ? e.children.indexOf(ref) : -1; k.parent = e; if (i < 0) e.children.push(k); else e.children.splice(i, 0, k); return k; };
  e.replaceWith = (n) => { const p = e.parent; if (!p) return; if (n.parent) n.remove(); const i = p.children.indexOf(e); n.parent = p; p.children.splice(i, 1, n); e.parent = null; };
  const base = e.querySelector.bind(e);
  e.querySelector = (sel) => (sel === 'input:checked' ? inputsUnder(e).find((i) => i.checked) || null : base(sel));
  e.querySelectorAll = (sel) => {
    if (sel === 'input') return inputsUnder(e);
    if (/^\.q-option input:not\(:checked\)/.test(sel)) return inputsUnder(e).filter((i) => (i.type === 'radio' || i.type === 'checkbox') && !i.checked && !i.dataset.bool && !/\bq-other\b/.test(i.className));
    const out = [];
    const walk = (x) => { for (const c of x.children) { if (c.className && String(c.className).split(/\s+/).includes(sel.replace(/^\./, ''))) out.push(c); walk(c); } };
    walk(e);
    return out;
  };
  e.focus = () => { doc.activeElement = e; };
  /* A click as a browser takes it: a button clicked takes the focus first; a radio button is picked, leaving no other
     of its name picked, and the input and change events go up from it. */
  e.click = () => {
    if (e.tagName === 'BUTTON') doc.activeElement = e;
    if (e.tagName !== 'INPUT') { bubble(e, 'click'); return; }
    if (e.type === 'radio') {
      let top = e;
      while (top.parent) top = top.parent;
      for (const i of inputsUnder(top)) if (i.type === 'radio' && i.name === e.name) i.checked = false;
      e.checked = true;
    } else if (e.type === 'checkbox') e.checked = !e.checked;
    bubble(e, 'input');
    bubble(e, 'change');
  };
  return e;
}

/* A page of `agent` holding these parts, with timers that run only when the test says so. */
function page(agent) {
  const timers = new Map();
  let seq = 0;
  const later = (fn, ms) => { seq += 1; timers.set(seq, { fn, ms }); return seq; };
  const cancel = (id) => { timers.delete(id); };
  const composer = mk('form', 'composer');
  const dock = mk('div');
  dock.append(composer);
  const nodes = new Map();
  const deps = {
    el: mk, icon: (n) => mk('span', `codicon codicon-${n}`), put: (node, text) => { if (node.textContent !== text) node.textContent = text; },
    AGENT: agent, LOOK: agent === 'Codex' ? 'codex' : 'panel', NEW_LOOK: true, dock, form: composer, nodes, api: { postMessage: () => {} }, noteAsks: () => {},
    A: { approvalChoices: () => null, selfAnswered: () => '', answeredInput: () => ({}) }, DECISION_WORDS: { answered: 'Answered', cancelled: 'Cancelled' },
    CG: null, PERCH: null, CX: null, stampIn: () => {}, stamp: () => '10:00:00', clock: () => '10:00:05', fromSubagent: () => {}, answerText: () => 'picked', paintSelfAnswer: () => {},
    fillApproval: () => {}, metaRow: () => { const meta = mk('div', 'meta'); const time = mk('span', 'time'); meta.append(time); return { meta, time }; },
    setTimeout: later, clearTimeout: cancel, document: doc,
  };
  /* hook() as the page has it: on a Codex page the hooks of codex-chat.js. */
  deps.hook = pageHook(deps);
  const names = Object.keys(deps);
  const body = `${PARTS}
function create(entry, item) { switch (item.kind) {
${CREATE_Q}
} }
function fill(entry, item) { const prev = entry.item; entry.item = item; switch (item.kind) {
${FILL_Q}
} }
return { create, fill };`;
  const pg = new Function(...names, body)(...names.map((n) => deps[n]));
  const ask = (item) => {
    const entry = { id: item.id };
    pg.create(entry, item);
    nodes.set(item.id, entry);
    pg.fill(entry, item);
    return entry;
  };
  const runTimers = () => { const due = [...timers.values()]; timers.clear(); for (const t of due) t.fn(); return due.map((t) => t.ms); };
  return { ask, runTimers };
}

const choice = (key, question, header, options) => ({ key, type: 'choice', title: question, description: header, options: options.map((o) => ({ value: o, label: o })), otherKey: `${key}_custom` });
const ONE = { id: 'i1', kind: 'question', requestId: 'req-3f1', fields: [choice('q0', 'Which size?', 'Size', ['Small', 'Large'])] };
const TWO = { id: 'i2', kind: 'question', requestId: 'req-3f2', summary: 'Which drink? · Which colour?', fields: [choice('q0', 'Which drink?', 'Drink', ['Tea', 'Coffee']), choice('q1', 'Which colour?', 'Color', ['Red', 'Blue'])] };

const fields = (entry) => entry.form.children.filter((c) => c.tagName === 'FIELDSET');
const answersOf = (entry, n) => inputsUnder(fields(entry)[n]).filter((i) => i.type === 'radio' || i.type === 'checkbox');
const shownPage = (entry) => fields(entry).map((f) => !f.hidden);
const foldOf = (entry) => entry.askHead.children.find((c) => c.className === 'q-card-fold');
const headersOf = (entry) => entry.askHead.children.find((c) => /\bq-tabs\b/.test(c.className)).children;
/* The element with the focus, by name: an answer's value, a header's words, or another element's class. */
const nameOf = (i) => (!i ? null : i.tagName === 'INPUT' ? i.value : /\bq-tab\b/.test(i.className) ? i.textContent : i.className);
/* Whether the card is folded, as its class, its fold button and its state say it: all three agree or this throws. */
function folded(entry) {
  const on = entry.el.classList.contains('q-folded');
  assert.equal(foldOf(entry).getAttribute('aria-expanded'), on ? 'false' : 'true', 'the fold button says what the card shows');
  assert.equal(!!entry.askFolded, on, 'the card\'s state is what its class shows');
  return on;
}
/* The card folded with its fold button, the focus then left on that button. */
function fold(entry) {
  foldOf(entry).click();
  assert.equal(folded(entry), true, 'the fold button folds the card');
}

test('a click on another question\'s header on the folded card opens it, the focus on that question\'s first answer', () => {
  const card = page('Claude Code').ask({ ...TWO });
  const [drink, color] = headersOf(card);
  fold(card);
  color.click();
  assert.equal(folded(card), false, 'the card is open again');
  assert.deepEqual(shownPage(card), [false, true], 'on the second question');
  assert.equal(nameOf(doc.activeElement), 'Red', 'its first answer has the focus, nothing being picked');
  fold(card);
  drink.click();
  assert.equal(folded(card), false);
  assert.deepEqual(shownPage(card), [true, false]);
  assert.equal(nameOf(doc.activeElement), 'Tea');
});

test('on the folded card the other question\'s picked answer takes the focus over its first', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...TWO });
  const [drink, color] = headersOf(card);
  answersOf(card, 0)[1].click();
  assert.deepEqual(p.runTimers(), [300], 'Coffee picked, the card goes on to the second question');
  assert.deepEqual(shownPage(card), [false, true]);
  answersOf(card, 1)[1].click();
  fold(card);
  drink.click();
  assert.equal(folded(card), false);
  assert.equal(nameOf(doc.activeElement), 'Coffee');
  fold(card);
  color.click();
  assert.equal(folded(card), false);
  assert.equal(nameOf(doc.activeElement), 'Blue');
});

test('the header of the question shown opens the folded card and keeps the focus', () => {
  const card = page('Claude Code').ask({ ...TWO });
  const [drink, color] = headersOf(card);
  fold(card);
  drink.click();
  assert.equal(folded(card), false, 'open again');
  assert.deepEqual(shownPage(card), [true, false], 'on the same question');
  assert.equal(nameOf(doc.activeElement), 'Drink', 'the header keeps the focus');
  color.click();
  fold(card);
  color.click();
  assert.equal(folded(card), false);
  assert.deepEqual(shownPage(card), [false, true]);
  assert.equal(nameOf(doc.activeElement), 'Color');
});

test('on the open card a header click does not fold it', () => {
  const card = page('Claude Code').ask({ ...TWO });
  const [drink, color] = headersOf(card);
  color.click();
  drink.click();
  assert.equal(folded(card), false);
  assert.deepEqual(shownPage(card), [true, false]);
});

test('one question: its header is a button the keys reach only while the card is folded', () => {
  const card = page('Claude Code').ask({ ...ONE });
  const [size] = headersOf(card);
  assert.deepEqual([size.tagName, size.type, size.className, size.textContent], ['BUTTON', 'button', 'q-tab q-tab-one', 'Size']);
  assert.equal(size.tabIndex, -1, 'not in the tab order on the open card');
  fold(card);
  assert.equal(size.tabIndex, 0, 'in it while folded');
  foldOf(card).click();
  assert.equal(folded(card), false);
  assert.equal(size.tabIndex, -1, 'out of it again once the fold button opens the card');
});

test('one question: its header clicked on the folded card opens it and hands the focus on to the fold button', () => {
  const card = page('Claude Code').ask({ ...ONE });
  const [size] = headersOf(card);
  fold(card);
  doc.activeElement = null;
  size.click();
  assert.equal(folded(card), false, 'open again');
  assert.equal(size.tabIndex, -1);
  assert.equal(doc.activeElement, foldOf(card), 'the fold button has the focus');
  size.click();
  assert.equal(folded(card), false, 'clicked on the open card it does not fold it');
  assert.equal(nameOf(doc.activeElement), 'Size', 'nor moves the focus on');
});

test('the one question\'s header shows it can be clicked only while the card is folded', () => {
  const rule = (sel) => {
    const at = CSS.indexOf(`${sel} {\n`);
    assert.ok(at >= 0, `chat.css has ${sel}`);
    return CSS.slice(at, CSS.indexOf('}', at));
  };
  assert.match(rule('.question.cc-ask.cc-tabs .q-tab.q-tab-one'), /cursor: default;/);
  assert.match(rule('.question.cc-ask.cc-tabs.q-folded .q-tab.q-tab-one'), /cursor: pointer;/);
});

test('a Codex page keeps its headers in the form, which the fold hides with the question', () => {
  const card = page('Codex').ask({ ...TWO, fields: TWO.fields.map((f) => ({ ...f, title: f.description, description: f.title })) });
  const tabs = card.form.children.find((c) => /\bq-tabs\b/.test(c.className));
  assert.ok(tabs, 'the headers are in the form');
  assert.equal(card.askHead.children.some((c) => /\bq-tabs\b/.test(c.className)), false, 'not in the head');
  fold(card);
  foldOf(card).click();
  assert.equal(folded(card), false);
});
