// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Reasoning's icon on a Codex page is the 16px brain Codex's own page draws, with the same SVG path and viewBox.
 *
 *   Reasoning's list     each effort's row starts with the brain in a 16px slot. It takes the colour of the row's
 *                        text and has no shading of its own, as the leading icons of Codex's menu rows do
 *                        (media/codex-chrome.js reasoningRows, BRAIN_MARK; media/codex-chrome.css .cx-reasoning)
 *   the slash menu       its Reasoning row starts with the brain in place of the light bulb codicon, 16px, in the
 *                        colour that menu gives the icons of its other rows, or in the highlighted row's colour when
 *                        the row is highlighted (slashRow; .cx-slash-mark)
 *
 * The icon is checked against Codex's viewBox, the number of its paths and a digest of their data
 * (test/vscode/chat/lib/cx-icons.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');
const { OFFICIAL, drawing, digest, against } = require('../../../test/vscode/chat/lib/cx-icons.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CHROME = read('media', 'codex-chrome.css');
const SHARED = read('media', 'chat.css');
const PAGE = read('media', 'chat.js');

function isOfficial(svg, key, what) {
  const d = drawing(svg);
  const want = OFFICIAL[key];
  assert.ok(want, `${what}: ${key} is one of Codex's icons`);
  assert.equal(d.viewBox, want.viewBox, `${what}: Codex's frame`);
  assert.equal(d.paths.length, want.paths, `${what}: Codex's paths`);
  assert.equal(digest(d.paths), want.digest, `${what}: the same paths as Codex's page`);
  assert.equal(against(svg, key).same, true);
  assert.match(svg, /^<svg [^>]*aria-hidden="true"/, `${what}: hidden from a screen reader`);
  return d;
}

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of every rule whose selector list is `sel`, one after the other, or null. */
function rule(css, sel) {
  const all = [...String(css || '').matchAll(new RegExp(`(?:^|\\n)[ \\t]*${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
  return all.length ? all.join('') : null;
}
/* The same for a stylesheet of one rule a line (`sel { decl; decl; }`). */
function lineRule(css, sel) {
  const m = new RegExp(`(?:^|\\n)${quoted(sel)} \\{([^}]*)\\}`).exec(String(css || ''));
  return m ? m[1] : null;
}
function value(body, prop) {
  const all = body ? [...body.matchAll(new RegExp(`(?:^|[\\s;])${quoted(prop)}:\\s*([^;\\n]+);`, 'g'))] : [];
  return all.length ? all[all.length - 1][1].trim() : null;
}

/* ---- a page of elements enough for create() ---- */

function matchOne(e, sel) {
  const m = /^([a-z]+)?(#[\w-]+)?((?:\.[\w-]+)*)(:not\(:disabled\))?$/i.exec(sel.trim());
  if (!m || e.nodeType !== 1) return false;
  if (m[1] && e.tagName !== m[1].toUpperCase()) return false;
  if (m[2] && e.id !== m[2].slice(1)) return false;
  for (const c of (m[3] || '').split('.').filter(Boolean)) if (!e.classList.contains(c)) return false;
  if (m[4] && e.disabled) return false;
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
  append(...xs) { for (const x of xs) if (x != null) this.children.push(this.adopt(x)); }
  appendChild(x) { this.append(x); return x; }
  prepend(...xs) { this.children.unshift(...xs.filter((x) => x != null).map((x) => this.adopt(x))); }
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
  matches(sel) { return /focus-visible/.test(sel) ? !!this.ownerDocument.keys : matches(this, sel); }
  closest(sel) { for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (matches(n, sel)) return n; return null; }
  getBoundingClientRect() { return { left: 100, top: 400, right: 220, bottom: 422, width: 120, height: 22 }; }
  get offsetWidth() { return 160; }
  get offsetHeight() { return 40; }
  focus() { this.ownerDocument.activeElement = this; }
  get options() { return this.children.filter((c) => c.tagName === 'OPTION'); }
}

function page({ items = [] } = {}) {
  const doc = { listeners: {}, activeElement: null, keys: false };
  doc.createElement = (t) => new El(t, doc);
  doc.body = new El('body', doc);
  doc.getElementById = (id) => doc.body.all().find((e) => e.id === id) || null;
  doc.addEventListener = (type, fn) => { (doc.listeners[type] = doc.listeners[type] || []).push(fn); };
  const win = { listeners: {}, innerWidth: 1000, innerHeight: 800, setTimeout: () => 0, clearTimeout() {} };
  win.addEventListener = (type, fn) => { (win.listeners[type] = win.listeners[type] || []).push(fn); };
  const mk = (tag, id, cls = '') => { const e = new El(tag, doc); if (id) e.id = id; e.className = cls; return e; };
  const middle = mk('div', 'middle');
  const form = mk('form', 'form');
  const mode = mk('select', 'mode');
  const attach = mk('button', 'attach');
  const plan = mk('button', 'planToggle');
  plan.append(mk('i', '', 'codicon codicon-checklist'), mk('span', ''));
  const ide = mk('button', 'ideCtx');
  const input = mk('textarea', 'input');
  form.append(attach, mode, plan, ide, input);
  doc.body.append(middle, form);
  const el = (tag, cls, text) => { const e = new El(tag, doc); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const state = { caps: { compact: true }, head: { status: 'idle', contextWindow: 10000, contextUsed: 1000 }, items, hostCommands: [], effort: 'medium' };
  const saved = { document: global.document, window: global.window, setTimeout: global.setTimeout, clearTimeout: global.clearTimeout };
  global.document = doc;
  global.window = win;
  global.setTimeout = () => 0;
  global.clearTimeout = () => {};
  const chrome = CH.create({ api: { postMessage: () => {} }, el, icon, form, showNote: () => {}, head: () => state.head, caps: () => state.caps,
    items: () => state.items, effort: () => state.effort, hostCommands: () => state.hostCommands, closeCtxBox: () => {}, markdown: () => '', addImageFile: () => {}, repaintModel: () => {} });
  const restore = () => Object.assign(global, saved);
  const hear = (data) => { for (const fn of win.listeners.message || []) fn({ data }); if (chrome.handles(data.type)) chrome.onMessage(data); };
  const pops = () => doc.body.children.filter((c) => c.nodeType === 1 && c.classList.contains('cx-pop'));
  return { doc, chrome, state, mode, hear, pops, restore, el };
}
const withPage = (opts, fn) => { const p = page(opts); try { return fn(p); } finally { p.restore(); } };

const EFFORTS = { type: 'options', options: [{ id: 'effort', value: 'medium', values: [{ value: 'low' }, { value: 'medium' }, { value: 'high' }] }] };
const elems = (n) => n.children.filter((c) => c.nodeType === 1);

/* ---- the brain ---- */

test("Reasoning's icon is Codex's 16px brain, and each row of Reasoning's list starts with it", () => {
  const d = isOfficial(CH.BRAIN_MARK, 'brain', "Reasoning's brain");
  assert.deepEqual([d.width, d.height], ['16', '16']);
  assert.match(CH.BRAIN_MARK, /fill="currentColor"/, 'in the colour of the text around it');
  const rows = CH.reasoningRows(EFFORTS.options[0]);
  assert.deepEqual(rows.map((r) => [r.effort, r.mark === CH.BRAIN_MARK]), [['low', true], ['medium', true], ['high', true]]);
});

/* ---- Reasoning's list ---- */

test("each row of the opened Reasoning list starts with Codex's brain and has no codicon", () => withPage({}, (p) => {
  p.hear(EFFORTS);
  assert.equal(p.chrome.slashPick({ name: 'reasoning', page: true }), true);
  const box = p.pops()[0];
  assert.ok(box && box.classList.contains('cx-reasoning'), 'the list is marked as Reasoning\'s');
  const items = box.querySelectorAll('.cx-pop-item');
  assert.equal(items.length, 3);
  for (const b of items) {
    const lead = elems(b)[0];
    assert.equal(lead.className, 'cx-pop-mark', 'the brain comes first in the row');
    isOfficial(lead.innerHTML, 'brain', 'the drawn brain');
  }
  assert.equal(box.querySelector('.codicon'), null, 'no codicon, neither the light bulb nor a check');
}));

/* ---- the slash menu's Reasoning row ---- */

test("chat.js leads a page command's slash row with its icon before codex-chrome.js's slashRow sees it", () => {
  assert.match(PAGE, /const lead = it\.page \? it\.icon \|\| 'symbol-event' : CH \? CH\.slashIcon\(it\) : '';\n\s*if \(grouped \|\| it\.page \|\| CH\) row\.append\(lead \? icon\(lead\) : el\('span', 'menu-icon-space'\)\);\n[^\n]*\n[^\n]*\n[^\n]*\n[^\n]*\n\s*if \(CH\) CH\.slashRow\(it, row\);/);
});

test("on a Codex page every slash row is led by an icon, as Codex's own command list: Codex's own Compact and Init by codex-chrome.js's, any other of Codex's by a blank as wide", () => {
  assert.equal(CH.slashIcon({ name: 'compact' }), 'circle-large-outline', 'Compact: a ring');
  assert.equal(CH.slashIcon({ name: 'init' }), 'file', 'Init: a file');
  assert.equal(CH.slashIcon({ name: 'compact', page: true }), '', 'a page command keeps the host\'s icon');
  assert.equal(CH.slashIcon({ name: 'prompts:triage' }), '', 'another of Codex\'s commands: none, so a blank as wide');
  assert.equal(CH.slashIcon(null), '');
  const shared = /\n\.menu-icon-space \{([^}]*)\}/.exec(SHARED);
  assert.ok(shared && /width: 16px;/.test(shared[1]), 'the blank as wide as a 16px icon');
});

test("codex-composer.css: the slash menu as wide as the message box on a Codex page, as Codex's own command list", () => {
  const css = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'codex-composer.css'), 'utf8');
  assert.equal(value(rule(css, 'body[data-agent="Codex"] #menu[data-kind="slash"]'), 'max-width'), '100%');
});

test("the slash menu's Reasoning row starts with Codex's brain in place of the codicon; other rows keep their codicons", () => withPage({}, (p) => {
  p.hear(EFFORTS);
  /* Builds a page command's slash menu row the way chat.js does (icon, name, description) and passes it to slashRow. */
  const row = (it) => {
    const r = p.el('div', 'menu-item slash page');
    r.append(p.el('i', `codicon codicon-${it.icon}`), p.el('span', 'menu-name', it.name), p.el('span', 'menu-desc', it.description));
    p.chrome.slashRow(it, r);
    return r;
  };
  const r = row({ name: 'reasoning', page: true, description: 'Change the reasoning effort', icon: 'lightbulb' });
  const lead = elems(r)[0];
  assert.equal(lead.className, 'cx-slash-mark', 'the brain comes first in the row');
  isOfficial(lead.innerHTML, 'brain', 'the drawn brain');
  assert.equal(r.querySelector('.codicon-lightbulb'), null, 'no light bulb');
  assert.deepEqual(r.querySelectorAll('.codicon').map((c) => c.className), ['codicon codicon-chevron-right'], 'only the › that marks a row opening its own list');
  assert.equal(r.querySelector('.menu-desc').textContent, 'Medium', 'its description is the effort in use');
  p.chrome.slashRow({ name: 'reasoning', page: true }, r);
  assert.deepEqual([elems(r)[0].className, r.querySelectorAll('.cx-slash-mark').length], ['cx-slash-mark', 1], 'a second call to slashRow adds no second brain');
  const other = row({ name: 'compact', page: true, description: 'Summarize the conversation', icon: 'fold' });
  assert.equal(elems(other)[0].className, 'codicon codicon-fold', 'another command keeps its codicon');
  assert.equal(other.querySelector('.cx-slash-mark'), null);
}));

/* ---- codex-chrome.css ---- */

test('codex-chrome.css: the brain 16px in both places; the slash menu\'s in the colour of that menu\'s other icons, the lit row\'s own once lit; no shade of its own', () => {
  const box = rule(CHROME, '.cx-pop.cx-reasoning .cx-pop-mark, #menu .menu-item.slash .cx-slash-mark');
  assert.ok(box, 'one rule sizes the two');
  for (const [prop, v] of [['flex', 'none'], ['display', 'inline-flex'], ['align-items', 'center'], ['justify-content', 'center'], ['width', '16px'], ['height', '16px']]) assert.equal(value(box, prop), v, prop);
  assert.match(rule(CHROME, '.cx-pop.cx-reasoning .cx-pop-mark svg, #menu .menu-item.slash .cx-slash-mark svg') || '', /display: block;/);
  /* chat.css draws the icons of the menu's other rows in the muted colour, and in the row's own colour once highlighted. */
  assert.equal(value(rule(SHARED, '.menu-item .codicon'), 'color'), 'var(--muted)');
  assert.equal(value(rule(SHARED, '.menu-item.active .codicon'), 'color'), 'inherit');
  assert.equal(value(rule(CHROME, '#menu .menu-item.slash .cx-slash-mark'), 'color'), 'var(--muted)');
  assert.equal(value(rule(CHROME, '#menu .menu-item.slash.active .cx-slash-mark'), 'color'), 'inherit');
  const own = [...CHROME.matchAll(/(^|\n)([^{}\n][^{}]*)\{([^}]*)\}/g)].filter((m) => /\.cx-slash-mark|\.cx-reasoning \.cx-pop-mark/.test(m[2]));
  assert.ok(own.length >= 4);
  assert.deepEqual(own.filter((m) => /\.cx-reasoning \.cx-pop-mark/.test(m[2]) && /opacity|color/.test(m[3])).map((m) => m[2]), [], 'no rule sets the opacity or colour of the list\'s brain, so it takes the colour of the row\'s text');
  assert.deepEqual(own.filter((m) => /opacity/.test(m[3])).map((m) => m[2]), [], 'no rule dims the brain');
  assert.deepEqual(own.filter((m) => /[+~]/.test(m[2].replace(/\/\*[\s\S]*?\*\//g, ''))).map((m) => m[2]), [], 'no sibling selector');
});
