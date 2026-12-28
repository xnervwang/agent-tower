// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the focus goes when a header of Claude Code's question card is clicked (media/chat.js pageQuestions), as on the
 * Claude Code panel: a header that goes to another question puts the focus on that question's picked answer, else on
 * its first; with Other picked, on Other's own choice rather than the box for its words; the header of the question
 * shown keeps the focus; a Codex page's card moves no focus. The page's own pageQuestions runs over fake elements.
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

/* The questions of the card: [header, kind, answers]; a choice question ends with Other and its box for words. */
const QUESTIONS = [['Drink', 'radio', ['Tea', 'Coffee']], ['Color', 'radio', ['Red', 'Blue']], ['Sides', 'checkbox', ['Chips', 'Salad']]];

/* A card of the questions above as ccAskCard leaves it for the pager on a page of `agent`, recording each focus() as
   "<question>:<answer>" ("<question>:box" for Other's box). */
function card(agent = 'Claude Code') {
  const focusedOn = [];
  const form = mk('form', 'q-form');
  const boxes = QUESTIONS.map(([, kind, answers], n) => {
    const box = mk('fieldset', 'q-field');
    for (const a of kind === 'radio' ? [...answers, ''] : answers) {
      const row = mk('label', a ? 'q-option' : 'q-option q-other-row');
      const i = mk('input');
      i.type = kind;
      i.name = `q${n}`;
      i.value = a;
      if (!a) i.dataset.other = `q${n}_custom`;
      i.focus = () => focusedOn.push(`${n}:${a || 'Other'}`);
      row.append(i);
      if (!a) { const other = mk('input', 'q-other'); other.type = 'text'; other.focus = () => focusedOn.push(`${n}:box`); row.append(other); }
      box.append(row);
    }
    form.append(box);
    return box;
  });
  const entry = { el: mk('div', 'question cc-ask cc-tabs'), form, actions: mk('div', 'perm-actions'), submit: mk('button', 'q-submit'), ccTabs: agent === 'Claude Code', askHead: mk('div', 'q-card-head'), askTitle: mk('span', 'q-card-title') };
  entry.askHead.append(entry.askTitle);
  entry.el.append(entry.askHead, form, entry.actions);
  const inputs = (n) => boxes[n].children.map((r) => r.children[0]);
  const answered = (n) => inputs(n).some((i) => i.checked);
  const pageQuestions = new Function('el', 'put', 'setTimeout', 'clearTimeout', 'AGENT', 'hook', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${PAGER}\nreturn pageQuestions;`)(
    mk, (node, text) => { node.textContent = text; }, () => 0, () => {}, agent, pageHook({ AGENT: agent }));
  pageQuestions(entry, boxes, QUESTIONS.map(([h]) => h), answered);
  const tabs = (entry.ccTabs ? entry.askHead : form).children[0].children;
  return {
    entry, boxes, focusedOn,
    shown: () => boxes.findIndex((b) => !b.hidden),
    /* Answer `a` of question `n` marked picked, as a pick leaves it. */
    pick(n, a) { const i = inputs(n).find((x) => x.value === a); if (i.type === 'radio') for (const o of inputs(n)) o.checked = false; i.checked = true; },
    /* A click on the header of question `n`. */
    header(n) { focusedOn.length = 0; tabs[n].click(); return focusedOn.slice(); },
  };
}

test('the pager is read from the page, its headers moving the focus', () => {
  assert.ok(PAGER.includes("const tabFocus = hook('headerFocus');\n        if (tabFocus) tabFocus(entry, from, focusAnswer);"), PAGER.slice(0, 200));
});

test('a click on another question\'s header puts the focus on its first answer while none is picked, not on Other\'s box', () => {
  const c = card();
  assert.deepEqual(c.header(1), ['1:Red']);
  assert.equal(c.shown(), 1, 'and shows that question');
  assert.deepEqual(c.header(0), ['0:Tea']);
  assert.deepEqual(c.header(2), ['2:Chips'], 'a question of several answers alike');
});

test('the question\'s picked answer takes the focus over its first', () => {
  const c = card();
  c.pick(0, 'Coffee');
  c.pick(1, 'Blue');
  assert.deepEqual(c.header(1), ['1:Blue']);
  assert.deepEqual(c.header(0), ['0:Coffee']);
  c.pick(2, 'Salad');
  assert.deepEqual(c.header(2), ['2:Salad'], 'of several, the first ticked');
});

test('with Other picked the focus goes to Other\'s own choice, not the box for its words', () => {
  const c = card();
  c.pick(0, '');
  c.header(1);
  assert.deepEqual(c.header(0), ['0:Other']);
});

test('the header of the question shown keeps the focus', () => {
  const c = card();
  assert.deepEqual(c.header(0), [], 'on the first question, its header');
  c.header(1);
  assert.deepEqual(c.header(1), [], 'on the second, its header');
  assert.equal(c.shown(), 1);
});

test('on a Codex page a header click shows the question and moves no focus', () => {
  const c = card('Codex');
  c.pick(1, 'Blue');
  assert.deepEqual(c.header(1), []);
  assert.equal(c.shown(), 1);
});
