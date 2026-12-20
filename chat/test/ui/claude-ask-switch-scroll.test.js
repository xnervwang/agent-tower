// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where Claude Code's question card stands once it goes to another question (media/chat.js pageQuestions), as on the
 * Claude Code panel: the question and every box around it up to the card scroll back to their start, whatever moved
 * on (a header, an arrow key, Next question, a pick going on by itself); the first answer then takes the focus with
 * the card left at its top, while a picked answer is scrolled into view; staying on the question shown scrolls nothing,
 * nothing outside the card scrolls, and a Codex page's card keeps its scroll. The page's own pageQuestions runs over
 * fake elements whose focus() scrolls the card as the browser would bring them into view.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { fakeEl } = require('./codex-fake-page');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const PAGE = chatText.script();
const PAGER = (PAGE.match(/ {2}function pageQuestions\(entry, boxes, labels, isAnswered\) \{[\s\S]*?\n {2}\}\n/) || [''])[0];

function mk(tag, cls, text) {
  const e = fakeEl(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  e.scrollTop = 0;
  Object.defineProperty(e, 'parentElement', { get() { return this.parent; } });
  e.insertBefore = (k, ref) => { if (k.parent) k.remove(); const i = ref ? e.children.indexOf(ref) : -1; k.parent = e; if (i < 0) e.children.push(k); else e.children.splice(i, 0, k); return k; };
  e.querySelectorAll = (sel) => {
    assert.equal(sel, 'input', 'the pager asks for the inputs of a question');
    const out = [];
    const walk = (x) => { for (const c of x.children) { if (c.tagName === 'INPUT') out.push(c); walk(c); } };
    walk(e);
    return out;
  };
  return e;
}

/* The questions of the card: [header, answers]; each ends with Other and its box for words. */
const QUESTIONS = [['Alpha', ['One', 'Two', 'Three', 'Four']], ['Beta', ['One', 'Two', 'Three', 'Four']], ['Gamma', ['One', 'Two']]];

/* A card of the questions above as ccAskCard leaves it for the pager on a page of `agent`, inside a log that scrolls
   too. Answer `a` of question `n` lies 100 + 60 × its place down the card: its focus() records "<n>:<a>" with the
   card's scroll at that moment, then scrolls the card there as the browser brings it into view. */
function card(agent = 'Claude Code') {
  const focused = [];
  const timers = [];
  const log = mk('div', 'log');
  const form = mk('form', 'q-form');
  const qBox = mk('div', 'q-box');
  const boxes = QUESTIONS.map(([, answers], n) => {
    const box = mk('fieldset', 'q-field');
    [...answers, ''].forEach((a, place) => {
      const row = mk('label', a ? 'q-option' : 'q-option q-other-row');
      const i = mk('input');
      i.type = 'radio';
      i.name = `q${n}`;
      i.value = a;
      if (!a) i.dataset.other = `q${n}_custom`;
      i.focus = () => { focused.push({ on: `${n}:${a || 'Other'}`, cardAt: entry.el.scrollTop }); entry.el.scrollTop = 100 + 60 * place; };
      row.append(i);
      if (!a) { const other = mk('input', 'q-other'); other.type = 'text'; row.append(other); }
      box.append(row);
    });
    form.append(box);
    return box;
  });
  const entry = { el: mk('div', 'question cc-ask cc-tabs docked'), form, actions: mk('div', 'perm-actions'), submit: mk('button', 'q-submit'), ccTabs: agent === 'Claude Code', askHead: mk('div', 'q-card-head'), askTitle: mk('span', 'q-card-title') };
  entry.askHead.append(entry.askTitle);
  qBox.append(form);
  entry.el.append(entry.askHead, qBox, entry.actions);
  log.append(entry.el);
  const inputs = (n) => boxes[n].children.map((r) => r.children[0]);
  const answered = (n) => inputs(n).some((i) => i.checked);
  const pageQuestions = new Function('el', 'put', 'setTimeout', 'clearTimeout', 'AGENT', 'hook', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${PAGER}\nreturn pageQuestions;`)(
    mk, (node, text) => { node.textContent = text; }, (fn) => { timers.push(fn); return timers.length; }, () => {}, agent, pageHook({ AGENT: agent }));
  pageQuestions(entry, boxes, QUESTIONS.map(([h]) => h), answered);
  const tabs = (entry.ccTabs ? entry.askHead : form).children[0].children;
  /* Every box of the card from the question shown out to the card, then the log around it. */
  const layers = () => ({ field: boxes.find((b) => !b.hidden).scrollTop, form: form.scrollTop, qBox: qBox.scrollTop, card: entry.el.scrollTop, log: log.scrollTop });
  return {
    entry, boxes, focused, layers,
    shown: () => boxes.findIndex((b) => !b.hidden),
    /* The card scrolled down to `top`, its boxes inside with it, and the log to 50. */
    scrollDown(top = 240) { for (const b of boxes) b.scrollTop = 7; form.scrollTop = 9; qBox.scrollTop = 11; entry.el.scrollTop = top; log.scrollTop = 50; focused.length = 0; },
    /* Answer `a` of question `n` marked picked. */
    pick(n, a) { const i = inputs(n).find((x) => x.value === a); for (const o of inputs(n)) o.checked = false; i.checked = true; return i; },
    header(n) { tabs[n].click(); },
    key(k, target) { entry.el.dispatchEvent({ type: 'keydown', key: k, target, preventDefault() {}, stopPropagation() {} }); },
    /* A pick of answer `a` on question `n` with the focus on it, the pager's 300 ms run at once. */
    pickAndGoOn(n, a) {
      const i = this.pick(n, a);
      form.dispatchEvent({ type: 'focusin', target: i });
      form.dispatchEvent({ type: 'change', target: i });
      const run = timers.splice(0);
      assert.equal(run.length, 1, 'one move on is waiting');
      run[0]();
    },
  };
}

const TOP = { field: 0, form: 0, qBox: 0, card: 0, log: 50 };

test('the pager is read from the page, its moves scrolling the card back to its top', () => {
  assert.ok(PAGER.includes('if (entry.ccTabs && entry.qPage !== from) for (const box of cardLayers(boxes[entry.qPage])) box.scrollTop = 0;'), PAGER.slice(0, 200));
});

test('a header that goes to another question puts the card back at its top, and the first answer leaves it there', () => {
  const c = card();
  c.scrollDown();
  c.header(1);
  assert.equal(c.shown(), 1);
  assert.deepEqual(c.layers(), TOP, 'every box of the card at its start, the log not moved');
  assert.deepEqual(c.focused, [{ on: '1:One', cardAt: 0 }], 'the focus on the first answer, given when the card was already at its top');
});

test('a picked answer is scrolled into view from the top', () => {
  const c = card();
  c.pick(1, 'Four');
  c.scrollDown(30);
  c.header(1);
  assert.deepEqual(c.focused, [{ on: '1:Four', cardAt: 0 }], 'focused after the card went back to its top');
  assert.deepEqual(c.layers(), { ...TOP, card: 100 + 60 * 3 }, 'and the card left where bringing it into view put it');
});

test('the header of the question shown scrolls nothing', () => {
  const c = card();
  c.scrollDown(120);
  c.header(0);
  assert.deepEqual(c.layers(), { field: 7, form: 9, qBox: 11, card: 120, log: 50 });
  assert.deepEqual(c.focused, []);
});

test('an arrow key and Next question go to the top of the other question alike', () => {
  const c = card();
  c.scrollDown();
  c.key('ArrowRight', c.boxes[0].children[0].children[0]);
  assert.equal(c.shown(), 1);
  assert.deepEqual(c.layers(), TOP, 'Right');
  c.scrollDown();
  c.key('ArrowLeft', c.boxes[1].children[0].children[0]);
  assert.equal(c.shown(), 0);
  assert.deepEqual(c.layers(), TOP, 'Left');
  c.scrollDown();
  c.entry.showQuestion(c.entry.nextQuestion());
  assert.equal(c.shown(), 1);
  assert.deepEqual(c.layers(), TOP, 'Next question');
});

test('a pick that goes on by itself starts the next question at the top, its first answer focused there', () => {
  const c = card();
  c.scrollDown();
  c.pickAndGoOn(0, 'Four');
  assert.equal(c.shown(), 1);
  assert.deepEqual(c.focused, [{ on: '1:One', cardAt: 0 }]);
  assert.deepEqual(c.layers(), TOP, 'the focus did not scroll the card down to the answer');
  c.pick(2, 'Two');
  c.scrollDown();
  c.pickAndGoOn(1, 'Two');
  assert.deepEqual(c.focused, [{ on: '2:Two', cardAt: 0 }], 'on to a question answered already: its pick');
  assert.deepEqual(c.layers(), { ...TOP, card: 100 + 60 * 1 });
});

test('on a Codex page the card keeps its scroll', () => {
  const c = card('Codex');
  c.scrollDown(120);
  c.header(1);
  assert.equal(c.shown(), 1);
  assert.deepEqual(c.layers(), { field: 7, form: 9, qBox: 11, card: 120, log: 50 });
  c.scrollDown(120);
  c.pickAndGoOn(1, 'Two');
  assert.equal(c.shown(), 2);
  assert.deepEqual(c.focused, [{ on: '2:One', cardAt: 120 }], 'its pick going on focuses the next first answer as before');
  assert.deepEqual(c.layers(), { field: 7, form: 9, qBox: 11, card: 100, log: 50 }, 'that focus scrolling the card as the browser does');
});
