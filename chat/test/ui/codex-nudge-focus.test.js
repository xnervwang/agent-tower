// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the keyboard goes when Codex's suggestion of Approve for me appears on a Codex conversation's page
 * (media/codex-composer.js, after the third approval by hand): onto Approve for me, so that Enter chooses it, from the
 * message box, which the card hides and takes the place of, as Codex's card does, and from what takes no typed text,
 * such as the log, a button or nothing focused; not from another field the user may be typing in, such as the Find in
 * session bar's field, a rename field or an editable part, where the Enter that ends what they type would put the
 * conversation in Approve for me. For those fields the card follows the rule an approval that comes in follows
 * (media/codex-chrome.js askTakesFocus).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const CX = require('../../media/codex-composer.js');
const CH = require('../../media/codex-chrome.js');
const { SCRIPTS } = require('../../src/ui/page-files.js');

/* A small stand-in for the page's elements: children, classes, attributes, listeners, the text in them, whether it or
   an ancestor is a field that takes typed text as the browser matches TYPED_FIELD, and focus(), which makes it the
   document's focused element. */
const doc = { activeElement: null, addEventListener() {} };
function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, disabled: false,
    title: '', type: '', _text: '', style: {}, editable: false,
    get textContent() { return this._text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
    set innerHTML(t) { this._html = String(t); },
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return {
        add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); },
        remove: (...c) => { self.className = list().filter((x) => !c.includes(x)).join(' '); },
        toggle: (c, on) => { const has = list().includes(c); const want = on === undefined ? !has : !!on; if (want && !has) self.classList.add(c); if (!want && has) self.classList.remove(c); return want; },
        contains: (c) => list().includes(c),
      };
    },
    append(...kids) { for (const k of kids) { if (k && typeof k === 'object') { if (k.parent) k.remove(); k.parent = this; } this.children.push(k); } },
    prepend(...kids) { for (const k of kids.reverse()) { if (k && typeof k === 'object') { if (k.parent) k.remove(); k.parent = this; } this.children.unshift(k); } },
    replaceChildren(...kids) { for (const k of this.children) if (k && typeof k === 'object') k.parent = null; this.children = []; this._text = ''; this.append(...kids); },
    insertBefore(k, ref) { if (k.parent) k.remove(); k.parent = this; const i = this.children.indexOf(ref); if (i < 0) this.children.push(k); else this.children.splice(i, 0, k); },
    before(k) { if (this.parent) this.parent.insertBefore(k, this); },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    get lastChild() { return this.children[this.children.length - 1] || null; },
    get firstChild() { return this.children[0] || null; },
    get previousElementSibling() { const s = this.parent ? this.parent.children : []; const i = s.indexOf(this); return i > 0 ? s[i - 1] : null; },
    get isConnected() { let p = this; while (p.parent) p = p.parent; return !!p.root; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    click() { if (!this.disabled) for (const fn of this.listeners.click || []) fn({ target: this, preventDefault() {}, stopPropagation() {} }); },
    focus() { doc.activeElement = this; },
    closest(sel) {
      assert.equal(sel, CH.TYPED_FIELD, 'the card looks for the fields that take typed text');
      for (let n = this; n; n = n.parent) if (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA' || n.editable) return n;
      return null;
    },
    find(pred) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) return c; const f = c.find(pred); if (f) return f; } return null; },
  };
  return e;
}
const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const byText = (root, t) => root.find((c) => c._text === t);
const byClass = (root, c) => root.find((x) => x.classList.contains(c));
/* The timer the card sets to take the focus has run. */
const settle = () => new Promise((r) => setTimeout(r, 5));

const NUDGE = { id: 'autoReviewNudge:c1', kind: 'other', otherKind: 'autoReviewNudge', at: 1000, title: 'Want fewer approval prompts?',
  text: 'Codex can automatically approve eligible actions while it works. This may use more credits. Approve for me is in the approval mode menu.' };

/* A Codex page as chat.js makes the part: its body, the log, the Find in session bar and its field, the message box
   in its form in the dock; and `at`, what has the focus when the suggestion appears: 'find', 'rename' (a field
   in the header), 'editable' (inside an editable part), 'box', 'log', 'button' or 'nothing'. */
function suggestWith(at, { draft = '' } = {}) {
  const body = el('body');
  body.root = true;
  const log = el('div', 'log');
  const find = el('div', 'find-bar');
  const findField = el('input');
  find.append(findField);
  const rename = el('input', 'rename');
  const editable = el('div', 'editable');
  editable.editable = true;
  const inEditable = el('span');
  editable.append(inEditable);
  const button = el('button', null, 'Stop');
  const dock = el('div', 'dock');
  const form = el('form', 'form');
  const input = el('textarea');
  input.value = draft;
  form.append(input);
  dock.append(form);
  body.append(find, rename, log, editable, button, dock);
  const saved = { document: global.document, self: global.self };
  global.document = { body, createElement: (tag) => fakeEl(tag), addEventListener() {}, get activeElement() { return doc.activeElement; } };
  global.self = global;
  const had = global.CodexChrome;
  global.CodexChrome = CH;
  doc.activeElement = { find: findField, rename, editable: inEditable, box: input, log, button, nothing: body }[at];
  const api = { postMessage() {}, getState: () => ({}), setState() {} };
  const part = CX.create({ api, input, dock, form, el, icon: (name) => el('span', `codicon codicon-${name}`),
    matchName: (lead, n) => el('span', 'menu-name', `${lead}${n}`), showNote() {}, stamp: () => '12:00:00', images: () => false, attachImages() {},
    refresh() {}, openMenu() {}, now: () => 1500 });
  const restore = () => { global.document = saved.document; global.self = saved.self; if (had === undefined) delete global.CodexChrome; else global.CodexChrome = had; };
  part.createOther({}, NUDGE);
  const card = byClass(dock, 'cx-nudge-card');
  return { part, card, approve: card ? byText(card, 'Approve for me') : null, form, input, findField, restore };
}

test('Codex\'s suggestion of Approve for me leaves the keyboard in the Find in session bar, a rename or an editable part', async () => {
  for (const at of ['find', 'rename', 'editable']) {
    const p = suggestWith(at);
    try {
      assert.ok(p.card && p.approve, `${at}: the card is in the dock with Approve for me`);
      assert.equal(p.form.hidden, true, `${at}: in the message box's place`);
      const was = doc.activeElement;
      await settle();
      assert.equal(doc.activeElement, was, `${at}: the focus stays in the field the user types in, so that Enter there does not choose Approve for me`);
      assert.notEqual(doc.activeElement, p.approve, at);
    } finally { p.restore(); }
  }
});

test('Codex\'s suggestion of Approve for me takes the focus from the message box it hides, the log, a button or nothing', async () => {
  for (const [at, draft] of [['box', ''], ['box', 'and then run the tests'], ['log', ''], ['button', ''], ['nothing', '']]) {
    const p = suggestWith(at, { draft });
    try {
      await settle();
      assert.equal(doc.activeElement, p.approve, `${at}${draft ? ' with a draft' : ''}: Approve for me has the focus, so Enter chooses it`);
      if (draft) assert.equal(p.input.value, draft, 'the draft stays in the hidden box');
    } finally { p.restore(); }
  }
});

test('when its card takes the focus, the suggestion checks where the focus is, by the rule an approval follows', async () => {
  /* The user goes to the Find in session bar after the card is drawn and before it takes the focus: it stays there. */
  const p = suggestWith('log');
  try {
    p.findField.focus();
    await settle();
    assert.equal(doc.activeElement, p.findField);
  } finally { p.restore(); }
  /* An approval that comes in leaves the focus in the Find bar's field and in the message box alike; the card still
     takes it from the box, as it takes the box's place where a request does not. */
  assert.equal(CH.askTakesFocus(p.findField, p.input), false);
  assert.equal(CH.askTakesFocus(p.input, p.input), false);
  /* The page loads codex-chrome.js after codex-composer.js; the card looks it up only when it appears. */
  const names = SCRIPTS.map((s) => s[s.length - 1]);
  assert.ok(names.indexOf('codex-composer.js') >= 0 && names.indexOf('codex-chrome.js') > names.indexOf('codex-composer.js'));
});

test('a bar that closes gives the keyboard to Approve for me while the suggestion hides the message box, and leaves it to the box once the box shows', async () => {
  /* The Find in session bar gives the keyboard back to the box it came from as it closes (chat.js boxBack): the box is
     hidden while the card is in its place, so the card's Approve for me takes it, as it would have from the box. */
  const p = suggestWith('find');
  try {
    await settle();
    assert.equal(doc.activeElement, p.findField, 'the suggestion came while the user typed in the Find bar');
    assert.equal(p.part.focusInPlace(), true, 'something in the hidden box\'s place takes the keyboard');
    assert.equal(doc.activeElement, p.approve, 'Approve for me, as the card takes it when it appears');
    p.approve.click();
    assert.equal(p.form.hidden, false, 'once chosen, the box is back');
    p.findField.focus();
    assert.equal(p.part.focusInPlace(), false, 'with the box shown, nothing is in its place');
    assert.equal(doc.activeElement, p.findField, 'and the keyboard is not moved');
  } finally { p.restore(); }
});
