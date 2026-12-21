// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On a Codex page, while a question waits, the arrows and Enter work from the whole page, as Codex's own page registers
 * its card's keys: pressed on the log, on the page or on a control that is not a text field, they act as they would on
 * the card (media/chat.js pageCardKey, layerShown, cxPageArrow, cxPageEnter; Implement this plan? in
 * media/codex-timeline.js), and do nothing while a menu, a list or a dialog is open. Up and Down on a question that
 * takes several answers start from the answer ticked last, as Codex's card does (cxCurrent, cxNoteTick). The model's
 * questions (media/codex-ask.js) take keys only on their own card, since Codex's page turns its page keys off for them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const CT = require('../../media/codex-timeline.js');
const { el, icon, findIn, fire, fakeDocument } = require('./codex-fake-page');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();

/* Whether `n` matches one simple selector: `tag`, `.class`, `[attr]` or `[attr="value"]`, or a tag or class with one
   of those after it. */
function matchOne(n, sel) {
  const m = /^([a-z]*)((?:\.[\w-]+)*)(?:\[([\w-]+)(?:="([^"]*)")?\])?$/i.exec(String(sel).trim());
  if (!m || (!m[1] && !m[2] && !m[3])) return false;
  if (m[1] && n.tagName !== m[1].toUpperCase()) return false;
  if (!m[2].split('.').filter(Boolean).every((c) => String(n.className || '').split(/\s+/).includes(c))) return false;
  if (m[3]) {
    const v = m[3] === 'hidden' && n.hidden ? '' : n.attrs[m[3]];
    if (v === undefined || (m[4] !== undefined && v !== m[4])) return false;
  }
  return true;
}
const matches = (n, sel) => String(sel).split(',').some((s) => matchOne(n, s));

/* A page of stand-in elements: node(tag, cls, { attrs, parent, ... }) with the focus at doc.activeElement. */
function page() {
  const doc = { activeElement: null, all: [] };
  doc.querySelectorAll = (sel) => doc.all.filter((n) => matches(n, sel));
  const node = (tag, cls = '', extra = {}) => {
    const n = { tagName: tag.toUpperCase(), className: cls, attrs: {}, parent: null, dataset: {}, type: '', checked: false, disabled: false, hidden: false, shown: true, ...extra,
      focus() { doc.activeElement = n; },
      closest(sel) { for (let x = n; x; x = x.parent) if (matches(x, sel)) return x; return null; },
      contains(o) { for (let x = o; x; x = x.parent) if (x === n) return true; return false; },
      getClientRects() { return n.shown ? [{}] : []; } };
    doc.all.push(n);
    return n;
  };
  doc.body = node('body');
  return { doc, node };
}
const key = (k, target, more = {}) => {
  const e = { key: k, target, defaultPrevented: false, isComposing: false, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...more,
    preventDefault() { e.defaultPrevented = true; } };
  return e;
};

test('pageCardKey: the arrows and Enter alone are the card\'s from the log, the page or a control, never from a text field', () => {
  const { doc, node } = page();
  const log = node('div', 'log', { parent: doc.body });
  const fold = node('button', 'tool-fold', { parent: log });
  const link = node('a', '', { parent: log, attrs: { href: '#' } });
  const summary = node('summary', '', { parent: log });
  const row = node('div', 'compaction-line', { parent: log, attrs: { role: 'button' } });
  const opens = node('button', '', { parent: doc.body, attrs: { 'aria-haspopup': 'menu' } });
  const box = node('textarea', '', { parent: doc.body });
  const field = node('input', '', { parent: doc.body, type: 'text' });
  const pick = node('select', '', { parent: doc.body });
  const words = node('div', '', { parent: doc.body, attrs: { contenteditable: 'true' }, isContentEditable: true });
  for (const k of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape']) {
    assert.equal(P.pageCardKey(key(k, log), log), true, `${k} on the log`);
    assert.equal(P.pageCardKey(key(k, doc.body), doc.body), true, `${k} on the page`);
    for (const t of [box, field, pick, words]) assert.equal(P.pageCardKey(key(k, t), t), false, `${k} in a ${t.tagName} is typed there`);
  }
  for (const t of [fold, link, summary, row]) {
    assert.equal(P.pageCardKey(key('ArrowDown', t), t), true, `Down on ${t.tagName} is the card's`);
    assert.equal(P.pageCardKey(key('Enter', t), t), false, `Enter on ${t.tagName} is its own`);
  }
  assert.equal(P.pageCardKey(key('ArrowDown', opens), opens), false, 'Down on a button that opens a menu is left to that button');
  assert.equal(P.pageCardKey(key('ArrowUp', opens), opens), true);
  for (const more of [{ shiftKey: true }, { ctrlKey: true }, { metaKey: true }, { altKey: true }, { repeat: true }, { isComposing: true }, { keyCode: 229 }, { defaultPrevented: true }]) {
    assert.equal(P.pageCardKey(key('ArrowDown', log, more), log), false, JSON.stringify(more));
  }
  for (const k of ['1', 'Tab', ' ', 'Home']) assert.equal(P.pageCardKey(key(k, log), log), false, `${k} is not one of them`);
  assert.equal(P.pageCardKey(key('Escape', fold), fold), true, 'Esc on a button is the card\'s, as Codex\'s page leaves only Enter to it');
});

test('layerShown: a dialog, a menu or a list shown on the page, not one in the card or holding it', () => {
  const { doc, node } = page();
  const dock = node('div', 'dock', { parent: doc.body, attrs: { role: 'dialog' } });
  const card = node('div', 'question', { parent: dock });
  node('div', 'q-list', { parent: card, attrs: { role: 'listbox' } });
  assert.equal(P.layerShown(doc, card), false, 'the card\'s own and the one holding it do not count');
  const menu = node('div', 'cx-pop-menu', { parent: doc.body, attrs: { role: 'menu' }, hidden: true });
  assert.equal(P.layerShown(doc, card), false, 'a hidden menu');
  menu.hidden = false;
  menu.shown = false;
  assert.equal(P.layerShown(doc, card), false, 'a menu not drawn');
  menu.shown = true;
  assert.equal(P.layerShown(doc, card), true, 'a menu open');
  menu.attrs.role = 'listbox';
  assert.equal(P.layerShown(doc, card), true, 'a list open');
  const under = node('div', 'cover', { parent: doc.body, hidden: true });
  menu.parent = under;
  assert.equal(P.layerShown(doc, card), false, 'not when the menu is inside a hidden element');
  node('div', 'cx-fb', { parent: doc.body, attrs: { role: 'dialog' } });
  assert.equal(P.layerShown(doc, card), true, 'a dialog open');
});

/* A Codex question card of `questions` questions with `answers` answers each, of `kind` ('radio' or 'checkbox'), and
   Other's text field, beside the log and the message box; cxCardKey, cxPageArrow and cxNoteTick of codex-chat.js run on it, a
   pick noted as its change event notes it. */
function card({ questions = 1, answers = 3, kind = 'radio' } = {}) {
  const { doc, node } = page();
  const log = node('div', 'log', { parent: doc.body });
  const fold = node('button', 'tool-fold', { parent: log });
  const box = node('textarea', '', { parent: doc.body });
  const outside = node('input', '', { parent: doc.body, type: 'text' });
  const el_ = node('div', 'question cc-ask', { parent: doc.body, classList: { contains: (c) => (questions > 1 ? c === 'q-paged' : c === 'q-one') } });
  const form = node('form', 'q-form', { parent: el_ });
  const entry = { el: el_, form, qPage: 0, askFolded: false, sent: false, item: { kind: 'question' } };
  const a = PAGE.indexOf('  function cxShownField(ask) {');
  /* codex-chat.js holds them, cxShownField to cxPageArrow. */
  const b = PAGE.indexOf('\n  }\n', PAGE.indexOf('  function cxPageArrow(', a)) + 4;
  assert.ok(a > 0 && b > a, 'codex-chat.js has cxShownField to cxPageArrow');
  // eslint-disable-next-line no-new-func
  const fns = new Function('AGENT', 'P', 'document', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${PAGE.slice(a, b)}\nreturn { cxCardKey, cxPageArrow, cxNoteTick, cxCurrent };`)('Codex', P, doc);
  const fields = Array.from({ length: questions }, () => {
    const field = node('fieldset', 'q-field', { parent: form });
    const legend = node('legend', '', { parent: field });
    const inputs = Array.from({ length: answers }, () => {
      const label = node('label', 'q-option', { parent: field });
      const i = node('input', '', { parent: label, type: kind });
      i.click = () => {
        if (kind === 'radio') { for (const x of inputs) x.checked = false; i.checked = true; } else i.checked = !i.checked;
        fns.cxNoteTick(entry, i);
      };
      return i;
    });
    const row = node('label', 'q-option q-other-row', { parent: field });
    const pickOther = node('input', '', { parent: row, type: kind, dataset: { other: 'own' } });
    const own = node('input', 'q-other', { parent: row, type: 'text' });
    field.querySelectorAll = (sel) => (sel === '.q-option input' ? [...inputs, pickOther] : sel === 'input' ? [...inputs, pickOther, own] : []);
    field.querySelector = (sel) => (sel === 'input.q-other' ? own : null);
    return { field, legend, inputs, own };
  });
  form.querySelector = (sel) => (sel === '.q-field' || sel === '.q-field:not([hidden])' ? fields[entry.qPage].field : null);
  form.querySelectorAll = (sel) => (sel === '.q-field' ? fields.map((f) => f.field) : []);
  entry.showQuestion = (n) => { entry.qPage = n; };
  let covered = false;
  const press = (k, target = doc.activeElement, more = {}) => {
    const e = key(k, target, more);
    return { taken: fns.cxPageArrow(entry, e, () => covered), prevented: e.defaultPrevented };
  };
  const checked = (q = entry.qPage) => fields[q].inputs.map((i) => (i.checked ? 1 : 0)).join('');
  return { doc, log, fold, box, outside, entry, fields, fns, press, checked, cover: (on) => { covered = on; } };
}

test('from the log, the page or a control in it, Up and Down pick on the waiting card as on the card, the focus staying where it is', () => {
  const c = card();
  c.log.focus();
  assert.deepEqual(c.press('ArrowDown'), { taken: true, prevented: true }, 'the log does not scroll: the key is the card\'s');
  assert.equal(c.checked(), '010', 'from the first answer the card starts on, Down picks the second');
  assert.equal(c.doc.activeElement, c.log, 'the focus stays on the log');
  c.press('ArrowUp');
  assert.equal(c.checked(), '100');
  c.press('ArrowDown', c.doc.body);
  c.press('ArrowDown', c.fold);
  assert.equal(c.checked(), '001', 'from the page and from a button in the log alike');
  c.press('ArrowDown', c.log);
  assert.equal(c.doc.activeElement, c.fields[0].own, 'Down from the last goes into the box for one\'s own answer, as Codex\'s card puts it there');
});

test('Left and Right pressed outside a card of several questions switch between them, the focus going to the card; on a card of one question they are not the card\'s', () => {
  const c = card({ questions: 2 });
  c.log.focus();
  assert.deepEqual(c.press('ArrowRight'), { taken: true, prevented: true });
  assert.deepEqual([c.entry.qPage, c.doc.activeElement], [1, c.entry.el]);
  const one = card();
  one.log.focus();
  assert.deepEqual(one.press('ArrowRight'), { taken: false, prevented: false }, 'the log keeps Right');
});

test('no key from a text field, with a key held or a modifier, on a folded card or while a menu, a list or a dialog is open', () => {
  const c = card();
  for (const t of [c.box, c.outside]) assert.deepEqual(c.press('ArrowDown', t), { taken: false, prevented: false }, `${t.tagName} keeps its arrows`);
  assert.equal(c.press('ArrowDown', c.log, { shiftKey: true }).taken, false);
  assert.equal(c.press('ArrowDown', c.log, { repeat: true }).taken, false);
  c.cover(true);
  assert.deepEqual(c.press('ArrowDown', c.log), { taken: false, prevented: false }, 'a menu open keeps its keys');
  c.cover(false);
  c.entry.askFolded = true;
  assert.equal(c.press('ArrowDown', c.log).taken, false, 'folded to its head');
  assert.equal(c.checked(), '000');
  c.entry.askFolded = false;
  /* A key pressed in the card is handled by the card's own listener (cxCardKey), not the page's. */
  assert.equal(c.press('ArrowDown', c.entry.el).taken, false);
  assert.equal(c.checked(), '000');
});

test('Up and Down on a question of several start from the answer ticked last, by a click or by an arrow, not the last ticked on the card', () => {
  const c = card({ kind: 'checkbox', answers: 4 });
  const [first, , third] = c.fields[0].inputs;
  third.click();
  first.click();
  assert.equal(c.checked(), '1010');
  c.log.focus();
  c.press('ArrowDown');
  assert.equal(c.checked(), '1110', 'Down from the first, ticked last, ticks the second');
  c.press('ArrowDown');
  assert.equal(c.checked(), '1100', 'the second is now the one ticked last: Down unticks the third');
  /* Unticking the last ticked answer makes the one ticked before it the last. */
  const d = card({ kind: 'checkbox', answers: 4 });
  const [a, b, x] = d.fields[0].inputs;
  x.click();
  a.click();
  b.click();
  b.click();
  assert.equal(d.checked(), '1010');
  assert.equal(d.fns.cxCurrent(d.entry, d.fields[0].inputs), 0, 'with the second unticked, the first is the one ticked last');
  d.press('ArrowDown', d.log);
  assert.equal(d.checked(), '1110', 'so Down ticks the second, not the fourth after the third');
  /* An answer that was ticked without the page seeing it counts as ticked earlier than any tick the page saw. */
  const e = card({ kind: 'checkbox', answers: 3 });
  e.fields[0].inputs[2].checked = true;
  assert.equal(e.fns.cxCurrent(e.entry, e.fields[0].inputs), 2);
  e.fields[0].inputs[0].click();
  assert.equal(e.fns.cxCurrent(e.entry, e.fields[0].inputs), 0);
});

test('Enter pressed outside the card answers it from the log, the page or a part that is not a control, as on Codex\'s page; not from a text field, a control, a folded card, or under a menu', () => {
  const a = PAGE.indexOf('  function cxPageEnter(ask, e, at) {');
  const b = PAGE.indexOf('\n  }\n', a);
  assert.ok(a > 0 && b > a, 'chat.js has cxPageEnter');
  let covered = false;
  // eslint-disable-next-line no-new-func
  const cxPageEnter = new Function('P', 'cxCovered', `${PAGE.slice(a, b + 4)}\nreturn cxPageEnter;`)(P, () => covered);
  const { doc, node } = page();
  const log = node('div', 'log', { parent: doc.body });
  const words = node('div', 'md', { parent: log });
  const cardEl = node('div', 'question', { parent: doc.body });
  const inCard = node('label', 'q-option', { parent: cardEl });
  const ask = { el: cardEl, askFolded: false };
  const on = (t, more) => cxPageEnter(ask, key('Enter', t, more), t);
  assert.equal(on(log), true, 'the log');
  assert.equal(on(doc.body), true, 'the page');
  assert.equal(on(words), true, 'a reply\'s words');
  for (const t of [node('textarea'), node('input', '', { type: 'text' }), node('button'), node('a', '', { attrs: { href: '#' } }), node('summary'), node('div', '', { attrs: { role: 'button' } })]) {
    assert.equal(on(t), false, `${t.tagName} ${JSON.stringify(t.attrs)}`);
  }
  assert.equal(on(inCard), false, 'in the card its own rule answers');
  assert.equal(on(log, { shiftKey: true }), false);
  assert.equal(on(log, { repeat: true }), false);
  covered = true;
  assert.equal(on(log), false, 'a menu, a list or a dialog open');
  covered = false;
  ask.askFolded = true;
  assert.equal(on(log), false, 'a folded card');
});

test('chat.js wires the page\'s arrows and Enter to the waiting question on a Codex page only, a waiting request first, and notes every tick', () => {
  assert.match(PAGE, /if \(bgEl\.open && !paneOpen\(\)\) return;[\s\S]*?if \(step\) \{ e\.preventDefault\(\); stepTo\(step\); return; \}\n(?:\s*\/\*[\s\S]*?\*\/\n)\s*if \(LOOK === 'codex' && \/\^Arrow\/\.test\(e\.key\)\) \{\n\s*const asked = openPermission\(\) \? null : dockedAsk\(\);\n\s*const cxArrowKey = hook\('cxPageArrow'\);\n\s*if \(asked && cxArrowKey && cxArrowKey\(asked, e, \(\) => cxCovered\(asked\.el\)\)\) return;\n\s*\}\n/,
    'under the agent map nothing; a request waiting goes first');
  assert.match(PAGE, /const reach = !!ask && !typing && !ownButton && \(LOOK === 'codex' \? \(ask\.el\.contains\(at\) \? !cxCovered\(ask\.el\) : !!cxEnter && cxEnter\(ask, e, at\)\) : at === document\.body \|\| at === log \|\| ask\.el\.contains\(at\)\);/,
    'other pages keep their own rule');
  assert.match(PAGE, /if \(entry\.form\) entry\.form\.addEventListener\('change', \(e\) => cxNoteTick\(entry, e\.target\)\);/);
  assert.match(PAGE, /const picked = cxCurrent\(entry, answers\);\n\s*const at = on >= 0 \? on : picked >= 0 \? picked : single && !ownChosen \? 0 : -1;/);
  assert.match(PAGE, /function cxCovered\(card\) \{\n\s*return !!menu \|\| !infoBox\.hidden \|\| \(bgEl\.open && !paneOpen\(\)\) \|\| !subMenu\.hidden \|\| !ctxBox\.hidden \|\| \(outlineOpen && !outlineEl\.hidden\) \|\| P\.layerShown\(document, card\);/);
  assert.match(PAGE, /pageKey: \(e, card\) => P\.pageCardKey\(e, e\.target\) && !openPermission\(\) && !dockedAsk\(\) && !cxCovered\(card\)/);
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-ask.js'), 'utf8');
  assert.doesNotMatch(SRC, /(?:document|window)\.addEventListener\('keydown'/, 'the model\'s questions take no key of the page');
});

/* Implement this plan? on a stand-in document that keeps its keydown listeners, the page keys passed on through
   `pageKey`. */
function implement(pageKey) {
  const box = el('div', 'implement-ask');
  const yesOld = el('button', 'implement-yes');
  const noOld = el('button', 'implement-no');
  const counts = { yes: 0, no: 0 };
  yesOld.addEventListener('click', () => { counts.yes += 1; });
  noOld.addEventListener('click', () => { counts.no += 1; });
  box.append(el('div', 'implement-q'), yesOld, noOld);
  const input = el('textarea');
  const doc = fakeDocument({ implementAsk: box, planToggle: el('button'), input, composer: el('form') });
  doc.body.append(box);
  const keys = [];
  doc.addEventListener = (type, fn) => { if (type === 'keydown') keys.push(fn); };
  doc.activeElement = doc.body;
  const saved = global.document;
  global.document = doc;
  try { CT.create({ el, icon, entries: () => [], head: () => null, now: () => 0, pageKey }); } finally { global.document = saved; }
  const wrap = findIn(box, /\bcx-impl\b/);
  const words = findIn(box, /\bcx-impl-words\b/);
  wrap.focus = () => { doc.activeElement = wrap; };
  words.focus = () => { doc.activeElement = words; };
  const press = (k, target) => {
    const ev = { type: 'keydown', key: k, target, prevented: false, defaultPrevented: false, preventDefault() { this.prevented = true; this.defaultPrevented = true; }, stopPropagation() {} };
    for (const fn of keys) fn(ev);
    return ev;
  };
  return { box, wrap, words, input, counts, doc, press };
}

test('Implement this plan? takes the arrows and Enter from outside its card, as Codex\'s page has them for its card; not from a text field, a control or under a menu', () => {
  let covered = false;
  const m = implement((e) => P.pageCardKey(e, e.target) && !covered);
  const log = el('div', 'log');
  m.doc.body.append(log);
  m.doc.activeElement = log;
  assert.equal(m.press('ArrowDown', log).prevented, true);
  assert.equal(m.doc.activeElement, m.words, 'Down from the log goes into the box for what to do instead, as on Codex\'s card');
  m.doc.activeElement = log;
  assert.equal(m.press('ArrowUp', log).prevented, true, 'Up is the card\'s: Yes is already picked');
  assert.equal(m.doc.activeElement, log);
  assert.equal(m.press('ArrowLeft', log).prevented, false, 'one question: Left and Right are not the card\'s');
  assert.equal(m.press('Enter', log).prevented, true);
  assert.equal(m.counts.yes, 1, 'Enter from the log implements the plan');
  m.press('Enter', m.doc.body);
  assert.equal(m.counts.yes, 2, 'and from the page');
  for (const t of [el('textarea'), el('input'), el('button')]) {
    m.doc.body.append(t);
    assert.equal(m.press('Enter', t).prevented, false, `not from a ${t.tagName}`);
  }
  covered = true;
  assert.equal(m.press('Enter', log).prevented, false, 'not under a menu, a list or a dialog');
  covered = false;
  m.box.hidden = true;
  assert.equal(m.press('ArrowDown', log).prevented, false, 'not while it is hidden');
  assert.equal(m.counts.yes, 2);
  /* Unless the page passes it on, no key from outside the card. */
  const off = implement(undefined);
  assert.equal(off.press('Enter', off.doc.body).prevented, false);
  assert.equal(off.counts.yes, 0);
});

test('on Implement this plan?\'s card Down moves to the text field and Up from there back to the card with Yes picked; Enter sends the words typed in the field until Up picks Yes', () => {
  const m = implement((e) => P.pageCardKey(e, e.target));
  const log = el('div', 'log');
  m.doc.body.append(log);
  assert.equal(fire(m.wrap, 'keydown', { key: 'ArrowDown', target: m.wrap }).prevented, true);
  assert.equal(m.doc.activeElement, m.words);
  assert.equal(fire(m.wrap, 'keydown', { key: 'ArrowDown', target: m.words }).prevented, false, 'the box keeps Down');
  m.words.value = 'Do it in two steps';
  fire(m.words, 'input');
  const saved = global.document;
  global.document = m.doc;
  try { m.press('Enter', log); } finally { global.document = saved; }
  assert.deepEqual([m.counts.yes, m.counts.no, m.input.value], [0, 1, 'Do it in two steps'], 'Enter from the log sends the words typed, as their answer is the one picked');
  m.words.value = 'Another way';
  fire(m.words, 'input');
  assert.equal(fire(m.wrap, 'keydown', { key: 'ArrowUp', target: m.words }).prevented, true);
  assert.equal(m.doc.activeElement, m.wrap, 'Up in the box puts the focus on the card');
  fire(m.wrap, 'keydown', { key: 'Enter', target: m.wrap });
  assert.deepEqual([m.counts.yes, m.counts.no], [1, 1], 'with Yes picked again, Enter on the card implements the plan');
});
