// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Enter on the buttons of Claude Code's question card in the Claude Code panel's new look, with the card built and
 * filled by the page's own code (media/chat.js create and fill for a question, questionForm, pageQuestions, ccAskCard)
 * and the key then taken by the page's own Enter for the card, as the document's keydown runs it: on a question's
 * header Enter does what a click on the header does, going to that question with the focus on its picked answer, or
 * nothing on the header of the question shown; on the fold button it folds the card, on the cancel button it cancels
 * the question; it sends the answers only from the main button, a picked answer or with nothing on the page focused.
 * A Codex page's card keeps its own Enter.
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
/* The document's keydown, from its Enter for Claude Code's question card up to the number keys after it. */
const ENTER = slice("    /* Enter sends the answer picked on Claude Code's question card", '    if (/^[1-9]$/.test(e.key)');

/* The one element with the focus, as the page's document has it. */
const doc = { activeElement: null, body: null };
const inputsUnder = (node) => { const out = []; const walk = (x) => { for (const c of x.children) { if (c.tagName === 'INPUT') out.push(c); walk(c); } }; walk(node); return out; };
/* Fires `type` on `node` and on each element over it, as an event that bubbles does, until one stops it. */
function bubble(node, type, extra = {}) {
  const ev = { type, target: node, prevented: false, stopped: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false,
    preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, ...extra };
  for (let x = node; x && !ev.stopped; x = x.parent) for (const fn of (x.listeners[type] || []).slice()) fn(ev);
  return ev;
}
/* Whether `node` matches one of the comma-separated `tag`, `tag[type="x"]` and `[attribute]` of `sel`. */
function matchesSimple(node, sel) {
  return sel.split(',').map((s) => s.trim()).some((s) => {
    const m = /^([a-z]*)(?:\[([\w-]+)(?:="([^"]*)")?\])?$/i.exec(s);
    if (!m) return false;
    if (m[1] && node.tagName !== m[1].toUpperCase()) return false;
    if (!m[2]) return !!m[1];
    if (m[2] === 'type') return m[3] === undefined || node.type === m[3];
    return node.getAttribute(m[2]) !== null;
  });
}
function mk(tag, cls, text) {
  const e = fakeEl(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  Object.defineProperty(e, 'parentElement', { get() { return this.parent; } });
  e.appendChild = (k) => { e.append(k); return k; };
  e.insertBefore = (k, ref) => { if (k.parent) k.remove(); const i = ref ? e.children.indexOf(ref) : -1; k.parent = e; if (i < 0) e.children.push(k); else e.children.splice(i, 0, k); return k; };
  e.replaceWith = (n) => { const p = e.parent; if (!p) return; if (n.parent) n.remove(); const i = p.children.indexOf(e); n.parent = p; p.children.splice(i, 1, n); e.parent = null; };
  e.matches = (sel) => matchesSimple(e, sel);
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
  /* A click on a radio button or a box to tick, as a browser takes it: it picks the button, leaving no other of its
     name picked, or ticks the box or clears it, and the input and change events go up from it. */
  e.click = () => {
    if (e.tagName !== 'INPUT') { if (!e.disabled) bubble(e, 'click'); return; }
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
doc.body = mk('body');

/* A page of `agent` holding these parts, with timers that run only when the test says so. */
function page(agent) {
  const timers = new Map();
  let seq = 0;
  const later = (fn, ms) => { seq += 1; timers.set(seq, { fn, ms }); return seq; };
  const cancel = (id) => { timers.delete(id); };
  const posted = [];
  const composer = mk('form', 'composer');
  const dock = mk('div');
  dock.append(composer);
  const nodes = new Map();
  const deps = {
    el: mk, icon: (n) => mk('span', `codicon codicon-${n}`), put: (node, text) => { if (node.textContent !== text) node.textContent = text; },
    AGENT: agent, LOOK: agent === 'Codex' ? 'codex' : 'panel', NEW_LOOK: true, dock, form: composer, nodes, api: { postMessage: (m) => posted.push(m) }, noteAsks: () => {}, P: require('../../media/chat.js'),
    A: { approvalChoices: () => null, selfAnswered: () => '', answeredInput: () => ({}) }, DECISION_WORDS: { answered: 'Answered', cancelled: 'Cancelled' },
    CG: null, PERCH: null, CX: null, stampIn: () => {}, stamp: () => '10:00:00', clock: () => '10:00:05', fromSubagent: () => {}, answerText: () => 'picked', paintSelfAnswer: () => {},
    fillApproval: () => {}, metaRow: () => { const meta = mk('div', 'meta'); const time = mk('span', 'time'); meta.append(time); return { meta, time }; },
    setTimeout: later, clearTimeout: cancel, document: doc, cxCovered: () => false, openPermission: () => null,
    /* The page's log, which Enter treats as nothing on the page focused (log-focus.test.js); never focused here. */
    log: mk('div', 'log'),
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
function documentKeydown(e) {
  if (e.defaultPrevented || e.isComposing) return;
${ENTER}
}
return { create, fill, answerAsk, documentKeydown };`;
  const pg = new Function(...names, body)(...names.map((n) => deps[n]));
  const ask = (item) => {
    const entry = { id: item.id };
    pg.create(entry, item);
    nodes.set(item.id, entry);
    pg.fill(entry, item);
    return entry;
  };
  const runTimers = () => { const due = [...timers.values()]; timers.clear(); for (const t of due) t.fn(); return due.map((t) => t.ms); };
  /* A key pressed with the focus where it is: its keydown goes up from there to the card and on to the document
     unless one stops it; Enter that nothing prevented on a button that can be pressed then presses it, as a browser
     does. */
  const press = (k, extra = {}) => {
    const at = doc.activeElement;
    const ev = { type: 'keydown', key: k, target: at, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, isComposing: false, repeat: false,
      prevented: false, stopped: false, get defaultPrevented() { return this.prevented; },
      preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, ...extra };
    for (let x = at; x && !ev.stopped; x = x.parent) for (const fn of (x.listeners.keydown || []).slice()) fn(ev);
    if (!ev.stopped) pg.documentKeydown(ev);
    if (k === 'Enter' && !ev.prevented && at && at.tagName === 'BUTTON' && !at.disabled) at.click();
    return ev;
  };
  return { ...pg, ask, runTimers, posted, press };
}

const choice = (key, question, header, options) => ({ key, type: 'choice', title: question, description: header, options: options.map((o) => ({ value: o, label: o })), otherKey: `${key}_custom` });
const TWO = { id: 'i2', kind: 'question', requestId: 'req-4e9', summary: 'Tea or coffee? · Red or blue?', fields: [choice('q0', 'Tea or coffee?', 'Drink', ['Tea', 'Coffee']), choice('q1', 'Red or blue?', 'Color', ['Red', 'Blue'])] };
/* The same questions as a Codex page gets them: the header in the title, the question in the description. */
const CODEX_TWO = { ...TWO, id: 'i3', requestId: 'req-4f0', fields: TWO.fields.map((f) => ({ ...f, title: f.description, description: f.title })) };

const fields = (entry) => entry.form.children.filter((c) => c.tagName === 'FIELDSET');
/* The round buttons of question `n`, Other's last. */
const answersOf = (entry, n) => inputsUnder(fields(entry)[n]).filter((i) => i.type === 'radio' || i.type === 'checkbox');
/* The card's buttons: its questions' headers, in order, and its fold and cancel buttons. */
const buttonsOf = (entry) => { const out = []; const walk = (x) => { for (const c of x.children) { if (c.tagName === 'BUTTON') out.push(c); walk(c); } }; walk(entry.el); return out; };
const headers = (entry) => buttonsOf(entry).filter((b) => String(b.className).split(/\s+/).includes('q-tab'));
const named = (entry, cls) => buttonsOf(entry).find((b) => b.className === cls);
/* What the element with the focus is, by name, so that a failed check prints a word rather than the whole card: an
   answer's value, Other, or another element's class. */
const nameOf = (i) => (!i ? null : i.tagName === 'INPUT' ? (i.dataset.other ? 'Other' : i.value) : i.className);
const shownPage = (entry) => fields(entry).map((f) => !f.hidden);
const posts = (p) => p.posted.map((m) => m.action);

/* A card of two questions with Coffee picked on the first, which goes on to the second by itself, and, unless `one`,
   Blue picked on the second. */
function answered(p, item, one = false) {
  const card = p.ask({ ...item });
  answersOf(card, 0)[1].click();
  assert.deepEqual(p.runTimers(), [300], 'picked, the first question goes on to the second 300 ms later');
  if (!one) answersOf(card, 1)[1].click();
  return card;
}

test("Enter on another question's header goes to that question, the focus on its picked answer, and sends nothing", () => {
  const p = page('Claude Code');
  const card = answered(p, TWO);
  assert.deepEqual([shownPage(card), card.submit.disabled, card.hint.textContent], [[false, true], false, 'Enter to submit · Esc to cancel'], 'both answered, the card on Color, ready to send');
  const [drink, color] = headers(card);
  drink.focus();
  const ev = p.press('Enter');
  assert.equal(ev.prevented, false, "the header's own Enter, its click, is left to it");
  assert.deepEqual(shownPage(card), [true, false], 'on Drink');
  assert.equal(nameOf(doc.activeElement), 'Coffee', 'the focus on its picked answer');
  assert.deepEqual([posts(p), !!card.sent], [[], false], 'nothing is sent');
  color.focus();
  p.press('Enter');
  assert.deepEqual([shownPage(card), nameOf(doc.activeElement), posts(p)], [[false, true], 'Blue', []], 'and back on Color, the focus on Blue');
});

test("Enter on the shown question's header changes nothing, also while another question waits for its answer", () => {
  const p = page('Claude Code');
  const card = answered(p, TWO);
  const [, color] = headers(card);
  color.focus();
  p.press('Enter');
  assert.deepEqual([shownPage(card), doc.activeElement === color, posts(p)], [[false, true], true, []], 'on Color with the focus kept on its header');
  const q = page('Claude Code');
  const one = answered(q, TWO, true);
  const [drink] = headers(one);
  drink.click();
  assert.deepEqual([shownPage(one), one.submit.textContent.startsWith('Next question'), one.submit.disabled], [[true, false], true, false], 'on Drink, answered, its main button Next question');
  drink.focus();
  const ev = q.press('Enter');
  assert.equal(ev.prevented, false);
  assert.deepEqual([shownPage(one), doc.activeElement === drink, posts(q)], [[true, false], true, []], 'still on Drink, not gone on to Color as Next question goes');
});

test('Enter on the fold button folds the card and opens it again; on the cancel button it cancels the question', () => {
  const p = page('Claude Code');
  const card = answered(p, TWO);
  const fold = named(card, 'q-card-fold');
  fold.focus();
  assert.equal(p.press('Enter').prevented, false);
  assert.deepEqual([card.askFolded, fold.getAttribute('aria-expanded'), posts(p)], [true, 'false', []], 'folded, nothing sent');
  p.press('Enter');
  assert.deepEqual([card.askFolded, fold.getAttribute('aria-expanded'), posts(p)], [false, 'true', []], 'open again');
  named(card, 'q-card-close').focus();
  p.press('Enter');
  assert.deepEqual(posts(p), ['cancel'], 'the question cancelled, not answered');
});

test('Enter still sends the answers from the main button, from a picked answer and with nothing on the page focused', () => {
  const p = page('Claude Code');
  const card = answered(p, TWO);
  card.submit.focus();
  assert.equal(p.press('Enter').prevented, true, 'the page takes it');
  assert.deepEqual(posts(p), ['accept'], 'sent once, not again by a press of the button');
  assert.deepEqual(p.posted[0].values, { q0: 'Coffee', q0_custom: '', q1: 'Blue', q1_custom: '' });
  const two = answered(p, { ...TWO, id: 'i5', requestId: 'req-4e7' });
  answersOf(two, 1)[1].focus();
  p.press('Enter');
  answered(p, { ...TWO, id: 'i6', requestId: 'req-4e6' });
  doc.activeElement = doc.body;
  p.press('Enter');
  assert.deepEqual(posts(p), ['accept', 'accept', 'accept']);
});

test("on a Codex page, Enter on a question card's button presses that button, a question's header included, as in Codex's card; Enter anywhere else on the card sends what is picked", () => {
  const p = page('Codex');
  const card = p.ask({ ...CODEX_TWO });
  assert.equal(card.ccTabs, false, "the Codex page's card, not the new look's");
  answersOf(card, 0)[1].click();
  p.runTimers();
  answersOf(card, 1)[1].click();
  headers(card)[0].focus();
  assert.equal(p.press('Enter').prevented, false, 'the page leaves that Enter to the header button');
  assert.deepEqual(posts(p), [], 'and nothing is sent');
  card.el.focus();
  assert.equal(p.press('Enter').prevented, true);
  assert.deepEqual(posts(p), ['accept']);
});
