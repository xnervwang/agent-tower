// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A small stand-in for the elements a Codex page draws (media/codex-timeline.js), for the tests of its request cards
 * and its rows: children, classes, attributes, the text in them, listeners, a style and a box on the page.
 */
function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, title: '', _text: '',
    style: {}, tabIndex: -1, type: '', value: '', placeholder: '', disabled: false,
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); },
    set textContent(t) { this._text = String(t); for (const c of this.children) c.parent = null; this.children = []; },
    get parentNode() { return this.parent; },
    get isConnected() { let n = this; while (n.parent) n = n.parent; return n.root === true; },
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return {
        add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); },
        remove: (...c) => { self.className = list().filter((x) => !c.includes(x)).join(' '); },
        toggle: (c, on) => { const has = list().includes(c); const want = on === undefined ? !has : !!on; if (want !== has) self.classList[want ? 'add' : 'remove'](c); return want; },
        contains: (c) => list().includes(c),
      };
    },
    get nextElementSibling() { if (!this.parent) return null; const i = this.parent.children.indexOf(this); return this.parent.children[i + 1] || null; },
    get previousElementSibling() { if (!this.parent) return null; const i = this.parent.children.indexOf(this); return i > 0 ? this.parent.children[i - 1] : null; },
    append(...kids) { for (const k of kids) { if (k.parent) k.remove(); k.parent = this; this.children.push(k); } },
    prepend(...kids) { for (const k of kids.reverse()) { if (k.parent) k.remove(); k.parent = this; this.children.unshift(k); } },
    replaceChildren(...kids) { for (const k of this.children) k.parent = null; this.children = []; this.append(...kids); },
    before(k) { if (!this.parent) return; if (k.parent) k.remove(); k.parent = this.parent; this.parent.children.splice(this.parent.children.indexOf(this), 0, k); },
    after(k) { if (!this.parent) return; if (k.parent) k.remove(); k.parent = this.parent; this.parent.children.splice(this.parent.children.indexOf(this) + 1, 0, k); },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; },
    closest(sel) { for (let x = this; x; x = x.parent) if (matches(x, sel)) return x; return null; },
    querySelector(sel) { const walk = (x) => { for (const c of x.children) { if (matches(c, sel)) return c; const f = walk(c); if (f) return f; } return null; }; return walk(this); },
    dispatchEvent(ev) { for (const fn of (this.listeners[ev.type] || []).slice()) fn(ev); return true; },
    click() { this.dispatchEvent({ type: 'click', target: this, stopPropagation() {}, stopImmediatePropagation() {}, preventDefault() {} }); },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    getBoundingClientRect() { return { left: 40, top: 400, bottom: 420, right: 640, width: 600, height: 20 }; },
    focus() {},
  };
  return e;
}
/* Whether `node` matches one simple selector: `.class`, `tag`, or `tag.class`. */
function matches(node, sel) {
  return String(sel).split(',').map((s) => s.trim()).some((s) => {
    const m = /^([a-z]*)((?:\.[\w-]+)*)$/i.exec(s);
    if (!m) return false;
    if (m[1] && node.tagName !== m[1].toUpperCase()) return false;
    const classes = m[2].split('.').filter(Boolean);
    return classes.every((c) => String(node.className || '').split(/\s+/).includes(c));
  });
}
/* The first element under `node` (or `node` itself) whose class matches `re`. */
function findIn(node, re) {
  if (!node) return undefined;
  if (re.test(node.className || '')) return node;
  for (const c of node.children || []) { const f = findIn(c, re); if (f) return f; }
  return undefined;
}
/* Every element under `node` whose class matches `re`, in order. */
function findAll(node, re, out = []) {
  if (!node) return out;
  for (const c of node.children || []) { if (re.test(c.className || '')) out.push(c); findAll(c, re, out); }
  return out;
}
/* An element as the page makes one: el(tag, cls, text). */
const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (n) => el('span', `codicon codicon-${n}`);
/* Fires the listeners of `type` on `node`, with an event that records whether it was stopped. */
function fire(node, type, extra = {}) {
  const ev = { type, target: node, stopped: false, prevented: false, stopPropagation() { this.stopped = true; }, stopImmediatePropagation() { this.stopped = true; }, preventDefault() { this.prevented = true; }, ...extra };
  for (const fn of (node.listeners[type] || []).slice()) fn(ev);
  return ev;
}
/* A document for the page part: its body, text nodes, and the elements it asks for by id. */
function fakeDocument(ids = {}) {
  const body = el('body');
  body.root = true;
  return { body, createTextNode: (t) => { const n = fakeEl('#text'); n._text = String(t); return n; }, getElementById: (id) => ids[id] || null, addEventListener() {}, documentElement: { dir: '' } };
}

module.exports = { fakeEl, findIn, findAll, el, icon, fire, fakeDocument, matches };
