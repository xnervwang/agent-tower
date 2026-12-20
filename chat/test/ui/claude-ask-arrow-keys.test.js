// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The arrow keys on Claude Code's question card in the Claude Code panel's new look, with the card built and filled by
 * the page's own code (media/chat.js create and fill for a question, questionForm, pageQuestions, ccAskCard): Up and
 * Down move the focus between the answers of the question shown, round from the last to the first, and pick nothing,
 * so no question goes on to the next; Enter on an answer not picked picks it; Left and Right never pick, where there is
 * no question to go to either. Not in Other's box, not while the card is folded, and a Codex page's card keeps its ways.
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
const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');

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
  /* A click on a radio button or a box to tick, as a browser takes it: it picks the button, leaving no other of its
     name picked, or ticks the box or clears it, and the input and change events go up from it. */
  e.click = () => {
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
    setTimeout: later, clearTimeout: cancel, document: doc, cxCovered: () => false,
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
  return { ...pg, ask, runTimers, posted };
}

const choice = (key, question, header, options, type = 'choice') => ({ key, type, title: question, description: header, options: options.map((o) => ({ value: o, label: o })), otherKey: `${key}_custom` });
const ONE = { id: 'i1', kind: 'question', requestId: 'req-7c1', fields: [choice('q0', 'Tea or coffee?', 'Drink', ['Tea', 'Coffee'])] };
const TWO = { id: 'i2', kind: 'question', requestId: 'req-7c2', summary: 'Tea or coffee? · Red or blue?', fields: [choice('q0', 'Tea or coffee?', 'Drink', ['Tea', 'Coffee']), choice('q1', 'Red or blue?', 'Color', ['Red', 'Blue'])] };
const MANY = { id: 'i3', kind: 'question', requestId: 'req-7c3', fields: [choice('q0', 'Which sides?', 'Sides', ['Fries', 'Salad'], 'multi')] };

const fields = (entry) => entry.form.children.filter((c) => c.tagName === 'FIELDSET');
/* The round buttons (or boxes) of question `n`, Other's last; and the name of each, '' for Other. */
const answersOf = (entry, n) => inputsUnder(fields(entry)[n]).filter((i) => i.type === 'radio' || i.type === 'checkbox');
/* What the element with the focus is, by name, so that a failed check prints a word rather than the whole card: an
   answer's value, Other for Other's round button, Other's box, or another element's class. */
const nameOf = (i) => (!i ? null : i.tagName !== 'INPUT' ? i.className : i.dataset.other ? 'Other' : i.type === 'text' ? "Other's box" : i.value);
const picked = (entry) => inputsUnder(entry.form).filter((i) => i.checked).map((i) => i.value);
const shownPage = (entry) => fields(entry).map((f) => !f.hidden);
const key = (k, extra) => bubble(doc.activeElement, 'keydown', { key: k, ...extra });

test('Up and Down move the focus between the answers, round from the last to the first, and pick nothing', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...ONE });
  const [tea, coffee, other] = answersOf(card, 0);
  assert.equal(other.dataset.other, 'q0_custom', 'Other is the last of them');
  tea.focus();
  const down = key('ArrowDown');
  assert.equal(nameOf(doc.activeElement), nameOf(coffee), 'down a row');
  assert.deepEqual([down.prevented, down.stopped], [true, true], "the round button's own key is not taken, nor is the key passed on");
  key('ArrowDown');
  assert.equal(nameOf(doc.activeElement), nameOf(other), 'to Other');
  key('ArrowDown');
  assert.equal(nameOf(doc.activeElement), nameOf(tea), 'round from the last to the first');
  key('ArrowUp');
  assert.equal(nameOf(doc.activeElement), nameOf(other), 'and from the first up to the last');
  key('ArrowUp');
  assert.equal(nameOf(doc.activeElement), 'Coffee');
  assert.deepEqual(picked(card), [], 'nothing is picked');
  assert.deepEqual([card.submit.disabled, card.hint.textContent, p.posted.length], [true, 'Esc to cancel', 0], 'and nothing can be sent');
});

test('from the row of headers and buttons over the answers, Down goes to the first answer and Up to the last', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...TWO });
  const fold = card.askHead.children.find((c) => c.className === 'q-card-fold');
  fold.focus();
  key('ArrowDown');
  assert.equal(nameOf(doc.activeElement), 'Tea');
  fold.focus();
  key('ArrowUp');
  assert.equal(nameOf(doc.activeElement), 'Other', 'Other, the last');
  assert.deepEqual(picked(card), []);
});

test('Enter picks the answer with the focus when it is not picked; on the one picked it is left to the card', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...ONE });
  const [tea, coffee] = answersOf(card, 0);
  tea.focus();
  key('ArrowDown');
  const enter = key('Enter');
  assert.deepEqual([enter.prevented, enter.stopped], [true, true], 'not also sent');
  assert.deepEqual(picked(card), ['Coffee']);
  assert.equal(nameOf(doc.activeElement), nameOf(coffee), 'the focus stays on it');
  assert.deepEqual([card.submit.disabled, card.hint.textContent, p.posted.length], [false, 'Enter to submit · Esc to cancel', 0]);
  const again = key('Enter');
  assert.deepEqual([again.prevented, again.stopped], [false, false], 'the page then takes Enter, as the card says, and sends it');
  const space = key(' ');
  assert.equal(space.prevented, false, "Space is the round button's own");
  key('ArrowUp');
  key('Enter');
  assert.deepEqual(picked(card), ['Tea'], 'another one picked in its place');
});

test('on several questions Up and Down stay on the one shown, which goes on to the next only once Enter picks', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...TWO });
  answersOf(card, 0)[0].focus();
  key('ArrowDown');
  key('ArrowDown');
  key('ArrowDown');
  assert.equal(nameOf(doc.activeElement), 'Tea', 'round on the first question');
  assert.deepEqual(p.runTimers(), [], 'nothing waits to go on');
  assert.deepEqual([shownPage(card), picked(card), card.submit.disabled], [[true, false], [], true], 'still on Drink, nothing picked');
  key('ArrowDown');
  key('Enter');
  assert.deepEqual(picked(card), ['Coffee']);
  assert.deepEqual(p.runTimers(), [300], 'picked, it goes on 300 ms later');
  assert.deepEqual(shownPage(card), [false, true]);
  answersOf(card, 1)[1].focus();
  key('ArrowDown');
  assert.equal(nameOf(doc.activeElement), 'Other', 'on Color, its own answers');
  assert.equal(answersOf(card, 1).indexOf(doc.activeElement), 2, 'the second question\'s Other');
});

test('Left and Right never pick: where there is no question to go to they do nothing, else they go to it', () => {
  const p = page('Claude Code');
  const one = p.ask({ ...ONE });
  answersOf(one, 0)[0].focus();
  for (const k of ['ArrowLeft', 'ArrowRight']) {
    const ev = key(k);
    assert.equal(ev.prevented, true, `${k}: the round button's own key, which picks the one beside it, is not taken`);
  }
  assert.deepEqual(picked(one), []);
  const two = p.ask({ ...TWO });
  answersOf(two, 0)[1].focus();
  assert.equal(key('ArrowLeft').prevented, true, 'before the first question');
  assert.deepEqual([shownPage(two), picked(two)], [[true, false], []]);
  key('ArrowRight');
  assert.deepEqual([shownPage(two), picked(two)], [[false, true], []], 'on to Color, nothing picked');
  answersOf(two, 1)[0].focus();
  assert.equal(key('ArrowRight').prevented, true, 'after the last');
  assert.deepEqual([shownPage(two), picked(two)], [[false, true], []]);
});

test('answers that can be ticked together go the same way, Enter ticking the one with the focus', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...MANY });
  const [fries, salad] = answersOf(card, 0);
  fries.focus();
  key('ArrowDown');
  assert.equal(nameOf(doc.activeElement), nameOf(salad));
  key('Enter');
  key('ArrowUp');
  key('Enter');
  assert.deepEqual(picked(card), ['Fries', 'Salad']);
});

test("Other's box keeps its keys, a folded card takes none, and Ctrl+Alt with Up or Down is left alone", () => {
  const p = page('Claude Code');
  const card = p.ask({ ...ONE });
  const box = inputsUnder(fields(card)[0]).find((i) => /\bq-other\b/.test(i.className));
  box.focus();
  for (const k of ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'Enter']) assert.equal(key(k).prevented, false, `${k} in the box`);
  assert.equal(nameOf(doc.activeElement), nameOf(box));
  const fold = card.askHead.children.find((c) => c.className === 'q-card-fold');
  fold.click();
  assert.equal(card.askFolded, true);
  fold.focus();
  assert.equal(key('ArrowDown').prevented, false, 'folded');
  assert.equal(nameOf(doc.activeElement), nameOf(fold));
  fold.click();
  answersOf(card, 0)[0].focus();
  assert.equal(key('ArrowDown', { ctrlKey: true, altKey: true }).prevented, false);
  assert.equal(nameOf(doc.activeElement), 'Tea');
});

test("on a Codex page the question card handles arrow keys like Codex's card, not like the Claude Code panel", () => {
  const p = page('Codex');
  const card = p.ask({ ...ONE, fields: ONE.fields.map((f) => ({ ...f, title: f.description, description: f.title })) });
  answersOf(card, 0)[0].focus();
  assert.equal(key('ArrowDown').prevented, true, 'Down picks the next answer (codex-chat.js cxCardKey)');
  assert.deepEqual([nameOf(doc.activeElement), answersOf(card, 0)[1].checked], ['Coffee', true], 'and the focus goes along');
  assert.equal(key('ArrowLeft').prevented, false, 'one question: Left is not the card\'s');
  assert.equal(key('Enter').prevented, false, 'Enter is left alone');
});

test('the answer the keys moved the focus to is ringed in the accent, one clicked in the quiet ink', () => {
  const rule = (sel) => {
    const at = LOOK.indexOf(`${sel} {\n`);
    assert.ok(at >= 0, `claude-look.css has ${sel}`);
    return LOOK.slice(at, LOOK.indexOf('}', at));
  };
  const on = 'body[data-look="panel"] .question.cc-ask.cc-tabs:not(.settled) .q-field .q-option';
  assert.match(rule(`${on}:has(> input:not(.q-other):focus)`), /outline: 1px solid var\(--cc-quiet\);\n\s*outline-offset: -1px;/);
  assert.match(rule(`${on}:has(> input:not(.q-other):focus-visible)`), /outline-color: var\(--at-accent\);/);
});
