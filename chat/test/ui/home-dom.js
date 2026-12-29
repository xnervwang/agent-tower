// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A stand-in DOM for the sidebar's home page, enough for media/codex-home.js and the parts of media/codex-chrome.js and
 * media/codex-composer.js it builds: the page's own markup (chat/src/host/chat-sidebar.js emptyPage) parsed into
 * elements; selectors of tags, ids, classes and attributes, with :not(), :disabled, :hover and :focus-visible, in lists
 * and with the descendant combinator; events with their capture and bubble phases; the focus; and the boxes a test gives
 * an element (`el.rect`, or `doc.sizer(el)` for the elements it makes as it goes), which getBoundingClientRect,
 * offsetWidth and offsetHeight report.
 *
 * homePage() sets the globals the page script reads (document, window, innerWidth) and returns them with the page's
 * CodexHome made on them, what it posted, and helpers to hover, leave, type and press keys. Its timers are the global
 * ones: a test that needs them turns on node:test's mock timers first. Not a test file, so the runner loads it only
 * through the tests that require it.
 */
const path = require('path');

const VOID = new Set(['br', 'img', 'input', 'meta', 'link', 'hr']);
const RAW = new Set(['script', 'style']);
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
  return Object.prototype.hasOwnProperty.call(ENTITIES, e.toLowerCase()) ? ENTITIES[e.toLowerCase()] : m;
});
const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const ZERO = Object.freeze({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 });
const box = (r) => {
  const left = r.left || 0, top = r.top || 0, width = r.width || 0, height = r.height || 0;
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top };
};

/* ---------- selectors ---------- */

/* One compound selector ("button.home-item:not(:disabled)") as a list of tests. */
function compound(src) {
  const tests = [];
  let s = src;
  while (s) {
    let m;
    if ((m = /^\*/.exec(s))) { /* any */ }
    else if ((m = /^[a-zA-Z][a-zA-Z0-9-]*/.exec(s))) { const t = m[0].toUpperCase(); tests.push((e) => e.tagName === t); }
    else if ((m = /^#([\w-]+)/.exec(s))) { const id = m[1]; tests.push((e) => e.id === id); }
    else if ((m = /^\.([\w-]+)/.exec(s))) { const c = m[1]; tests.push((e) => e.classList.contains(c)); }
    else if ((m = /^\[([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/.exec(s))) {
      const name = m[1], want = m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4];
      tests.push((e) => e.hasAttribute(name) && (want === undefined || e.getAttribute(name) === want));
    } else if ((m = /^:not\(([^()]*(?:\([^()]*\))?[^()]*)\)/.exec(s))) { const inner = compound(m[1]); tests.push((e) => !inner(e)); }
    else if ((m = /^:disabled/.exec(s))) tests.push((e) => !!e.disabled);
    else if ((m = /^:hover/.exec(s))) tests.push((e) => !!e.ownerDocument.hovered && e.contains(e.ownerDocument.hovered));
    else if ((m = /^:focus-visible/.exec(s))) tests.push((e) => e.ownerDocument.activeElement === e && e.ownerDocument.keysFocus);
    else if ((m = /^:focus/.exec(s))) tests.push((e) => e.ownerDocument.activeElement === e);
    else throw new Error(`the stand-in DOM does not know the selector "${src}"`);
    s = s.slice(m[0].length);
  }
  return (e) => e.nodeType === 1 && tests.every((t) => t(e));
}
/* A selector list: each complex selector right to left, its compounds joined by descendants. */
function selector(src) {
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

/* ---------- nodes ---------- */

class Text {
  constructor(doc, t) { this.ownerDocument = doc; this.nodeType = 3; this.data = String(t); this.parentNode = null; }
  get textContent() { return this.data; }
  set textContent(v) { this.data = String(v); }
  remove() { if (this.parentNode) this.parentNode._take(this); }
}

class El {
  constructor(doc, tag) {
    this.ownerDocument = doc;
    this.nodeType = 1;
    this.tagName = String(tag).toUpperCase();
    this.childNodes = [];
    this.parentNode = null;
    this.attrs = new Map();
    this.listeners = [];
    this.dataset = {};
    const st = {};
    Object.defineProperty(st, 'setProperty', { value: (k, v) => { st[k] = String(v); } });
    Object.defineProperty(st, 'removeProperty', { value: (k) => { delete st[k]; } });
    this.style = st;
    this.rect = null;
    this.value = '';
    this.selectionStart = 0;
    this.selectionEnd = 0;
    this.inert = false;
    this.disabled = false;
    this._html = '';
    const self = this;
    const list = () => (self.getAttribute('class') || '').split(/\s+/).filter(Boolean);
    this.classList = {
      add: (...c) => { const l = list(); for (const x of c) if (!l.includes(x)) l.push(x); self.setAttribute('class', l.join(' ')); },
      remove: (...c) => self.setAttribute('class', list().filter((x) => !c.includes(x)).join(' ')),
      toggle: (c, force) => { const on = force === undefined ? !list().includes(c) : !!force; if (on) self.classList.add(c); else self.classList.remove(c); return on; },
      contains: (c) => list().includes(c),
    };
  }
  get id() { return this.getAttribute('id') || ''; }
  set id(v) { this.setAttribute('id', v); }
  get className() { return this.getAttribute('class') || ''; }
  set className(v) { this.setAttribute('class', v); }
  get title() { return this.getAttribute('title') || ''; }
  set title(v) { this.setAttribute('title', v); }
  get type() { return this.getAttribute('type') || ''; }
  set type(v) { this.setAttribute('type', v); }
  get placeholder() { return this.getAttribute('placeholder') || ''; }
  set placeholder(v) { this.setAttribute('placeholder', v); }
  get hidden() { return this.hasAttribute('hidden'); }
  set hidden(v) { if (v) this.setAttribute('hidden', ''); else this.removeAttribute('hidden'); }
  get tabIndex() { return this.hasAttribute('tabindex') ? Number(this.getAttribute('tabindex')) : -1; }
  set tabIndex(v) { this.setAttribute('tabindex', String(v)); }
  setAttribute(k, v) { this.attrs.set(String(k).toLowerCase(), String(v)); }
  getAttribute(k) { const v = this.attrs.get(String(k).toLowerCase()); return v === undefined ? null : v; }
  hasAttribute(k) { return this.attrs.has(String(k).toLowerCase()); }
  removeAttribute(k) { this.attrs.delete(String(k).toLowerCase()); }
  getAttributeNames() { return [...this.attrs.keys()]; }

  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get childElementCount() { return this.children.length; }
  get firstChild() { return this.childNodes[0] || null; }
  get firstElementChild() { return this.children[0] || null; }
  get lastElementChild() { const k = this.children; return k[k.length - 1] || null; }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
  get previousElementSibling() { const p = this.parentNode; if (!p) return null; const k = p.children; return k[k.indexOf(this) - 1] || null; }
  get nextElementSibling() { const p = this.parentNode; if (!p) return null; const k = p.children; const i = k.indexOf(this); return i >= 0 ? k[i + 1] || null : null; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument.documentElement; }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
  set textContent(v) { this.replaceChildren(...(v === '' || v == null ? [] : [new Text(this.ownerDocument, v)])); }
  get innerHTML() { return this._html; }
  set innerHTML(v) { this._html = String(v); this.replaceChildren(...parse(this.ownerDocument, String(v))); }

  _node(n) { return typeof n === 'string' ? new Text(this.ownerDocument, n) : n; }
  _take(n) { const i = this.childNodes.indexOf(n); if (i >= 0) this.childNodes.splice(i, 1); n.parentNode = null; }
  _put(at, nodes) {
    const list = nodes.map((n) => this._node(n));
    for (const n of list) if (n.parentNode) n.parentNode._take(n);
    this.childNodes.splice(at, 0, ...list);
    for (const n of list) n.parentNode = this;
  }
  append(...n) { this._put(this.childNodes.length, n); }
  appendChild(n) { this.append(n); return n; }
  prepend(...n) { this._put(0, n); }
  insertBefore(n, ref) { if (!ref) { this.append(n); return n; } this._put(this.childNodes.indexOf(ref), [n]); return n; }
  replaceChildren(...n) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this.append(...n); }
  remove() { if (this.parentNode) this.parentNode._take(this); }
  before(...n) { const p = this.parentNode; if (!p) return; const list = n.filter((x) => x !== this); for (const x of list) if (x.parentNode) x.parentNode._take(x); p._put(p.childNodes.indexOf(this), list); }
  after(...n) { const p = this.parentNode; if (!p) return; const list = n.filter((x) => x !== this); for (const x of list) if (x.parentNode) x.parentNode._take(x); p._put(p.childNodes.indexOf(this) + 1, list); }
  replaceWith(n) { this.before(n); this.remove(); }
  contains(n) { while (n) { if (n === this) return true; n = n.parentNode; } return false; }
  matches(sel) { return selector(sel)(this); }
  closest(sel) { const t = selector(sel); let n = this; while (n && n.nodeType === 1) { if (t(n)) return n; n = n.parentNode; } return null; }
  querySelectorAll(sel) {
    const t = selector(sel);
    const out = [];
    const walk = (e) => { for (const c of e.children) { if (t(c)) out.push(c); walk(c); } };
    walk(this);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }

  /* Hidden or out of the page, it has no box; else the one the test gave it, or the document's sizer gives it. */
  _shown() { let n = this; while (n && n.nodeType === 1) { if (n.hidden) return false; n = n.parentNode; } return this.isConnected; }
  getBoundingClientRect() {
    const r = this.rect || (typeof this.ownerDocument.sizer === 'function' ? this.ownerDocument.sizer(this) : null);
    return r && this._shown() ? box(r) : { ...ZERO };
  }
  getClientRects() { return this._shown() ? [this.getBoundingClientRect()] : []; }
  get offsetWidth() { return this.getBoundingClientRect().width; }
  get offsetHeight() { return this.getBoundingClientRect().height; }
  setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; }

  focus() {
    const doc = this.ownerDocument;
    if (doc.activeElement === this) return;
    const was = doc.activeElement;
    doc.activeElement = this;
    if (was && was !== doc.body) was.dispatchEvent(doc.event('blur', { bubbles: false }));
    this.dispatchEvent(doc.event('focus', { bubbles: false }));
    this.dispatchEvent(doc.event('focusin'));
  }
  blur() {
    const doc = this.ownerDocument;
    if (doc.activeElement !== this) return;
    doc.activeElement = doc.body;
    this.dispatchEvent(doc.event('blur', { bubbles: false }));
  }
  click() { this.dispatchEvent(this.ownerDocument.event('click', { detail: 1 })); }
  addEventListener(type, fn, opts) { this.listeners.push({ type, fn, capture: opts === true || !!(opts && opts.capture) }); }
  removeEventListener(type, fn, opts) { const capture = opts === true || !!(opts && opts.capture); this.listeners = this.listeners.filter((l) => !(l.type === type && l.fn === fn && l.capture === capture)); }
  dispatchEvent(ev) { return this.ownerDocument._dispatch(this, ev); }
}

/* ---------- markup ---------- */

/* The elements of an HTML fragment, scripts and styles left out. */
function parse(doc, html) {
  const root = new El(doc, 'template');
  const stack = [root];
  const top = () => stack[stack.length - 1];
  let i = 0;
  while (i < html.length) {
    if (html.startsWith('<!--', i)) { const e = html.indexOf('-->', i); i = e < 0 ? html.length : e + 3; continue; }
    if (html[i] === '<' && html[i + 1] === '/') {
      const e = html.indexOf('>', i);
      const name = html.slice(i + 2, e).trim().toUpperCase();
      for (let k = stack.length - 1; k > 0; k--) if (stack[k].tagName === name) { stack.length = k; break; }
      i = e + 1;
      continue;
    }
    if (html[i] === '<' && /[a-zA-Z!]/.test(html[i + 1] || '')) {
      if (html[i + 1] === '!') { i = html.indexOf('>', i) + 1; continue; }
      const m = /^<([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/.exec(html.slice(i));
      if (!m) { top().append(html[i]); i++; continue; }
      const tag = m[1].toLowerCase();
      const el = new El(doc, tag);
      const re = /([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
      let a;
      while ((a = re.exec(m[2]))) {
        const name = a[1].toLowerCase();
        const value = decode(a[2] !== undefined ? a[2] : a[3] !== undefined ? a[3] : a[4] !== undefined ? a[4] : '');
        el.setAttribute(name, value);
        if (name.startsWith('data-')) el.dataset[camel(name.slice(5))] = value;
        if (name === 'disabled') el.disabled = true;
      }
      i += m[0].length;
      if (RAW.has(tag)) { const e = html.toLowerCase().indexOf(`</${tag}`, i); i = e < 0 ? html.length : html.indexOf('>', e) + 1; continue; }
      top().append(el);
      if (!m[3] && !VOID.has(tag)) stack.push(el);
      continue;
    }
    const e = html.indexOf('<', i + 1);
    const text = html.slice(i, e < 0 ? html.length : e);
    if (top().tagName === 'TEXTAREA') top().value += decode(text);
    else top().append(decode(text));
    i = e < 0 ? html.length : e;
  }
  return [...root.childNodes];
}

/* ---------- the document and the window ---------- */

class Doc {
  constructor() {
    this.nodeType = 9;
    this.listeners = [];
    this.hovered = null;
    this.keysFocus = false;
    this.documentElement = new El(this, 'html');
    this.body = new El(this, 'body');
    this.documentElement.append(this.body);
    this.activeElement = this.body;
    this.defaultView = null;
  }
  createElement(tag) { return new El(this, tag); }
  createElementNS(ns, tag) { return new El(this, tag); }
  createTextNode(t) { return new Text(this, t); }
  getElementById(id) { return this.documentElement.querySelector(`#${id}`); }
  querySelector(sel) { return this.documentElement.querySelector(sel); }
  querySelectorAll(sel) { return this.documentElement.querySelectorAll(sel); }
  addEventListener(type, fn, opts) { this.listeners.push({ type, fn, capture: opts === true || !!(opts && opts.capture) }); }
  removeEventListener(type, fn, opts) { const capture = opts === true || !!(opts && opts.capture); this.listeners = this.listeners.filter((l) => !(l.type === type && l.fn === fn && l.capture === capture)); }
  event(type, more = {}) {
    const ev = { type, bubbles: true, detail: 0, key: '', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, clientX: 0, clientY: 0, relatedTarget: null, defaultPrevented: false, ...more };
    ev.preventDefault = () => { ev.defaultPrevented = true; };
    ev.stopPropagation = () => { ev.stopped = true; };
    ev.stopImmediatePropagation = () => { ev.stopped = true; ev.stoppedNow = true; };
    return ev;
  }
  /* Capture from the document down to the target, then the target and, for an event that bubbles, up to the document. */
  _dispatch(target, ev) {
    ev.target = target;
    const up = [];
    for (let n = target; n; n = n.parentNode) up.push(n);
    up.push(this);
    const run = (node, capture, atTarget) => {
      ev.currentTarget = node;
      for (const l of [...node.listeners]) {
        if (l.type !== ev.type || (!atTarget && l.capture !== capture)) continue;
        l.fn.call(node, ev);
        if (ev.stoppedNow) return;
      }
    };
    for (let k = up.length - 1; k > 0 && !ev.stopped; k--) run(up[k], true, false);
    if (!ev.stopped) run(target, false, true);
    if (ev.bubbles) for (let k = 1; k < up.length && !ev.stopped; k++) run(up[k], false, false);
    return !ev.defaultPrevented;
  }
}

function makeWindow(doc, width) {
  const listeners = [];
  const win = {
    document: doc,
    innerWidth: width,
    innerHeight: 800,
    addEventListener: (type, fn) => listeners.push({ type, fn }),
    removeEventListener: (type, fn) => { const i = listeners.findIndex((l) => l.type === type && l.fn === fn); if (i >= 0) listeners.splice(i, 1); },
    fire: (type) => { for (const l of listeners.filter((x) => x.type === type)) l.fn({ type }); },
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (t) => clearTimeout(t),
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  };
  doc.defaultView = win;
  return win;
}

/* The home page's body as chat-sidebar.js draws it: its settings button, the message box with its toolbar, the popup. */
function homeMarkup() {
  const sidebar = require(path.join(__dirname, '..', '..', 'src', 'host', 'chat-sidebar.js'));
  const html = sidebar.emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  const from = html.indexOf('<body>') + '<body>'.length;
  const to = html.indexOf('</body>');
  return { html: html.slice(from, to), icons: iconsOf(html) };
}
/* The icons the page gives media/codex-home.js (chat-sidebar.js ICONS), as its own script passes them. */
function iconsOf(html) {
  const m = /icons: (\{.*?\}), kit:/.exec(html);
  return m ? JSON.parse(m[1]) : {};
}

/*
 * The page with Codex's part made on it: { doc, win, $, home, sent, box, icons, hover(el), leave(el), type(text, caret),
 * key(k, more), codex(more) }. `width` the page's width; codex() tells the page Codex is the agent, with two approval modes, a model
 * and IDE context on, as the host's homeCodex does.
 */
function homePage({ width = 520 } = {}) {
  const doc = new Doc();
  const win = makeWindow(doc, width);
  global.document = doc;
  global.window = win;
  global.innerWidth = width;
  global.innerHeight = 800;
  const { html, icons } = homeMarkup();
  doc.body.append(...parse(doc, html));
  const $ = (id) => doc.getElementById(id);
  const HOME = require(path.join(__dirname, '..', '..', 'media', 'codex-home.js'));
  const sent = [];
  const api = { postMessage: (m) => sent.push(m) };
  const box = $('homeInput');
  const home = HOME.create({ api, box, icons, kit: () => null });
  const hover = (el) => { const was = doc.hovered; doc.hovered = el; if (was && was !== el) was.dispatchEvent(doc.event('mouseleave', { bubbles: false })); el.dispatchEvent(doc.event('mouseenter', { bubbles: false })); };
  const leave = (el) => { if (doc.hovered && el.contains(doc.hovered)) doc.hovered = null; el.dispatchEvent(doc.event('mouseleave', { bubbles: false })); };
  const type = (text, caret = text.length) => { box.focus(); box.value = text; box.setSelectionRange(caret, caret); box.dispatchEvent(doc.event('input')); };
  const key = (k, more = {}) => { const target = doc.activeElement || doc.body; const ev = doc.event('keydown', { key: k, ...more }); target.dispatchEvent(ev); return ev; };
  const MODES = [{ value: 'ask', name: 'Ask for approval', description: 'Ask before actions' }, { value: 'auto-review', name: 'Approve for me', description: 'Auto-review' },
    { value: 'full-access', name: 'Full access', description: 'No approvals' }];
  const MODEL = { model: 'codex/gpt-5.5', effort: 'high', def: null, models: [{ id: 'codex/gpt-5.5', name: 'GPT-5.5', efforts: ['low', 'medium', 'high', 'xhigh'], defaultEffort: 'medium' }] };
  const codex = (more = {}) => home.onMessage({ type: 'homeCodex', on: true, modes: MODES, mode: 'ask', title: 'How should Codex actions be approved?', learn: true, model: MODEL, ide: true,
    tools: { info: true, sound: { shown: true, on: true } }, ...more });
  return { doc, win, $, home, sent, box, icons, hover, leave, type, key, codex, HOME };
}

module.exports = { homePage, parse, selector, Doc, El };
