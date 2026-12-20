// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the focus goes when Left, Right or Next question changes the question shown on Claude Code's question card
 * (media/chat.js pageQuestions and answerAsk), as on the Claude Code panel: on to that question's picked answer, else
 * its first; not while the page has no focus, nor while the focus is in a text box or the find bar that is still
 * shown; Left on the first question and Right on the last move nothing; a Codex page's card moves no focus. The page's
 * own pageQuestions and answerAsk run over fake elements, focus() recording where it went.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { fakeEl, fire } = require('./codex-fake-page');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const PAGE = chatText.script();
const PAGER = (PAGE.match(/ {2}function pageQuestions\(entry, boxes, labels, isAnswered\) \{[\s\S]*?\n {2}\}\n/) || [''])[0];
const ANSWER = (PAGE.match(/ {2}function answerAsk\(entry, accepting, opts\) \{[\s\S]*?\n {2}\}\n/) || [''])[0];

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

/* A card of the questions above as ccAskCard leaves it for the pager on a page of `agent`, in a document whose focus
   is `doc.activeElement` and that has the focus while `doc.focused`; each focus() is recorded as "<question>:<answer>"
   ("<question>:box" for Other's box). */
function card(agent = 'Claude Code') {
  const focusedOn = [];
  const doc = { focused: true, activeElement: null, hasFocus() { return this.focused; } };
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
      i.focus = () => { doc.activeElement = i; focusedOn.push(`${n}:${a || 'Other'}`); };
      row.append(i);
      if (!a) {
        const other = mk('input', 'q-other');
        other.type = 'text';
        other.focus = () => { doc.activeElement = other; focusedOn.push(`${n}:box`); };
        /* Shown while its question is. */
        other.checkVisibility = () => !box.hidden;
        row.append(other);
      }
      box.append(row);
    }
    form.append(box);
    return box;
  });
  const ccTabs = agent === 'Claude Code';
  const entry = { el: mk('div', 'question cc-ask cc-tabs'), form, actions: mk('div', 'perm-actions'), submit: mk('button', 'q-submit'), ccTabs, askHead: mk('div', 'q-card-head'), askTitle: mk('span', 'q-card-title') };
  entry.el.ownerDocument = doc;
  entry.askHead.append(entry.askTitle);
  entry.el.append(entry.askHead, form, entry.actions);
  const inputs = (n) => boxes[n].children.map((r) => r.children[0]);
  const answered = (n) => inputs(n).some((i) => i.checked);
  const pageQuestions = new Function('el', 'put', 'setTimeout', 'clearTimeout', 'AGENT', 'hook', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${PAGER}\nreturn pageQuestions;`)(
    mk, (node, text) => { node.textContent = text; }, () => 0, () => {}, agent, pageHook({ AGENT: agent }));
  pageQuestions(entry, boxes, QUESTIONS.map(([h]) => h), answered);
  entry.values = () => ({});
  entry.item = { requestId: 'req-1' };
  entry.cancel = mk('button');
  const posted = [];
  const answerAsk = new Function('api', 'answerText', 'noteAsks', `${ANSWER}\nreturn answerAsk;`)(
    { postMessage: (m) => posted.push(m) }, () => '', () => {});
  const tabs = (ccTabs ? entry.askHead : form).children[0].children;
  return {
    entry, boxes, doc, posted, tabs,
    shown: () => boxes.findIndex((b) => !b.hidden),
    /* Answer `a` of question `n`, the element. */
    input: (n, a) => inputs(n).find((x) => x.value === a),
    /* Answer `a` of question `n` marked picked, as a pick leaves it. */
    pick(n, a) { const i = inputs(n).find((x) => x.value === a); if (i.type === 'radio') for (const o of inputs(n)) o.checked = false; i.checked = true; entry.paintPages(); },
    /* Key `key` pressed with the focus on `target`, as the card's own keydown listener takes it; where focus() went. */
    key(key, target) {
      focusedOn.length = 0;
      this.doc.activeElement = target;
      const ev = fire(ccTabs ? entry.el : form, 'keydown', { key, target, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false });
      return { focus: focusedOn.slice(), prevented: ev.prevented };
    },
    /* Next question pressed with the focus on `at` (the main button by default); where focus() went. */
    next(at = entry.submit) {
      focusedOn.length = 0;
      this.doc.activeElement = at;
      answerAsk(entry, true);
      return focusedOn.slice();
    },
  };
}

test('the pager and the answer read from the page turn the questions with the focus', () => {
  assert.ok(PAGER.includes('    entry.showQuestion = (n) => { cancelPick(); turnTo(n); };\n'), 'Next question shows its question through turnTo');
  assert.ok(/e\.stopPropagation\(\);\n {6}turnTo\(n\);\n {4}\}\);/.test(PAGER), 'Left and Right show theirs through turnTo');
  assert.ok(PAGER.includes('if (entry.qPage === from || !doc || (cxKeeps ? cxKeeps() : false) || !doc.hasFocus()) return;'), PAGER.slice(0, 200));
  assert.ok(ANSWER.includes('{ entry.showQuestion(entry.nextQuestion()); return; }'), ANSWER.slice(0, 200));
});

test('Right on an answer shows the next question with the focus on its first answer while none is picked', () => {
  const c = card();
  const r = c.key('ArrowRight', c.input(0, 'Tea'));
  assert.equal(c.shown(), 1);
  assert.deepEqual(r.focus, ['1:Red']);
  assert.ok(r.prevented, 'the radio button does not take the key as well');
  assert.deepEqual(c.key('ArrowRight', c.input(1, 'Red')).focus, ['2:Chips'], 'a question of several answers alike');
});

test('Left and Right put the focus on the question\'s picked answer over its first', () => {
  const c = card();
  c.pick(0, 'Coffee');
  c.key('ArrowRight', c.input(0, 'Coffee'));
  assert.deepEqual(c.key('ArrowLeft', c.input(1, 'Red')).focus, ['0:Coffee']);
  assert.equal(c.shown(), 0);
  c.pick(2, 'Salad');
  c.key('ArrowRight', c.input(0, 'Coffee'));
  assert.deepEqual(c.key('ArrowRight', c.input(1, 'Red')).focus, ['2:Salad'], 'of several, the first ticked');
});

test('with Other picked the focus goes to Other\'s own choice, not the box for its words', () => {
  const c = card();
  c.pick(0, '');
  c.key('ArrowRight', c.input(0, ''));
  assert.deepEqual(c.key('ArrowLeft', c.input(1, 'Red')).focus, ['0:Other']);
});

test('Right from a header goes on to the answer too, the headers being on the card', () => {
  const c = card();
  assert.deepEqual(c.key('ArrowRight', c.tabs[0]).focus, ['1:Red']);
  assert.equal(c.shown(), 1);
});

test('Left on the first question and Right on the last show the same question and move no focus', () => {
  const c = card();
  assert.deepEqual(c.key('ArrowLeft', c.input(0, 'Tea')).focus, []);
  assert.equal(c.shown(), 0);
  c.key('ArrowRight', c.input(0, 'Tea'));
  c.key('ArrowRight', c.input(1, 'Red'));
  assert.deepEqual(c.key('ArrowRight', c.input(2, 'Chips')).focus, []);
  assert.equal(c.shown(), 2);
});

test('Next question shows the unanswered question with the focus on its first answer, sending nothing', () => {
  const c = card();
  c.pick(0, 'Tea');
  assert.deepEqual(c.next(), ['1:Red']);
  assert.equal(c.shown(), 1);
  assert.deepEqual(c.posted, []);
  c.pick(1, 'Blue');
  assert.deepEqual(c.next(c.input(1, 'Blue')), ['2:Chips'], 'from Enter on an answer alike');
});

test('Next question goes back to an earlier unanswered question with the focus on its answer', () => {
  const c = card();
  c.key('ArrowRight', c.input(0, 'Tea'));
  c.pick(1, 'Red');
  c.pick(2, 'Chips');
  c.key('ArrowRight', c.input(1, 'Red'));
  assert.deepEqual(c.next(), ['0:Tea']);
  assert.equal(c.shown(), 0);
});

test('while the page has no focus the question turns and the focus stays where it was', () => {
  const c = card();
  c.doc.focused = false;
  assert.deepEqual(c.key('ArrowRight', c.input(0, 'Tea')).focus, []);
  assert.equal(c.shown(), 1);
  c.pick(1, 'Red');
  assert.deepEqual(c.next(), []);
  assert.equal(c.shown(), 2);
});

test('with the focus in a text box or the find bar still shown the focus stays there', () => {
  const box = { tagName: 'TEXTAREA', checkVisibility: () => true };
  const c = card();
  c.pick(0, 'Tea');
  assert.deepEqual(c.next(box), [], 'the message box');
  assert.equal(c.shown(), 1);
  assert.equal(c.doc.activeElement, box);
  const words = { tagName: 'DIV', isContentEditable: true, checkVisibility: () => true };
  const d = card();
  d.pick(0, 'Tea');
  assert.deepEqual(d.next(words), [], 'a box of editable text');
  const bar = { tagName: 'BUTTON', closest: (sel) => (sel === '[data-find-in-chat]' ? {} : null), checkVisibility: () => true };
  const e = card();
  e.pick(0, 'Tea');
  assert.deepEqual(e.next(bar), [], 'a button of the find bar');
});

test('a text box no longer shown does not keep the focus: Other\'s box of the question left behind', () => {
  const c = card();
  c.pick(0, '');
  const other = c.boxes[0].children[2].children[1];
  assert.deepEqual(c.next(other), ['1:Red']);
  const hidden = { tagName: 'TEXTAREA', checkVisibility: () => false };
  const d = card();
  d.pick(0, 'Tea');
  assert.deepEqual(d.next(hidden), ['1:Red'], 'any box hidden');
});

test("on a Codex page the card handles Left and Right itself (codex-chat.js cxCardKey), and Next question changes the question without moving the focus", () => {
  const c = card('Codex');
  const right = c.key('ArrowRight', c.input(0, 'Tea'));
  assert.deepEqual([right.prevented, right.focus, c.shown()], [false, [], 0], 'the pager does not take those keys');
  c.pick(0, 'Tea');
  assert.deepEqual(c.next(), []);
  assert.equal(c.shown(), 1);
});
