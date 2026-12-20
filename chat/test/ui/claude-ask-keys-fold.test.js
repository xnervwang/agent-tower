// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's question card in the Claude Code panel's new look, with the card built and filled by the page's own
 * code (media/chat.js create and fill for a question, questionForm, pageQuestions, ccAskCard), as the panel's card
 * takes these:
 * - Enter on an answer of several picked sends the answers as they are; on one a pick has just unticked, while its
 *   question is still answered, it is the card's too rather than ticking it again; Ctrl with Enter unticks, Shift with
 *   Enter is Enter.
 * - Left and Right turn the questions whatever key is held with them, and none while the card is folded.
 * - After a pick, the 300 ms before the card goes on stay with the first pick: another pick does not start them again,
 *   a header shown meanwhile does not end them and the card goes on from the question picked, Next question ends
 *   them; Next question cannot be pressed in them when the question had no answer before the pick.
 * - Folded with a pointer from the card, the focus goes on to the message box; from a key it stays on the fold button;
 *   either way a screen reader hears that the message box is back. A letter typed on the folded card goes to the box.
 * - Folded, the card has no cancel button and says it waits for the answer (media/claude-folded-ask.css).
 * A Codex page's card keeps its ways.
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
const FOLDED = fs.readFileSync(path.join(ROOT, 'media', 'claude-folded-ask.css'), 'utf8');

function slice(from, to, after = 0) {
  const a = PAGE.indexOf(from, after);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(a >= 0 && b > a, `the page has ${from.trim().slice(0, 60)}`);
  return PAGE.slice(a, b);
}
const PARTS = slice('  const askedWords = (f) =>', '\n  /* P.inputText(raw) for a tool row');
const fillAt = PAGE.indexOf('  function fill(entry, item) {');
const CREATE_Q = slice("      case 'question': {\n        if (A.approvalChoices(item))", "      case 'compaction': {");
const FILL_Q = slice("      case 'question': {\n        if (entry.approvalCard)", "      case 'compaction': {", fillAt);

/* The page's document: the element with the focus, and the message box. */
const box = fakeEl('textarea');
box.id = 'input';
const doc = { activeElement: null, getElementById: (id) => (id === 'input' ? box : null) };
box.focus = () => { doc.activeElement = box; };
const inputsUnder = (node) => { const out = []; const walk = (x) => { for (const c of x.children) { if (c.tagName === 'INPUT') out.push(c); walk(c); } }; walk(node); return out; };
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
  e.setAttribute = (k, v) => { e.attrs[k] = String(v); };
  e.getAttribute = (k) => (k in e.attrs ? e.attrs[k] : null);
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
  e.click = (extra = {}) => {
    if (e.tagName !== 'INPUT') { bubble(e, 'click', extra); return; }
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

/* A page of `agent` holding these parts, with timers that run only when the test says so and what it says to a screen
   reader. */
function page(agent) {
  const timers = new Map();
  let seq = 0;
  const later = (fn, ms) => { seq += 1; timers.set(seq, { fn, ms }); return seq; };
  const cancel = (id) => { timers.delete(id); };
  const posted = [];
  const said = [];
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
    setTimeout: later, clearTimeout: cancel, document: doc, cxCovered: () => false, sayToReader: (w) => said.push(w),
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
return { create, fill, answerAsk };`;
  const pg = new Function(...names, body)(...names.map((n) => deps[n]));
  const ask = (item) => {
    const entry = { id: item.id };
    pg.create(entry, item);
    nodes.set(item.id, entry);
    pg.fill(entry, item);
    return entry;
  };
  const runTimers = () => { const due = [...timers.values()]; timers.clear(); for (const t of due) t.fn(); return due.map((t) => t.ms); };
  return { ...pg, ask, runTimers, posted, said, timers };
}

const choice = (key, question, header, options, type = 'choice') => ({ key, type, title: question, description: header, options: options.map((o) => ({ value: o, label: o })), otherKey: `${key}_custom` });
const TWO = { id: 'k2', kind: 'question', requestId: 'req-9d2', summary: 'Tea or coffee? · Red or blue?', fields: [choice('q0', 'Tea or coffee?', 'Drink', ['Tea', 'Coffee']), choice('q1', 'Red or blue?', 'Color', ['Red', 'Blue'])] };
const THREE = { id: 'k3', kind: 'question', requestId: 'req-9d3', summary: 'Three', fields: [choice('q0', 'Tea or coffee?', 'Drink', ['Tea', 'Coffee']),
  choice('q1', 'Big or small?', 'Size', ['Big', 'Small']), choice('q2', 'Red or blue?', 'Color', ['Red', 'Blue'])] };
const MANY = { id: 'k4', kind: 'question', requestId: 'req-9d4', fields: [choice('q0', 'Which sides?', 'Sides', ['Fries', 'Salad', 'Bread'], 'multi')] };
const codexOf = (item) => ({ ...item, fields: item.fields.map((f) => ({ ...f, title: f.description, description: f.title })) });

const fields = (entry) => entry.form.children.filter((c) => c.tagName === 'FIELDSET');
const answersOf = (entry, n) => inputsUnder(fields(entry)[n]).filter((i) => i.type === 'radio' || i.type === 'checkbox');
const answer = (entry, n, v) => answersOf(entry, n).find((i) => i.value === v);
const picked = (entry) => inputsUnder(entry.form).filter((i) => i.checked).map((i) => i.value);
const shown = (entry) => fields(entry).findIndex((f) => !f.hidden);
const marked = (entry) => fields(entry).flatMap((f) => f.children.filter((r) => r.classList.contains('q-confirming')).map((r) => inputsUnder(r)[0].value || 'Other'));
const key = (k, extra) => bubble(doc.activeElement, 'keydown', { key: k, ...extra });
const headOf = (entry, cls) => entry.askHead.children.find((c) => c.className === cls);
const tabsOf = (entry) => entry.askHead.children.find((c) => /\bq-tabs\b/.test(c.className)).children;

test('Enter on an answer of several picked is the card\'s: the answers are sent as they are, the answer still ticked', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...MANY });
  answer(card, 0, 'Fries').click();
  answer(card, 0, 'Salad').click();
  answer(card, 0, 'Salad').focus();
  const enter = key('Enter');
  assert.deepEqual([enter.prevented, enter.stopped], [false, false], 'left to the page, which sends the answers');
  assert.deepEqual(picked(card), ['Fries', 'Salad'], 'Salad is not unticked');
});

test('Enter on the answer a pick just unticked, its question still answered, goes to the card rather than ticking it', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...MANY });
  answer(card, 0, 'Fries').click();
  answer(card, 0, 'Salad').click();
  answer(card, 0, 'Salad').click();
  answer(card, 0, 'Salad').focus();
  const enter = key('Enter');
  assert.deepEqual([enter.prevented, enter.stopped, picked(card)], [false, false, ['Fries']], 'sent as it is: Fries alone');
  bubble(answer(card, 0, 'Salad'), 'focusout');
  const again = key('Enter');
  assert.deepEqual([again.prevented, picked(card)], [true, ['Fries', 'Salad']], 'once the focus has left it, Enter ticks it');
});

test('Enter on an answer unticked with nothing else ticked ticks it again', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...MANY });
  answer(card, 0, 'Fries').click();
  answer(card, 0, 'Fries').click();
  answer(card, 0, 'Fries').focus();
  assert.equal(key('Enter').prevented, true);
  assert.deepEqual(picked(card), ['Fries']);
});

test('Ctrl with Enter on an answer of several picked unticks it and sends nothing; Shift with Enter sends', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...MANY });
  answer(card, 0, 'Fries').click();
  answer(card, 0, 'Salad').click();
  answer(card, 0, 'Salad').focus();
  assert.equal(key('Enter', { ctrlKey: true }).prevented, true);
  assert.deepEqual([picked(card), p.posted.length], [['Fries'], 0]);
  answer(card, 0, 'Fries').focus();
  const shift = key('Enter', { shiftKey: true });
  assert.equal(shift.prevented, true);
  assert.equal(p.posted.length, 1, 'sent');
  assert.deepEqual(p.posted[0].values.q0, ['Fries']);
});

test('Left and Right turn the questions with Shift, Ctrl or Alt held too', () => {
  for (const held of [{ shiftKey: true }, { ctrlKey: true }, { altKey: true }]) {
    const p = page('Claude Code');
    const card = p.ask({ ...TWO });
    answer(card, 0, 'Tea').focus();
    const right = key('ArrowRight', held);
    assert.deepEqual([shown(card), right.prevented, picked(card)], [1, true, []], JSON.stringify(held));
    answer(card, 1, 'Red').focus();
    key('ArrowLeft', held);
    assert.equal(shown(card), 0, `back, ${JSON.stringify(held)}`);
  }
});

test('Left and Right turn no question while the card is folded', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...TWO });
  headOf(card, 'q-card-fold').click();
  assert.equal(card.askFolded, true);
  tabsOf(card)[0].focus();
  for (const k of ['ArrowRight', 'ArrowLeft']) {
    const ev = key(k);
    assert.deepEqual([shown(card), ev.prevented], [0, false], k);
  }
  key('ArrowRight', { shiftKey: true });
  assert.equal(shown(card), 0, 'nor with Shift');
});

test("a Codex page's card turns its questions only with no key held", () => {
  const p = page('Codex');
  const card = p.ask(codexOf(TWO));
  answer(card, 0, 'Tea').focus();
  key('ArrowRight', { shiftKey: true });
  assert.equal(shown(card), 0);
  key('ArrowRight');
  assert.equal(shown(card), 1);
});

test('a second pick in the 300 ms is the answer, but the wait and its mark stay with the first', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...THREE });
  answer(card, 0, 'Tea').click();
  answer(card, 0, 'Coffee').click();
  assert.deepEqual([picked(card), marked(card)], [['Coffee'], ['Tea']]);
  assert.deepEqual(p.runTimers(), [300], 'one wait, not started again');
  assert.deepEqual([shown(card), marked(card)], [1, []]);
});

test('a header shown in the 300 ms keeps the wait, which goes on from the question picked to the one after it', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...THREE });
  answer(card, 0, 'Tea').click();
  tabsOf(card)[2].click();
  assert.equal(shown(card), 2, 'the header\'s question first');
  assert.equal(doc.activeElement, answer(card, 2, 'Red'), 'the focus on its answer');
  bubble(doc.activeElement, 'focusin');
  assert.deepEqual(p.runTimers(), [300]);
  assert.equal(shown(card), 1, 'then the one after the question picked');
  assert.equal(doc.activeElement, answer(card, 1, 'Big'), 'the focus on its first answer');
});

test('Left and Right in the 300 ms keep the wait too; Next question ends it', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...THREE });
  answer(card, 0, 'Tea').focus();
  answer(card, 0, 'Tea').click();
  key('ArrowRight');
  key('ArrowRight');
  assert.equal(shown(card), 2);
  assert.deepEqual(p.runTimers(), [300]);
  assert.equal(shown(card), 1, 'gone on from the question picked');
  tabsOf(card)[0].click();
  answer(card, 0, 'Coffee').click();
  assert.deepEqual([marked(card), p.timers.size], [['Coffee'], 1], 'a pick that changes the answer waits too');
  p.answerAsk(card, true);
  assert.deepEqual([shown(card), marked(card), p.timers.size], [1, [], 0], 'Next question shows the unanswered Size, the wait ended');
});

test('Next question cannot be pressed in the 300 ms after a pick that answered the question, and can after one that changed it', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...THREE });
  answer(card, 0, 'Tea').click();
  assert.deepEqual([card.submit.textContent.startsWith('Next question'), card.submit.disabled], [true, true], 'freshly answered');
  p.answerAsk(card, true);
  assert.equal(shown(card), 0, 'a press does nothing');
  p.runTimers();
  assert.deepEqual([shown(card), card.submit.disabled], [1, true], 'gone on; Size not answered yet');
  tabsOf(card)[0].click();
  assert.equal(card.submit.disabled, false, 'Drink answered');
  answer(card, 0, 'Coffee').click();
  assert.equal(card.submit.disabled, false, 'a pick that changes an answer leaves it to be pressed');
  p.answerAsk(card, true);
  assert.equal(shown(card), 1, 'and it goes on at once');
});

test("a Codex page's card starts its wait again on a second pick and ends it on another question shown", () => {
  const p = page('Codex');
  const card = p.ask(codexOf(THREE));
  answer(card, 0, 'Tea').click();
  answer(card, 0, 'Coffee').click();
  assert.deepEqual(p.runTimers(), [300]);
  assert.equal(shown(card), 1);
  answer(card, 1, 'Big').click();
  answer(card, 1, 'Big').focus();
  key('ArrowRight');
  assert.equal(shown(card), 2);
  assert.deepEqual(p.runTimers(), [], 'ended by Right');
});

test('folded with a pointer from the card, the focus goes on to the message box; from a key it stays', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...TWO });
  const fold = headOf(card, 'q-card-fold');
  fold.focus();
  fold.click();
  p.runTimers();
  assert.deepEqual([card.askFolded, doc.activeElement === fold], [true, true], 'a key\'s press: on the fold button');
  assert.deepEqual(p.said, ['Waiting for your answer. The message box is back.']);
  fold.click();
  assert.equal(card.askFolded, false);
  bubble(fold, 'pointerdown', { pressure: 0.5, pointerType: 'mouse' });
  fold.click({ pointerType: 'mouse' });
  assert.equal(doc.activeElement, fold, 'not at once');
  p.runTimers();
  assert.deepEqual([card.askFolded, doc.activeElement === box], [true, true], 'a pointer\'s press: on the message box');
  assert.equal(p.said.length, 2);
});

test('a click that the pointer did not press (no pressure, a mouse) folds the card and leaves the focus', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...TWO });
  const fold = headOf(card, 'q-card-fold');
  fold.focus();
  bubble(fold, 'pointerdown', { pressure: 0, pointerType: 'mouse' });
  fold.click({ pointerType: 'mouse' });
  p.runTimers();
  assert.equal(doc.activeElement, fold);
});

test('folding a card the focus is not in hands no focus on and says nothing', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...TWO });
  const fold = headOf(card, 'q-card-fold');
  box.focus();
  bubble(fold, 'pointerdown', { pressure: 0.5, pointerType: 'mouse' });
  fold.click({ pointerType: 'mouse' });
  p.runTimers();
  assert.deepEqual([card.askFolded, doc.activeElement === box, p.said], [true, true, []]);
});

test('a letter typed on the folded card goes to the message box; a digit and Space do not', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...TWO });
  headOf(card, 'q-card-fold').click();
  for (const k of ['1', ' ', 'Enter']) { tabsOf(card)[0].focus(); key(k); assert.equal(doc.activeElement, tabsOf(card)[0], JSON.stringify(k)); }
  tabsOf(card)[0].focus();
  const a = key('a');
  assert.deepEqual([doc.activeElement === box, a.prevented], [true, false], 'the letter itself is left to go into the box');
});

test('the folded card says it waits between its headers and its fold button, a part a screen reader does not read', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...TWO });
  const parts = card.askHead.children.map((c) => c.className);
  const wait = parts.indexOf('q-card-wait');
  assert.ok(wait > parts.findIndex((c) => /\bq-tabs\b/.test(c)) && wait === parts.indexOf('q-card-fold') - 1, parts.join(' '));
  assert.equal(headOf(card, 'q-card-wait').getAttribute('aria-hidden'), 'true');
  const codex = page('Codex').ask(codexOf(TWO));
  assert.equal(codex.askHead.children.some((c) => c.className === 'q-card-wait'), false, 'not on a Codex page');
  const rule = (sel) => { const at = FOLDED.indexOf(`${sel} {\n`); assert.ok(at >= 0, sel); return FOLDED.slice(at, FOLDED.indexOf('}', at)); };
  const on = 'body[data-agent="Claude Code"] .question.cc-ask.cc-tabs';
  assert.match(rule(`${on} .q-card-wait`), /display: none;/, 'open, nothing there');
  assert.match(rule(`${on}.q-folded .q-card-close`), /display: none;/, 'folded, no cancel button');
  assert.match(rule(`${on}.q-folded .q-card-wait`), /flex-wrap: wrap;[\s\S]*height: 1lh;[\s\S]*overflow: hidden;[\s\S]*color: var\(--at-ink-quiet\);[\s\S]*font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* 12 \/ 13\);/);
  assert.match(rule(`${on}.q-folded .q-card-wait::after`), /content: 'Waiting for your answer\\2026' \/ '';[\s\S]*white-space: nowrap;/);
});
