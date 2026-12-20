// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's question card in the Claude Code panel's new look, built and filled by the page's own code (media/chat.js
 * create and fill for a question, questionForm, pageQuestions, ccAskCard, dockAsk, answerAsk) rather than by a piece of
 * it: the new look's class stays on the card however often it is filled, so its styles apply; several questions are
 * "N questions" on their row once answered too; the main button cannot be pressed until the question shown is answered,
 * nor Submit answers until all of them are, and Enter does no more than the button; picking an answer goes on to the next
 * question 300 ms later; over the message box the card is as wide as the box; the question is the panel's size. A Codex
 * page's card keeps its own ways.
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
  return { text: PAGE.slice(a, b), at: a };
}
const PARTS = slice('  const askedWords = (f) =>', '\n  /* P.inputText(raw) for a tool row').text;
const fillAt = PAGE.indexOf('  function fill(entry, item) {');
assert.ok(fillAt > 0, 'the page has fill');
const CREATE_Q = slice("      case 'question': {\n        if (A.approvalChoices(item))", "      case 'compaction': {").text;
const FILL_Q = slice("      case 'question': {\n        if (entry.approvalCard)", "      case 'compaction': {", fillAt).text;

/* The selectors these parts of the page ask for, over the fake elements. */
const inputsUnder = (node) => { const out = []; const walk = (x) => { for (const c of x.children) { if (c.tagName === 'INPUT') out.push(c); walk(c); } }; walk(node); return out; };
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
    AGENT: agent, LOOK: agent === 'Codex' ? 'codex' : 'panel', NEW_LOOK: true, dock, form: composer, nodes, api: { postMessage: (m) => posted.push(m) }, noteAsks: () => {},
    A: { approvalChoices: () => null, selfAnswered: () => '', answeredInput: () => ({}) }, DECISION_WORDS: { answered: 'Answered', cancelled: 'Cancelled' },
    CX: null, CG: null, CH: null, PERCH: null, stampIn: () => {}, stamp: () => '10:00:00', clock: () => '10:00:05', fromSubagent: () => {}, answerText: () => 'picked', paintSelfAnswer: () => {},
    fillApproval: () => {}, metaRow: () => { const meta = mk('div', 'meta'); const time = mk('span', 'time'); meta.append(time); return { meta, time }; },
    setTimeout: later, clearTimeout: cancel,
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
  /* Asks `item`: the card as the page creates it and then fills it. */
  const ask = (item) => {
    const entry = { id: item.id };
    pg.create(entry, item);
    nodes.set(item.id, entry);
    pg.fill(entry, item);
    return entry;
  };
  /* Runs the timers set so far, as the clock reaching them would. */
  const runTimers = () => { const due = [...timers.values()]; timers.clear(); for (const t of due) t.fn(); return due.map((t) => t.ms); };
  return { ...pg, ask, runTimers, timers, posted };
}

const choice = (key, question, header, options) => ({ key, type: 'choice', title: question, description: header, options: options.map((o) => ({ value: o, label: o })), otherKey: `${key}_custom` });
const TWO = { id: 'i1', kind: 'question', requestId: 'req-4b2', summary: 'Tea or coffee? · Red or blue?', fields: [choice('q0', 'Tea or coffee?', 'Drink', ['Tea', 'Coffee']), choice('q1', 'Red or blue?', 'Color', ['Red', 'Blue'])] };
const ONE = { id: 'i2', kind: 'question', requestId: 'req-4b3', fields: [choice('q0', 'Tea or coffee?', 'Drink', ['Tea', 'Coffee'])] };

const fields = (entry) => entry.form.children.filter((c) => c.tagName === 'FIELDSET');
const option = (entry, n, label) => inputsUnder(fields(entry)[n]).find((i) => i.value === label);
const otherOf = (entry, n) => { const ins = inputsUnder(fields(entry)[n]); return { pick: ins.find((i) => i.dataset.other), box: ins.find((i) => /\bq-other\b/.test(i.className)) }; };
/* A pick by a click: the input and change events reach the form. */
function pick(entry, input) {
  input.checked = true;
  for (const type of ['input', 'change']) for (const fn of (entry.form.listeners[type] || []).slice()) fn({ type, target: input, stopPropagation() {}, preventDefault() {} });
}
function type(entry, box, text) {
  box.value = text;
  for (const fn of (box.listeners.input || []).slice()) fn({ type: 'input', target: box });
  for (const fn of (entry.form.listeners.input || []).slice()) fn({ type: 'input', target: box });
}
const shownPage = (entry) => fields(entry).map((f) => !f.hidden);
const label = (entry) => (entry.heading.children.find((c) => c.className === 'perm-label') || {}).textContent;

test("the new look's class stays on the card however often it is filled, so its styles apply; a Codex page's card has none", () => {
  const p = page('Claude Code');
  const card = p.ask({ ...TWO });
  for (const c of ['question', 'cc-ask', 'cc-tabs', 'q-paged', 'docked']) assert.ok(card.el.classList.contains(c), `${c} after the first fill`);
  p.fill(card, { ...TWO });
  p.fill(card, { ...TWO });
  assert.ok(card.el.classList.contains('cc-tabs'), 'and after more fills, which start the class line over');
  const one = p.ask({ ...ONE });
  assert.ok(one.el.classList.contains('cc-tabs') && one.el.classList.contains('q-one'), 'one question too');
  const answered = { ...TWO, decision: 'answered', doneAt: 5 };
  p.fill(card, answered);
  assert.ok(card.el.classList.contains('cc-tabs') && card.el.classList.contains('settled'), 'answered, back in its place in the log');
  const codex = page('Codex').ask({ ...TWO, fields: TWO.fields.map((f) => ({ ...f, title: f.description, description: f.title })) });
  assert.ok(codex.el.classList.contains('cc-ask') && !codex.el.classList.contains('cc-tabs'));
  assert.match(CSS, /\.question\.cc-ask\.cc-tabs \.q-card-title \{\n\s*display: none;/, 'the class is what hides the title row over the headers');
  assert.match(CSS, /\.question\.cc-ask\.cc-tabs:not\(\.settled\) \.q-other-row:not\(:has\(input:checked\)\) \.q-other \{\n\s*display: none;/, "and Other's box until it is picked");
});

test('several questions are "N questions" on their row once answered, as while they wait; one is "Question"', () => {
  const p = page('Claude Code');
  const two = p.ask({ ...TWO });
  p.fill(two, { ...TWO, decision: 'answered', doneAt: 5 });
  assert.equal(label(two), '2 questions');
  const one = p.ask({ ...ONE });
  p.fill(one, { ...ONE, decision: 'answered', doneAt: 5 });
  assert.equal(label(one), 'Question');
  const codex = page('Codex').ask({ ...TWO, fields: TWO.fields.map((f) => ({ ...f, title: f.description, description: f.title })) });
  assert.equal(label(codex), 'Question', "a Codex page's row keeps its name");
  assert.match(PAGE, /if \(askedMany > 1\) entry\.name\.textContent = `\$\{askedMany\} questions`;/, 'the call\'s own row says the same while they wait');
});

test('Next question cannot be pressed until the question shown is answered, nor Submit answers until all of them are', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...TWO });
  const btn = () => card.submit.textContent;
  assert.deepEqual([btn(), card.submit.disabled, card.hint.textContent], ['Next question', true, 'Esc to cancel'], 'nothing picked');
  p.answerAsk(card, true);
  assert.deepEqual([p.posted.length, shownPage(card)], [0, [true, false]], 'a press while it cannot be pressed does nothing');
  pick(card, option(card, 0, 'Tea'));
  assert.deepEqual([btn(), card.submit.disabled, card.hint.textContent], ['Next question1 of 2 answered', true, 'Enter to continue · Esc to cancel'], 'the question shown answered, Next question waiting with the card for the 300 ms before it goes on');
  p.runTimers();
  assert.deepEqual(shownPage(card), [false, true], 'on to Color');
  assert.deepEqual([btn(), card.submit.disabled, card.hint.textContent], ['Submit answers1 of 2 answered', true, 'Esc to cancel'], 'one of two answered: nothing to send yet');
  p.answerAsk(card, true);
  assert.equal(p.posted.length, 0);
  const { pick: other, box } = otherOf(card, 1);
  pick(card, other);
  assert.equal(card.submit.disabled, true, 'Other picked with nothing in its box is no answer');
  type(card, box, 'Green');
  assert.deepEqual([btn(), card.submit.disabled, card.hint.textContent], ['Submit answers', false, 'Enter to submit · Esc to cancel'], 'all answered');
  p.answerAsk(card, true);
  assert.equal(p.posted.length, 1);
  assert.deepEqual(p.posted[0].values, { q0: 'Tea', q0_custom: '', q1: '', q1_custom: 'Green' });
  assert.equal(card.submit.disabled, true, 'sent');
  p.fill(card, { ...TWO });
  assert.equal(card.submit.disabled, true, 'and a fill before the answer is taken does not let it be sent twice');
});

test('one question: Submit answer waits for its answer, Other counting once its box has words', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...ONE });
  assert.deepEqual([card.submit.textContent, card.submit.disabled], ['Submit answer', true]);
  const { pick: other, box } = otherOf(card, 0);
  pick(card, other);
  assert.deepEqual([card.submit.disabled, card.hint.textContent], [true, 'Esc to cancel']);
  type(card, box, 'Green tea');
  assert.deepEqual([card.submit.disabled, card.hint.textContent], [false, 'Enter to submit · Esc to cancel']);
  pick(card, option(card, 0, 'Coffee'));
  assert.equal(card.submit.disabled, false);
});

test('picking an answer goes on to the next question 300 ms later; not from the last one, and not for Other', () => {
  const p = page('Claude Code');
  const card = p.ask({ ...TWO });
  const tabs = () => card.askHead.children[0].children.map((t) => t.className);
  pick(card, option(card, 0, 'Coffee'));
  assert.deepEqual(shownPage(card), [true, false], 'not at once');
  assert.deepEqual(p.runTimers(), [300]);
  assert.deepEqual(shownPage(card), [false, true]);
  assert.deepEqual(tabs(), ['q-tab answered', 'q-tab active'], 'the answered header marked, the one shown underlined');
  pick(card, option(card, 1, 'Red'));
  assert.deepEqual(p.runTimers(), [], 'the last question stays');
  card.showQuestion(0);
  pick(card, otherOf(card, 0).pick);
  assert.deepEqual(p.runTimers(), [], 'Other stays for its words');
});

test('Enter on the card does what its main button does; over the message box the card is the box\'s width; the question is the panel\'s size', () => {
  assert.match(PAGE, /const can = ask && \(ask\.ccTabs \? !ask\.submit\.disabled : !!ask\.form\.querySelector\('input:checked'\)\);\n[\s\S]*?const ownButton = LOOK === 'panel' && !!ask && !!at && at\.tagName === 'BUTTON' && at !== ask\.submit;\n\s*const cxEnter = hook\('cxPageEnter'\);\n\s*const reach = !!ask && !typing && !ownButton && \(LOOK === 'codex' \? \(ask\.el\.contains\(at\) \? !cxCovered\(ask\.el\) : !!cxEnter && cxEnter\(ask, e, at\)\) : at === document\.body \|\| at === log \|\| ask\.el\.contains\(at\)\);\n[^\n]*\n\s*const cxPick = hook\('cxPickFirst'\);\n\s*if \(reach && \(\(cxPick \? cxPick\(ask, at\) : false\) \|\| can\)\) \{ e\.preventDefault\(\); answerAsk\(ask, true\); return; \}/);
  assert.match(PAGE, /if \(accepting && entry\.ccTabs && entry\.submit\.disabled\) return;/);
  /* The rule that widens a waiting request over the log's padding is body .question:not(.settled); this one names two
     classes more, so it wins wherever it stands in the file. */
  assert.match(CSS, /\nbody \.question:not\(\.settled\) \{\n\s*align-self: flex-start;\n\s*width: var\(--ask-w\);/);
  const at = CSS.indexOf('\nbody .question.cc-ask.cc-tabs.docked {\n');
  assert.ok(at > 0, 'the docked card has a width of its own');
  assert.match(CSS.slice(at, CSS.indexOf('}', at)), /width: 100%;/);
  assert.match(CSS, /\.question\.cc-ask\.cc-tabs:not\(\.settled\) \.q-field legend \{[^}]*font-size: calc\(var\(--vscode-chat-font-size, 13px\) \+ 1px\);\n\s*line-height: 1\.4;\n\s*font-weight: 600;/);
  /* The rule that frames a request's first answer until one is picked is the same selector with two classes fewer, so
     on the new look's card no answer is framed. */
  assert.match(CSS, /\n\.question:not\(\.settled\) \.q-field:not\(:has\(input:checked\)\) \.q-option:first-of-type \{\n\s*border-color: var\(--vscode-focusBorder\);/);
  assert.match(CSS, /\n\.question\.cc-ask\.cc-tabs:not\(\.settled\) \.q-field:not\(:has\(input:checked\)\) \.q-option:first-of-type \{\n\s*border-color: transparent;\n\}/);
  /* Answered, the row has two columns (body .question.settled .q-option): Other's name and its words go in the second,
     not in the third the waiting card gives them. */
  assert.match(CSS, /\nbody \.question\.settled \.q-option \{\n\s*grid-template-columns: auto minmax\(0, 1fr\);/);
  assert.match(CSS, /\nbody \.question\.cc-ask\.cc-tabs\.settled \.q-other-row \.q-other-name,\nbody \.question\.cc-ask\.cc-tabs\.settled \.q-other-row \.q-other \{\n\s*grid-column: 2;\n\}/);
  const typed = CSS.lastIndexOf('\nbody .question.cc-ask.cc-tabs.settled .q-other-row .q-other {\n');
  assert.ok(typed > 0 && /border: none;/.test(CSS.slice(typed, CSS.indexOf('}', typed))) && /background: none;/.test(CSS.slice(typed, CSS.indexOf('}', typed))), 'the words as plain text');
  const held = CSS.indexOf('\n.question.cc-ask.cc-tabs .perm-actions button.q-submit:disabled {\n');
  assert.ok(held > 0, 'a main button that cannot be pressed has a look of its own');
  const rule = CSS.slice(held, CSS.indexOf('}', held));
  for (const line of ['background: color-mix(in srgb, var(--at-fill-control) 55%, transparent);', 'border-color: transparent;', 'outline: none;', 'color: color-mix(in srgb, var(--at-ink-quiet) 80%, transparent);', 'opacity: 1;']) {
    assert.ok(rule.includes(line), `a faint fill, no edge, quiet words: ${line}`);
  }
  const contrast = CSS.indexOf('\nbody.vscode-high-contrast .question.cc-ask.cc-tabs .perm-actions button.q-submit:disabled {\n');
  assert.ok(contrast > 0 && CSS.slice(contrast, CSS.indexOf('}', contrast)).includes('outline: 1px dashed var(--at-box-border);'), 'a dashed edge in a high contrast theme');
});

test("a Codex page's question card keeps its ways: its button is not held, Enter submits once one is answered", () => {
  const codexTwo = { ...TWO, fields: TWO.fields.map((f) => ({ ...f, title: f.description, description: f.title })) };
  const p = page('Codex');
  const card = p.ask(codexTwo);
  assert.equal(card.submit.disabled, false, 'nothing picked');
  pick(card, option(card, 0, 'Tea'));
  p.runTimers();
  assert.deepEqual([card.submit.textContent, card.submit.disabled, card.hint.textContent], ['Submit answers', false, 'Enter to submit · Esc to cancel']);
  assert.equal(card.qCount.parentNode, card.actions, 'the count beside the button');
});
