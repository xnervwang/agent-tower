// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex page's hover boxes disappear with their controls (media/codex-chrome.js tip, showTip, watchTip). A box that
 * is showing goes when its control is removed or hidden, as a reply's Auto-review stats button is removed when the log
 * is redrawn, and a box whose delay ends after its control is gone is never drawn. A box whose control stays keeps
 * showing through other changes to the page. While it shows, its control refers to it with aria-describedby, beside
 * any words of the control's own it refers to already. The same holds for the tips the log draws for a button named
 * only by its title (media/codex-timeline.js showTip), such as a reply's … More actions.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const CH = require('../../media/codex-chrome.js');
const CT = require('../../media/codex-timeline.js');

/* Simple selectors (tag, #id, .classes, [attr]) and descendant selectors, enough for create() and the log. */
function matchPart(e, sel) {
  const m = /^([a-z]+)?(#[\w-]+)?((?:\.[\w-]+)*)(?:\[([\w-]+)\])?(:not\(:disabled\))?$/i.exec(sel.trim());
  if (!m || e.nodeType !== 1) return false;
  if (m[1] && e.tagName !== m[1].toUpperCase()) return false;
  if (m[2] && e.id !== m[2].slice(1)) return false;
  for (const c of (m[3] || '').split('.').filter(Boolean)) if (!e.classList.contains(c)) return false;
  if (m[4] && !(m[4].startsWith('data-') ? m[4].slice(5) in e.dataset : e.hasAttribute(m[4]))) return false;
  if (m[5] && e.disabled) return false;
  return true;
}
function matchOne(e, sel) {
  const parts = sel.trim().split(/\s+/);
  if (!matchPart(e, parts.pop())) return false;
  let n = e.parentNode;
  while (parts.length) {
    while (n && n.nodeType === 1 && !matchPart(n, parts[parts.length - 1])) n = n.parentNode;
    if (!n || n.nodeType !== 1) return false;
    parts.pop();
    n = n.parentNode;
  }
  return true;
}
const matches = (e, sel) => sel.split(',').some((s) => matchOne(e, s));
class Text {
  constructor(t) { this.nodeType = 3; this.textContent = String(t); this.parentNode = null; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
}
class El {
  constructor(tag, doc) {
    Object.assign(this, { tagName: tag.toUpperCase(), ownerDocument: doc, nodeType: 1, children: [], parentNode: null, attrs: {}, dataset: {}, listeners: {},
      className: '', hidden: false, disabled: false, type: '', id: '', value: '', title: '', _html: '' });
    this.style = { setProperty() {} };
  }
  get classList() {
    const set = () => new Set(this.className.split(/\s+/).filter(Boolean));
    const put = (s) => { this.className = [...s].join(' '); };
    return { add: (...c) => { const s = set(); c.forEach((x) => s.add(x)); put(s); }, remove: (...c) => { const s = set(); c.forEach((x) => s.delete(x)); put(s); },
      toggle: (c, on) => { const s = set(); const want = on === undefined ? !s.has(c) : !!on; if (want) s.add(c); else s.delete(c); put(s); return want; },
      contains: (c) => set().has(c) };
  }
  adopt(x) { const n = typeof x === 'string' ? new Text(x) : x; if (n.parentNode) n.parentNode.removeChild(n); n.parentNode = this; return n; }
  append(...xs) { for (const x of xs) this.children.push(this.adopt(x)); }
  appendChild(x) { this.append(x); return x; }
  prepend(...xs) { this.children.unshift(...xs.map((x) => this.adopt(x))); }
  insertBefore(n, ref) { const k = this.adopt(n); const i = ref ? this.children.indexOf(ref) : -1; if (i < 0) this.children.push(k); else this.children.splice(i, 0, k); return n; }
  removeChild(n) { const i = this.children.indexOf(n); if (i >= 0) this.children.splice(i, 1); n.parentNode = null; return n; }
  replaceChildren(...xs) { for (const c of [...this.children]) c.parentNode = null; this.children = []; this.append(...xs); }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  get firstChild() { return this.children[0] || null; }
  get firstElementChild() { return this.children.find((c) => c.nodeType === 1) || null; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument.body; }
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  get textContent() { return this.children.map((c) => c.textContent).join(''); }
  set textContent(t) { this.replaceChildren(); if (t !== '' && t != null) this.append(String(t)); }
  set innerHTML(h) { this.replaceChildren(); this._html = String(h); }
  get innerHTML() { return this._html; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  hasAttribute(k) { return k in this.attrs; }
  removeAttribute(k) { delete this.attrs[k]; if (k === 'title') this.title = ''; }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  fire(type, more = {}) {
    const ev = { type, target: this, currentTarget: this, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, stopImmediatePropagation() {}, ...more };
    for (const fn of this.listeners[type] || []) fn(ev);
    return ev;
  }
  click() { this.fire('click', { detail: 1 }); }
  all() { const out = []; const walk = (n) => { for (const c of n.children) if (c.nodeType === 1) { out.push(c); walk(c); } }; walk(this); return out; }
  querySelectorAll(sel) { return this.all().filter((e) => matches(e, sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  /* Keyboard focus (:focus-visible) while the page's `keys` flag is set, as after Esc closes a dialog. */
  matches(sel) { return /focus-visible/.test(sel) ? !!this.ownerDocument.keys : matches(this, sel); }
  closest(sel) { for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (matches(n, sel)) return n; return null; }
  getClientRects() {
    if (!this.isConnected) return [];
    for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (n.hidden || n.classList.contains('narrow-gone')) return [];
    return [{ left: 100, top: 400, right: 220, bottom: 422 }];
  }
  getBoundingClientRect() { return { left: 100, top: 400, right: 220, bottom: 422, width: 120, height: 22 }; }
  get offsetWidth() { return 160; }
  get offsetHeight() { return 40; }
  focus() { this.ownerDocument.activeElement = this; this.fire('focus'); }
  get options() { return this.children.filter((c) => c.tagName === 'OPTION'); }
}

/* A Codex conversation's page whose log has one reply, in a turn where auto-review rejected one command. The test
   controls the page's timers and MutationObservers: run() fires the timers that are due, and changed(node) notifies the
   observers watching `node`, or an ancestor with subtree, that it changed. */
function page() {
  const doc = { listeners: {}, activeElement: null, keys: false };
  doc.createElement = (t) => new El(t, doc);
  doc.body = new El('body', doc);
  doc.getElementById = (id) => doc.body.all().find((e) => e.id === id) || null;
  doc.querySelectorAll = (sel) => doc.body.querySelectorAll(sel);
  doc.querySelector = (sel) => doc.body.querySelector(sel);
  doc.addEventListener = (type, fn) => { (doc.listeners[type] = doc.listeners[type] || []).push(fn); };
  doc.removeEventListener = (type, fn) => { doc.listeners[type] = (doc.listeners[type] || []).filter((f) => f !== fn); };
  const win = { listeners: {}, innerWidth: 1000, innerHeight: 800 };
  win.addEventListener = (type, fn) => { (win.listeners[type] = win.listeners[type] || []).push(fn); };
  const mk = (tag, id) => { const e = new El(tag, doc); if (id) e.id = id; return e; };
  const form = mk('form', 'form');
  form.append(mk('button', 'attach'), mk('select', 'mode'), mk('button', 'planToggle'), mk('button', 'ideCtx'), mk('textarea', 'input'));
  const log = mk('div', 'log');
  const reply = () => {
    const msg = mk('div');
    msg.className = 'msg assistant';
    msg.dataset.id = 'r1';
    const acts = mk('div');
    acts.className = 'reply-acts';
    const more = mk('button');
    more.className = 'reply-act reply-more';
    acts.append(more);
    msg.append(acts);
    return msg;
  };
  log.append(reply());
  doc.body.append(mk('div', 'middle'), log, form);
  const el = (tag, cls, text) => { const e = new El(tag, doc); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  let seq = 0;
  const timers = new Map();
  const observers = new Set();
  class Observer {
    constructor(fn) { this.fn = fn; this.target = null; this.opts = null; }
    observe(target, opts) { this.target = target; this.opts = opts || {}; observers.add(this); }
    disconnect() { observers.delete(this); }
  }
  const saved = { document: global.document, window: global.window, setTimeout: global.setTimeout, clearTimeout: global.clearTimeout, MutationObserver: global.MutationObserver };
  Object.assign(global, { document: doc, window: win, setTimeout: (fn) => { timers.set(++seq, fn); return seq; }, clearTimeout: (id) => { timers.delete(id); }, MutationObserver: Observer });
  const chrome = CH.create({ api: { postMessage: () => {} }, el, icon, form, showNote: () => {}, head: () => ({ status: 'idle' }), caps: () => ({}),
    items: () => [{ id: 'r1', kind: 'assistant', turn: 't1' }], busy: () => false, effort: () => 'medium', hostCommands: () => [], closeCtxBox: () => {}, markdown: () => '',
    addImageFile: () => {}, repaintModel: () => {} });
  const hear = (data) => { if (chrome.handles(data.type)) chrome.onMessage(data); };
  const run = () => { for (const [id, fn] of [...timers]) { timers.delete(id); fn(); } };
  const changed = (node) => {
    for (const o of [...observers]) if (o.target === node || (o.opts.subtree && o.target.contains(node))) o.fn([{ type: 'childList', target: node }], o);
  };
  const tips = () => doc.body.children.filter((c) => c.nodeType === 1 && c.classList.contains('cx-tip'));
  const review = (n) => hear({ type: 'cxChromeTurnExtras', turns: [{ turnId: 't1', autoReview: { rejectedCount: n } }] });
  return { doc, win, log, reply, hear, run, changed, tips, review, el, restore: () => Object.assign(global, saved) };
}

test('a reply\'s Auto-review stats hover, shown for keyboard focus, goes once the log is redrawn without the button', () => {
  const p = page();
  try {
    p.review(1);
    const btn = p.log.querySelector('.cx-review-btn');
    assert.ok(btn, 'the reply has its Auto-review stats button');
    assert.equal(btn.getAttribute('aria-label'), 'Auto-review stats (1 rejected)');
    p.doc.keys = true;
    btn.focus();
    assert.equal(p.tips().length, 1, 'its hover shows for keyboard focus');
    assert.equal(p.tips()[0].textContent, 'Auto-review stats (1 rejected)');
    p.log.replaceChildren();
    p.changed(p.log);
    assert.equal(p.tips().length, 0, 'redrawing the log without the button takes its hover away');
  } finally { p.restore(); }
});

test('the hover also goes when the button is removed because its turn has no rejection left', () => {
  const p = page();
  try {
    p.review(1);
    const btn = p.log.querySelector('.cx-review-btn');
    const acts = btn.parentNode;
    btn.fire('mouseenter');
    p.run();
    assert.equal(p.tips().length, 1, 'the hover shows after the pointer rests on it');
    p.review(0);
    assert.equal(p.log.querySelector('.cx-review-btn'), null, 'the button is taken out');
    p.changed(acts);
    assert.equal(p.tips().length, 0, 'and its hover with it');
  } finally { p.restore(); }
});

test('a showing hover box goes when its control is hidden, by a change to the page or by a resize', () => {
  const p = page();
  try {
    p.review(1);
    const btn = p.log.querySelector('.cx-review-btn');
    const msg = btn.closest('[data-id]');
    p.doc.keys = true;
    btn.focus();
    assert.equal(p.tips().length, 1);
    msg.hidden = true;
    p.changed(msg);
    assert.equal(p.tips().length, 0, 'hiding the reply takes the hover away');
    msg.hidden = false;
    btn.fire('blur');
    btn.focus();
    assert.equal(p.tips().length, 1, 'shown again once the reply is back');
    p.doc.body.classList.add('narrow-gone');
    for (const fn of p.win.listeners.resize || []) fn({ type: 'resize' });
    assert.equal(p.tips().length, 0, 'a resize that hides the control takes the hover away');
  } finally { p.restore(); }
});

test('a hover is not drawn when its control is removed or hidden before its delay ends', () => {
  const p = page();
  try {
    p.review(1);
    let btn = p.log.querySelector('.cx-review-btn');
    btn.fire('mouseenter');
    btn.closest('[data-id]').hidden = true;
    p.run();
    assert.equal(p.tips().length, 0, 'not for a hidden control');
    btn.closest('[data-id]').hidden = false;
    btn.fire('mouseenter');
    p.log.replaceChildren();
    p.run();
    assert.equal(p.tips().length, 0, 'nor for one taken out');
  } finally { p.restore(); }
});

test('a hover box stays through other changes to the page while its control stays shown', () => {
  const p = page();
  try {
    p.review(1);
    const btn = p.log.querySelector('.cx-review-btn');
    p.doc.keys = true;
    btn.focus();
    assert.equal(p.tips().length, 1);
    p.log.append(p.reply());
    p.changed(p.log);
    for (const fn of p.win.listeners.resize || []) fn({ type: 'resize' });
    assert.equal(p.tips().length, 1, 'a new reply in the log and a resize leave it');
    assert.equal(btn.getAttribute('aria-describedby'), p.tips()[0].id, 'still describing its control');
    btn.fire('blur');
    assert.equal(p.tips().length, 0, 'it goes as the focus leaves, as before');
  } finally { p.restore(); }
});

test('a control that words of its own describe is described by its hover box as well while that shows', () => {
  const p = page();
  try {
    p.review(1);
    const btn = p.log.querySelector('.cx-review-btn');
    btn.setAttribute('aria-describedby', 'own-words');
    p.doc.keys = true;
    btn.focus();
    assert.equal(p.tips().length, 1);
    assert.deepEqual(btn.getAttribute('aria-describedby').split(' '), ['own-words', p.tips()[0].id], 'its own words and the hover box');
    btn.fire('blur');
    assert.equal(p.tips().length, 0);
    assert.equal(btn.getAttribute('aria-describedby'), 'own-words', 'its own words stay once the box goes');
  } finally { p.restore(); }
});

/* The page of page() with the log's part of it (media/codex-timeline.js), and a reply whose … button is named only by
   its title, as chat.js draws it; over(node) is the pointer coming onto `node`. */
function withLog() {
  const p = page();
  CT.create({ el: p.el, icon: (n) => p.el('i', `codicon codicon-${n}`), entries: () => [], head: () => null, now: () => 0 });
  const more = p.log.querySelector('.reply-more');
  more.setAttribute('title', 'More actions');
  const over = (node) => { for (const fn of p.doc.listeners.mouseover || []) fn({ type: 'mouseover', target: node }); };
  return { ...p, more, over };
}

test('the tip the log draws for a button named only by its title is described by that button while it shows', () => {
  const p = withLog();
  try {
    p.over(p.more);
    assert.equal(p.tips().length, 1, 'the pointer on … shows its tip');
    const box = p.tips()[0];
    assert.equal(box.textContent, 'More actions');
    assert.ok(box.id, 'the tip has an id');
    assert.equal(p.more.getAttribute('aria-describedby'), box.id, 'and … refers to it');
    p.over(p.doc.body);
    assert.equal(p.tips().length, 0, 'the pointer off … takes the tip away');
    assert.equal(p.more.getAttribute('aria-describedby'), null, 'and … refers to nothing more');
    p.more.setAttribute('aria-describedby', 'own-words');
    p.over(p.more);
    assert.deepEqual(p.more.getAttribute('aria-describedby').split(' '), ['own-words', p.tips()[0].id], 'beside words of the button\'s own');
    p.over(p.doc.body);
    assert.equal(p.more.getAttribute('aria-describedby'), 'own-words');
  } finally { p.restore(); }
});

test('the log\'s tip goes when the log is redrawn without its button, and stays through other changes', () => {
  const p = withLog();
  try {
    p.over(p.more);
    p.log.append(p.reply());
    p.changed(p.log);
    assert.equal(p.tips().length, 1, 'a new reply in the log leaves it');
    p.more.closest('[data-id]').setAttribute('hidden', '');
    p.changed(p.more.closest('[data-id]'));
    assert.equal(p.tips().length, 0, 'hiding the reply takes it away');
    p.more.closest('[data-id]').removeAttribute('hidden');
    p.over(p.more);
    assert.equal(p.tips().length, 1);
    p.log.replaceChildren();
    p.changed(p.log);
    assert.deepEqual(p.tips().map((t) => t.textContent), [], 'redrawing the log without … takes its tip away');
  } finally { p.restore(); }
});
