// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The arrow keys and Enter on a Codex question's card that chat.js draws, as Codex's own card takes them (media/chat.js
 * cxCardKey): Up and Down pick the answer before or after, with no going round, Down from the last into the box for
 * one's own answer and Up from that box back to the last answer; Left and Right turn the questions of a card of
 * several; the question's words and the box keep their keys; Enter on one of the card's buttons is that button's own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

/* A stand-in element: its class and tag for simple selectors (`.a`, `tag`, `input.a`), its parent, the focus. */
function maker(doc) {
  const matches = (n, sel) => String(sel).split(',').map((x) => x.trim()).some((x) => {
    const m = /^([a-z]*)((?:\.[\w-]+)*)$/i.exec(x);
    if (!m) return false;
    if (m[1] && n.tagName !== m[1].toUpperCase()) return false;
    return m[2].split('.').filter(Boolean).every((c) => String(n.className || '').split(/\s+/).includes(c));
  });
  return (tag, cls = '', extra = {}) => {
    const n = { tagName: tag.toUpperCase(), className: cls, parent: null, dataset: {}, type: '', checked: false, disabled: false, ...extra,
      focus() { doc.activeElement = n; },
      closest(sel) { for (let x = n; x; x = x.parent) if (matches(x, sel)) return x; return null; },
      contains(o) { for (let x = o; x; x = x.parent) if (x === n) return true; return false; } };
    return n;
  };
}

/* A Codex question card of `questions` questions (several shown one at a time), each of `answers` answers of `kind`
   ('radio' or 'checkbox'), with Other's box when `other`; the cxCardKey of chat.js run on it. */
function card({ questions = 1, answers = 3, kind = 'radio', other = true } = {}) {
  const doc = { activeElement: null };
  const mk = maker(doc);
  const el = mk('div', 'question cc-ask', { classList: { contains: (c) => (questions > 1 ? c === 'q-paged' : c === 'q-one') } });
  const form = mk('form', 'q-form');
  form.parent = el;
  const picks = [];
  const entry = { el, form, qPage: 0, askFolded: false, sent: false, item: { kind: 'question' } };
  const fields = Array.from({ length: questions }, (_, q) => {
    const field = mk('fieldset', 'q-field');
    field.parent = form;
    const legend = mk('legend');
    legend.parent = field;
    const inputs = Array.from({ length: answers }, (_, n) => {
      const label = mk('label', 'q-option');
      label.parent = field;
      const i = mk('input', '', { type: kind, n, q });
      i.parent = label;
      i.click = () => {
        picks.push({ q, n, arrow: entry.cxArrowPick === true });
        if (kind === 'radio') { for (const x of inputs) x.checked = false; i.checked = true; } else i.checked = !i.checked;
      };
      return i;
    });
    const row = mk('label', 'q-option q-other-row');
    row.parent = field;
    const pickOther = mk('input', '', { type: kind, dataset: { other: 'own' } });
    pickOther.parent = row;
    const own = other ? mk('input', 'q-other', { type: 'text' }) : null;
    if (own) own.parent = row;
    const text = mk('input', 'q-text', { type: 'text' });
    text.parent = field;
    field.querySelectorAll = (sel) => (sel === '.q-option input' ? [...inputs, ...(other ? [pickOther] : [])] : sel === 'input' ? [...inputs, pickOther, ...(own ? [own] : []), text] : []);
    field.querySelector = (sel) => (sel === 'input.q-other' ? own : null);
    return { field, legend, inputs, own, text };
  });
  form.querySelector = (sel) => (sel === '.q-field' || sel === '.q-field:not([hidden])' ? fields[entry.qPage].field : null);
  form.querySelectorAll = (sel) => (sel === '.q-field' ? fields.map((f) => f.field) : []);
  entry.showQuestion = (n) => { entry.qPage = n; };
  const a = PAGE.indexOf('  function cxShownField(ask) {');
  const b = PAGE.indexOf('  /* Answers question `entry` with what its form holds', a);
  assert.ok(a > 0 && b > a, 'chat.js has cxShownField to cxCardKey');
  // eslint-disable-next-line no-new-func
  const { cxCardKey } = new Function('AGENT', 'P', 'document', `${PAGE.slice(a, b)}\nreturn { cxCardKey };`)('Codex', P, doc);
  el.focus();
  const press = (key, target = doc.activeElement, more = {}) => {
    const e = { key, target, defaultPrevented: false, isComposing: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...more,
      preventDefault() { e.defaultPrevented = true; } };
    cxCardKey(entry, e);
    return e.defaultPrevented;
  };
  const checked = (q = entry.qPage) => fields[q].inputs.map((i) => (i.checked ? 1 : 0)).join('');
  return { entry, doc, fields, picks, press, checked };
}

test('Up and Down on the card pick the answer after or before the one picked, with no going round; Down from the last goes to the box for one\'s own answer, Up there back to the last', () => {
  const c = card();
  /* Codex's card starts on its first answer, so Down from a card with nothing picked goes to the second. */
  assert.equal(c.press('ArrowDown'), true);
  assert.equal(c.checked(), '010', 'from the first answer the card starts on, Down picks the second');
  assert.deepEqual(c.picks[0], { q: 0, n: 1, arrow: true }, 'picked as an arrow picks it, without going on to the next question');
  assert.equal(c.doc.activeElement, c.entry.el, 'the focus stays on the card');
  c.press('ArrowDown');
  assert.equal(c.checked(), '001');
  c.press('ArrowDown');
  assert.equal(c.doc.activeElement, c.fields[0].own, 'Down from the last answer goes to the box for one\'s own answer');
  assert.equal(c.press('ArrowDown'), false, 'the box keeps Down');
  assert.equal(c.press('ArrowUp'), true);
  assert.deepEqual([c.checked(), c.doc.activeElement], ['001', c.entry.el], 'Up in the box picks the last answer and puts the focus on the card');
  c.press('ArrowUp');
  c.press('ArrowUp');
  assert.equal(c.checked(), '100');
  const before = c.picks.length;
  assert.equal(c.press('ArrowUp'), true, 'Up at the first is the card\'s');
  assert.deepEqual([c.checked(), c.picks.length], ['100', before], 'and does nothing: no going round to the last');
  /* Up from the first answer the card starts on stays there, now shown picked. */
  const up = card();
  up.press('ArrowUp');
  assert.equal(up.checked(), '100');
  /* With one's own answer chosen there is no answer picked: Up picks the last, Down goes back to the box. */
  const mine = card();
  mine.fields[0].own.value = 'something else';
  mine.press('ArrowUp');
  assert.equal(mine.checked(), '001');
  const mine2 = card();
  mine2.fields[0].own.value = 'something else';
  mine2.press('ArrowDown');
  assert.equal(mine2.doc.activeElement, mine2.fields[0].own);
  const own = card({ other: false });
  own.press('ArrowDown');
  own.press('ArrowDown');
  assert.equal(own.checked(), '001');
  own.press('ArrowDown');
  assert.equal(own.checked(), '001', 'with no box of one\'s own, Down at the last does nothing');
});

test('with the focus on an answer, Up and Down go from that answer and the focus goes along', () => {
  const c = card();
  const [, second] = c.fields[0].inputs;
  second.focus();
  c.press('ArrowDown');
  assert.deepEqual([c.checked(), c.doc.activeElement], ['001', c.fields[0].inputs[2]]);
  c.press('ArrowUp');
  assert.deepEqual([c.checked(), c.doc.activeElement], ['010', second]);
});

test('on a question of several answers to tick, Up and Down tick or untick the answer after or before the last one ticked', () => {
  const boxFirst = card({ kind: 'checkbox' });
  boxFirst.press('ArrowDown');
  assert.equal(boxFirst.doc.activeElement, boxFirst.fields[0].own, 'none ticked: Down goes to the box for one\'s own answer, as on Codex\'s card');
  const c = card({ kind: 'checkbox', other: false });
  c.press('ArrowDown');
  assert.equal(c.checked(), '100');
  c.press('ArrowDown');
  assert.equal(c.checked(), '110', 'the next one ticked too');
  c.press('ArrowUp');
  assert.equal(c.checked(), '010', 'Up from the last ticked unticks the one before it');
});

test('Left and Right show the question before or after on a card of several, the focus on the card, nothing past either end; on a card of one they are not the card\'s', () => {
  const c = card({ questions: 3 });
  c.fields[0].inputs[0].focus();
  assert.equal(c.press('ArrowRight'), true);
  assert.deepEqual([c.entry.qPage, c.doc.activeElement], [1, c.entry.el]);
  c.press('ArrowRight');
  assert.equal(c.press('ArrowRight'), true, 'Right at the last is the card\'s');
  assert.equal(c.entry.qPage, 2, 'and does nothing');
  c.press('ArrowLeft');
  c.press('ArrowLeft');
  c.press('ArrowLeft');
  assert.equal(c.entry.qPage, 0, 'nothing before the first');
  c.press('ArrowDown');
  assert.deepEqual([c.checked(0), c.checked(1)], ['010', '000'], 'Up and Down pick on the question shown');
  const one = card();
  assert.equal(one.press('ArrowRight'), false, 'one question: Right is not the card\'s');
});

test("the question's words, a text box, a key held or a card folded leave the keys alone", () => {
  const c = card();
  assert.equal(c.press('ArrowDown', c.fields[0].legend), false, 'on the question\'s words');
  assert.equal(c.press('ArrowUp', c.fields[0].text), false, 'in a box for words');
  assert.equal(c.press('ArrowDown', c.entry.el, { shiftKey: true }), false, 'with Shift');
  assert.equal(c.press('ArrowDown', c.entry.el, { isComposing: true }), false, 'while composing');
  c.entry.askFolded = true;
  assert.equal(c.press('ArrowDown'), false, 'folded to its head');
  assert.equal(c.checked(), '000');
});

test('chat.js wires the card\'s arrows on a Codex page, leaves Left and Right of a card of several to them there, and an arrow\'s pick does not go on', () => {
  assert.match(PAGE, /if \(AGENT === 'Codex'\) entry\.el\.addEventListener\('keydown', \(e\) => \{ if \(!cxCovered\(entry\.el\)\) cxCardKey\(entry, e\); \}\);/);
  assert.match(PAGE, /\(entry\.ccTabs \? entry\.el : entry\.form\)\.addEventListener\('keydown', \(e\) => \{\n\s*\/\*[^\n]*\*\/\n\s*if \(AGENT === 'Codex' \|\| \(e\.key !== 'ArrowLeft' && e\.key !== 'ArrowRight'\)\) return;/);
  assert.match(PAGE, /if \(!t \|\| t\.type !== 'radio' \|\| !t\.checked \|\| t\.dataset\.other \|\| entry\.qPage >= boxes\.length - 1 \|\| entry\.cxArrowPick\) return;/);
});

test("Enter on one of a Codex question card's buttons is that button's own, as on Codex's card; the other pages' rule is the one it was", () => {
  const block = PAGE.slice(PAGE.indexOf("const can = ask && (ask.ccTabs ? !ask.submit.disabled : !!ask.form.querySelector('input:checked'));"));
  assert.match(block, /^[^\n]*\n(?:\s*\/\*[\s\S]*?\*\/\n)\s*if \(AGENT === 'Codex' && !!ask && !!at && at\.tagName === 'BUTTON' && ask\.el\.contains\(at\)\) return;\n(?:\s*\/\*[\s\S]*?\*\/\n)\s*const ownButton = AGENT !== 'Codex' && !!ask && !!at && at\.tagName === 'BUTTON' && at !== ask\.submit;/,
    'before the card answers: left without preventDefault, so that the button presses itself');
});
