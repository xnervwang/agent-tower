// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A stand-in DOM for the checks that a part of the page drawn again keeps the nodes a press may be on: elements, text
 * and comments with their children, attributes (data-* through `dataset`, the class through `classList` and
 * `className`, and hidden, title, id, type, disabled, open, tabIndex), a style whose properties are written into its
 * attribute, insertion and removal as the DOM does them, `contains`, `isConnected`, and a querySelector for tags,
 * classes, attributes, the descendant combinator and `:scope >`, and click(), which runs the click listeners of the
 * element and of those around it.
 *
 * A node keeps its own state out of sight, so that Object.keys(node) gives only what the page put on it, as a
 * browser's element does. `detached(node)` says whether the node, or one of its ancestors, was ever taken out of its
 * parent since `watch(node)`: in a browser a press whose target is taken out before the button is let go, moved
 * elsewhere included, gives no click. Not a test file, so the runner loads it only through the tests that require it.
 */

const STATE = new WeakMap();
const of = (n) => STATE.get(n);
/* The nodes being watched, each with whether it was taken out since. */
const watched = new WeakMap();
const watchedNodes = new Set();

function noteTaken(node) {
  for (const n of watchedNodes) {
    if (watched.get(n)) continue;
    for (let x = n; x; x = of(x).parent) if (x === node) { watched.set(n, true); break; }
  }
}

class Node {
  constructor(doc, type) { STATE.set(this, { doc, type, parent: null, kids: [] }); }
  get nodeType() { return of(this).type; }
  get ownerDocument() { return of(this).doc; }
  get parentNode() { return of(this).parent; }
  get parentElement() { const p = of(this).parent; return p && p.nodeType === 1 ? p : null; }
  get childNodes() { return of(this).kids.slice(); }
  get firstChild() { return of(this).kids[0] || null; }
  get lastChild() { const k = of(this).kids; return k[k.length - 1] || null; }
  get nextSibling() { const p = of(this).parent; if (!p) return null; const k = of(p).kids; return k[k.indexOf(this) + 1] || null; }
  get previousSibling() { const p = of(this).parent; if (!p) return null; const k = of(p).kids; return k[k.indexOf(this) - 1] || null; }
  get isConnected() { let n = this; while (of(n).parent) n = of(n).parent; return n === of(this).doc.documentElement; }
  contains(n) { for (let x = n; x; x = of(x).parent) if (x === this) return true; return false; }
  remove() { const p = of(this).parent; if (p) p.removeChild(this); }
  before(...nodes) { const p = of(this).parent; if (!p) return; for (const n of nodes.map((x) => p._node(x))) p.insertBefore(n, this); }
  after(...nodes) { const p = of(this).parent; if (!p) return; const next = this.nextSibling; for (const n of nodes.map((x) => p._node(x))) p.insertBefore(n, next); }
  replaceWith(n) { const p = of(this).parent; if (!p) return; p.insertBefore(p._node(n), this); this.remove(); }
}

class CharacterData extends Node {
  constructor(doc, type, data) { super(doc, type); of(this).data = String(data); }
  get data() { return of(this).data; }
  set data(v) { of(this).data = String(v); }
  get textContent() { return this.nodeType === 8 ? '' : of(this).data; }
  set textContent(v) { of(this).data = String(v); }
  get nodeValue() { return of(this).data; }
}

const REFLECTED = { id: 'id', title: 'title', type: 'type', className: 'class' };
const BOOLEANS = ['hidden', 'disabled', 'open'];

class Element extends Node {
  constructor(doc, tag) {
    super(doc, 1);
    const s = of(this);
    s.tag = String(tag).toUpperCase();
    s.attrs = new Map();
    s.listeners = [];
    const self = this;
    s.dataset = new Proxy({}, {
      get: (_, k) => (typeof k === 'string' ? (self.getAttribute(`data-${dash(k)}`) ?? undefined) : undefined),
      set: (_, k, v) => { self.setAttribute(`data-${dash(k)}`, v); return true; },
      deleteProperty: (_, k) => { self.removeAttribute(`data-${dash(k)}`); return true; },
      has: (_, k) => self.hasAttribute(`data-${dash(k)}`),
      ownKeys: () => [...s.attrs.keys()].filter((a) => a.startsWith('data-')).map((a) => camel(a.slice(5))),
      getOwnPropertyDescriptor: (_, k) => (self.hasAttribute(`data-${dash(k)}`) ? { enumerable: true, configurable: true, value: self.getAttribute(`data-${dash(k)}`) } : undefined),
    });
    const words = () => (self.getAttribute('class') || '').split(/\s+/).filter(Boolean);
    s.classList = {
      add: (...c) => { const l = words(); for (const x of c) if (!l.includes(x)) l.push(x); self.setAttribute('class', l.join(' ')); },
      remove: (...c) => { if (self.hasAttribute('class')) self.setAttribute('class', words().filter((x) => !c.includes(x)).join(' ')); },
      toggle: (c, force) => { const on = force === undefined ? !words().includes(c) : !!force; if (on) s.classList.add(c); else s.classList.remove(c); return on; },
      contains: (c) => words().includes(c),
    };
    const props = new Map();
    const write = () => { if (props.size) self.setAttribute('style', [...props].map(([k, v]) => `${k}: ${v}`).join('; ')); else self.removeAttribute('style'); };
    s.style = new Proxy({}, {
      get: (_, k) => {
        if (k === 'setProperty') return (name, v) => { props.set(String(name), String(v)); write(); };
        if (k === 'removeProperty') return (name) => { props.delete(String(name)); write(); };
        if (k === 'getPropertyValue') return (name) => props.get(String(name)) || '';
        return typeof k === 'string' ? props.get(dash(k)) || '' : undefined;
      },
      set: (_, k, v) => { if (v === '' || v == null) props.delete(dash(String(k))); else props.set(dash(String(k)), String(v)); write(); return true; },
    });
  }
  get tagName() { return of(this).tag; }
  get nodeName() { return of(this).tag; }
  get dataset() { return of(this).dataset; }
  get classList() { return of(this).classList; }
  get style() { return of(this).style; }
  get tabIndex() { return this.hasAttribute('tabindex') ? Number(this.getAttribute('tabindex')) : -1; }
  set tabIndex(v) { this.setAttribute('tabindex', String(v)); }
  getAttribute(k) { const v = of(this).attrs.get(String(k).toLowerCase()); return v === undefined ? null : v; }
  setAttribute(k, v) { of(this).attrs.set(String(k).toLowerCase(), String(v)); }
  removeAttribute(k) { of(this).attrs.delete(String(k).toLowerCase()); }
  hasAttribute(k) { return of(this).attrs.has(String(k).toLowerCase()); }
  toggleAttribute(k, force) { const on = force === undefined ? !this.hasAttribute(k) : !!force; if (on) this.setAttribute(k, ''); else this.removeAttribute(k); return on; }
  getAttributeNames() { return [...of(this).attrs.keys()]; }
  get children() { return of(this).kids.filter((n) => n.nodeType === 1); }
  get firstElementChild() { return this.children[0] || null; }
  get lastElementChild() { const k = this.children; return k[k.length - 1] || null; }
  get nextElementSibling() { const p = of(this).parent; if (!p) return null; const k = p.children; return k[k.indexOf(this) + 1] || null; }
  get previousElementSibling() { const p = of(this).parent; if (!p) return null; const k = p.children; return k[k.indexOf(this) - 1] || null; }
  get textContent() { return of(this).kids.map((n) => n.textContent).join(''); }
  set textContent(v) { this.replaceChildren(...(v === '' || v == null ? [] : [of(this).doc.createTextNode(v)])); }
  _node(n) { return typeof n === 'string' ? of(this).doc.createTextNode(n) : n; }
  insertBefore(n, ref) {
    n = this._node(n);
    if (ref === n) return n;
    if (of(n).parent) of(n).parent.removeChild(n);
    const kids = of(this).kids;
    const at = ref ? kids.indexOf(ref) : -1;
    if (at < 0) kids.push(n); else kids.splice(at, 0, n);
    of(n).parent = this;
    return n;
  }
  appendChild(n) { return this.insertBefore(n, null); }
  append(...nodes) { for (const n of nodes) this.insertBefore(n, null); }
  prepend(...nodes) { const first = this.firstChild; for (const n of nodes) this.insertBefore(n, first); }
  removeChild(n) {
    const kids = of(this).kids;
    const at = kids.indexOf(n);
    if (at < 0) throw new Error('not a child');
    noteTaken(n);
    kids.splice(at, 1);
    of(n).parent = null;
    return n;
  }
  replaceChildren(...nodes) {
    for (const k of of(this).kids.slice()) this.removeChild(k);
    this.append(...nodes);
  }
  addEventListener(type, fn) { of(this).listeners.push({ type, fn }); }
  removeEventListener() {}
  /* A click on the element, its own listeners and then those of the elements around it, as one that bubbles. */
  click() {
    const ev = { type: 'click', target: this, stopped: false, stopPropagation() { this.stopped = true; }, preventDefault() {} };
    for (let n = this; n && n.nodeType === 1 && !ev.stopped; n = n.parentNode) for (const l of of(n).listeners) if (l.type === 'click') l.fn(ev);
  }
  focus() { of(this).doc.activeElement = this; }
  matches(sel) { return matcher(sel)(this); }
  closest(sel) { const t = matcher(sel); for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (t(n)) return n; return null; }
  querySelectorAll(sel) {
    const scoped = /^:scope\s*>\s*(.+)$/.exec(String(sel).trim());
    if (scoped) { const t = matcher(scoped[1]); return this.children.filter((c) => t(c)); }
    const t = matcher(sel);
    const out = [];
    const walk = (e) => { for (const c of e.children) { if (t(c)) out.push(c); walk(c); } };
    walk(this);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}
for (const [prop, attr] of Object.entries(REFLECTED)) {
  Object.defineProperty(Element.prototype, prop, { get() { return this.getAttribute(attr) || ''; }, set(v) { this.setAttribute(attr, v); }, configurable: true });
}
for (const prop of BOOLEANS) {
  Object.defineProperty(Element.prototype, prop, { get() { return this.hasAttribute(prop); }, set(v) { if (v) this.setAttribute(prop, ''); else this.removeAttribute(prop); }, configurable: true });
}

function dash(k) { return String(k).replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`); }
function camel(k) { return String(k).replace(/-([a-z])/g, (_, c) => c.toUpperCase()); }

/* One compound selector (a tag, classes, attributes), or several joined by spaces for descendants, or a list by commas. */
function compound(src) {
  const tests = [];
  let s = src;
  while (s) {
    let m;
    if ((m = /^\*/.exec(s))) { /* any */ } else if ((m = /^[a-zA-Z][a-zA-Z0-9-]*/.exec(s))) { const t = m[0].toUpperCase(); tests.push((e) => e.tagName === t); } else if ((m = /^#([\w-]+)/.exec(s))) { const id = m[1]; tests.push((e) => e.getAttribute('id') === id); } else if ((m = /^\.([\w-]+)/.exec(s))) { const c = m[1]; tests.push((e) => e.classList.contains(c)); } else if ((m = /^\[([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/.exec(s))) {
      const name = m[1];
      const want = m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4];
      tests.push((e) => e.hasAttribute(name) && (want === undefined || e.getAttribute(name) === want));
    } else throw new Error(`the stand-in DOM does not know the selector "${src}"`);
    s = s.slice(m[0].length);
  }
  return (e) => e && e.nodeType === 1 && tests.every((t) => t(e));
}
function matcher(src) {
  const alts = String(src).split(',').map((x) => x.trim()).filter(Boolean).map((one) => one.split(/\s+/).map(compound));
  return (e) => alts.some((parts) => {
    if (!parts[parts.length - 1](e)) return false;
    let at = e.parentNode;
    for (let i = parts.length - 2; i >= 0; i--) {
      while (at && at.nodeType === 1 && !parts[i](at)) at = at.parentNode;
      if (!at || at.nodeType !== 1) return false;
      at = at.parentNode;
    }
    return true;
  });
}

class Document {
  constructor() {
    this.defaultView = null;
    this.documentElement = new Element(this, 'html');
    this.body = new Element(this, 'body');
    this.documentElement.append(this.body);
    this.activeElement = this.body;
  }
  createElement(tag) { return new Element(this, tag); }
  createElementNS(ns, tag) { return new Element(this, tag); }
  createTextNode(t) { return new CharacterData(this, 3, t); }
  createComment(t) { return new CharacterData(this, 8, t); }
  getElementById(id) { return this.documentElement.querySelector(`#${id}`); }
  querySelector(sel) { return this.documentElement.querySelector(sel); }
  querySelectorAll(sel) { return this.documentElement.querySelectorAll(sel); }
  addEventListener() {}
  removeEventListener() {}
}

/* From now on, notes whether `node` is taken out of the document's tree, itself or with an ancestor. */
function watch(node) { watched.set(node, false); watchedNodes.add(node); return node; }
function detached(node) { return watched.get(node) === true; }

module.exports = { Document, watch, detached };
