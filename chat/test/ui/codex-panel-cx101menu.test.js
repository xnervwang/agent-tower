// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The menus and hover boxes of a Codex page as Codex's own page draws them:
 *
 *   the approval mode's menu    two 0.5px rings of the foreground at 8% and Codex's extra large shadow (8px down, 16px
 *                               soft, 12% black) round its 90% surface, which blurs what it stands over by 8px; its
 *                               question on 16px lines (media/codex-chrome.css .cx-pop.cx-modes)
 *   Codex's hover boxes         the other way round in a light theme and a high contrast light one: the theme's
 *                               foreground for the ground, the dropdowns' colour for the words (.cx-tip.cx-tip-codex)
 *   the goal bar's buttons      their hover 6px clear of the bar's top edge (media/codex-chrome.js goalTipGap)
 *   the speed menu              kept inside the page where it would end past the page's right edge (speedMenuLeft)
 *   the /mcp list               its servers' rows with no icon before the name, as Codex's (mcpMenuRows, menuBox)
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');

const ROOT = path.join(__dirname, '..', '..');
const CHROME = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.css'), 'utf8');

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of every rule whose selector list is `sel`, one after the other, or null. */
function rule(css, sel) {
  const all = [...String(css || '').matchAll(new RegExp(`(?:^|\\n)[ \\t]*${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
  return all.length ? all.join('') : null;
}
/* A declaration's value, its lines joined, the last one where it is given more than once. */
function value(body, prop) {
  const all = body ? [...body.matchAll(new RegExp(`(?:^|[\\s;])${quoted(prop)}:\\s*([^;]+);`, 'g'))] : [];
  return all.length ? all[all.length - 1][1].replace(/\s+/g, ' ').trim() : null;
}

/* ---- the approval mode's menu ---- */

test('codex-chrome.css: the approval mode menu has Codex\'s two 0.5px rings and its extra large shadow, over an 8px blur', () => {
  const body = rule(CHROME, '.cx-pop.cx-modes');
  assert.ok(body, 'the menu\'s rule');
  assert.equal(value(body, 'border'), '0', 'no border, the rings drawn as shadows');
  const ring = 'color-mix(in oklab, var(--vscode-foreground) 8%, transparent)';
  assert.equal(value(body, 'box-shadow'), `0 0 0 0.5px ${ring}, 0 0 0 0.5px ${ring}, 0 8px 16px -4px rgb(0 0 0 / 0.12)`);
  assert.equal(value(body, 'backdrop-filter'), 'blur(8px)');
  assert.equal(value(body, '-webkit-backdrop-filter'), 'blur(8px)');
  assert.equal(value(body, 'border-radius'), '16px', 'its radius kept');
});

test('codex-chrome.css: the approval mode menu\'s question is 12px on 16px lines, as Codex\'s', () => {
  const body = rule(CHROME, '.cx-pop.cx-modes .cx-pop-title');
  assert.equal(value(body, 'font-size'), '12px');
  assert.equal(value(body, 'line-height'), '16px');
});

/* ---- Codex's hover boxes ---- */

test('codex-chrome.css: in a light and a high contrast light theme Codex\'s hover box is the foreground with the dropdowns\' colour on it', () => {
  const LIGHT = 'body.vscode-light .cx-tip.cx-tip-codex, body.vscode-high-contrast-light .cx-tip.cx-tip-codex';
  const body = rule(CHROME, LIGHT);
  assert.ok(body, 'one rule for both light kinds');
  assert.equal(value(body, 'background'), 'var(--vscode-foreground)');
  assert.equal(value(body, 'color'), 'var(--vscode-dropdown-background, var(--vscode-editor-background))');
  assert.match(value(body, 'border-color'), /var\(--vscode-dropdown-background[^)]*\)\) 5%, transparent\)$/, 'its edge 5% of its words');
  const sub = rule(CHROME, 'body.vscode-light .cx-tip.cx-tip-codex .cx-tip-sub, body.vscode-high-contrast-light .cx-tip.cx-tip-codex .cx-tip-sub');
  assert.equal(value(sub, 'color'), 'color-mix(in oklab, currentColor 90%, transparent)', 'a second line at 90% of the words, not the description colour');
  const key = rule(CHROME, 'body.vscode-light .cx-tip-codex .cx-tip-key.cx-tip-key-tooltip, body.vscode-high-contrast-light .cx-tip-codex .cx-tip-key.cx-tip-key-tooltip');
  assert.equal(value(key, 'background'), 'color-mix(in srgb, currentColor 25%, transparent)', 'the key\'s badge 25% of the words');
  /* A dark theme keeps the dropdowns' colour for the ground. */
  assert.match(value(rule(CHROME, '.cx-tip.cx-tip-codex'), 'background'), /^var\(--vscode-dropdown-background/);
});

test('the goal bar\'s hover ends 6px over the bar\'s top edge, whatever the button\'s place in the bar', () => {
  assert.equal(CH.GOAL_TIP_GAP, 6);
  assert.equal(CH.goalTipGap(406, 400), 12, 'a button 6px down the bar: 6px more from its top');
  assert.equal(CH.goalTipGap(400, 400), 6);
  assert.equal(CH.goalTipGap(410, NaN), 6, 'with no bar, 6px from the button');
  const page = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.js'), 'utf8');
  assert.match(page, /placeAround\(tipBox, target, opts\.gap == null \? aroundGap\(target\) : opts\.gap/, 'a hover put as Codex\'s tooltip takes its gap from aroundGap');
  assert.match(page, /function aroundGap\(target\) \{[\s\S]{0,160}closest\('\.goal-bar'\)[\s\S]{0,120}return goalTipGap\(target\.getBoundingClientRect\(\)\.top, bar\.getBoundingClientRect\(\)\.top\);/,
    'a goal bar button\'s hover is given that gap from the bar\'s top');
});

/* ---- the speed menu ---- */

test('the speed menu is kept inside the page: 1px in from its button where it fits, else shifted to end 7px inside the page', () => {
  assert.equal(CH.PICKER_EDGE, 7);
  assert.equal(CH.speedMenuLeft(40, 233, 786), 41, 'where it fits: 1px in from the button');
  /* A page 390px wide with the speed control at the right of its row: the menu would end at 581. */
  const left = CH.speedMenuLeft(348, 233, 390);
  assert.equal(left, 390 - 7 - 233);
  assert.ok(left + 233 <= 390 - 7, 'its right end inside the page');
  assert.equal(CH.speedMenuLeft(2, 233, 200), 7, 'never nearer the left than the edge');
  assert.equal(CH.speedMenuLeft(348, 233, 0), 349, 'a page of no known width: at the button');
});

/* ---- the /mcp list ---- */

test('the /mcp list\'s rows have no icon, its loading row its spinner', () => {
  const rows = CH.mcpMenuRows({ servers: [{ name: 'ledger', state: 'Enabled', how: 'Auth unsupported' }, { name: 'off_one', state: 'Disabled', how: '' }] });
  assert.deepEqual(rows.map((r) => r.icon), [false, false]);
  assert.equal(CH.mcpMenuRows({ servers: [] })[0].icon, false);
  assert.equal(CH.mcpMenuRows({ error: 'x' })[0].icon, false);
  assert.equal(CH.mcpMenuRows(null)[0].icon, 'loading');
});

/* A page of elements enough for create() and its menus. */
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
  append(...xs) { for (const x of xs) { assert.ok(x != null, 'nothing empty appended'); this.children.push(this.adopt(x)); } }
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
  matches(sel) { return /focus-visible/.test(sel) ? false : matches(this, sel); }
  closest(sel) { for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (matches(n, sel)) return n; return null; }
  getBoundingClientRect() { return { left: 100, top: 400, right: 220, bottom: 422, width: 120, height: 22 }; }
  get offsetWidth() { return 160; }
  get offsetHeight() { return 40; }
  focus() { this.ownerDocument.activeElement = this; }
  get options() { return this.children.filter((c) => c.tagName === 'OPTION'); }
}
function page() {
  const doc = { listeners: {}, activeElement: null };
  doc.createElement = (t) => new El(t, doc);
  doc.body = new El('body', doc);
  doc.getElementById = (id) => doc.body.all().find((e) => e.id === id) || null;
  doc.addEventListener = (type, fn) => { (doc.listeners[type] = doc.listeners[type] || []).push(fn); };
  const win = { listeners: {}, innerWidth: 1000, innerHeight: 800 };
  win.addEventListener = (type, fn) => { (win.listeners[type] = win.listeners[type] || []).push(fn); };
  const mk = (tag, id) => { const e = new El(tag, doc); if (id) e.id = id; return e; };
  const form = mk('form', 'form');
  form.append(mk('button', 'attach'), mk('select', 'mode'), mk('button', 'planToggle'), mk('button', 'ideCtx'), mk('textarea', 'input'));
  doc.body.append(mk('div', 'middle'), form);
  const el = (tag, cls, text) => { const e = new El(tag, doc); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const posted = [];
  const saved = { document: global.document, window: global.window, setTimeout: global.setTimeout, clearTimeout: global.clearTimeout };
  Object.assign(global, { document: doc, window: win, setTimeout: () => 0, clearTimeout: () => {} });
  const chrome = CH.create({ api: { postMessage: (m) => posted.push(m) }, el, icon, form, showNote: () => {}, head: () => ({ status: 'idle' }), caps: () => ({}),
    items: () => [], effort: () => 'medium', hostCommands: () => [], closeCtxBox: () => {}, markdown: () => '', addImageFile: () => {}, repaintModel: () => {} });
  const hear = (data) => { if (chrome.handles(data.type)) chrome.onMessage(data); };
  const pops = () => doc.body.children.filter((c) => c.nodeType === 1 && c.classList.contains('cx-pop'));
  return { chrome, hear, pops, posted, restore: () => Object.assign(global, saved) };
}

test('the opened /mcp list draws each server\'s name first in its row, with no icon before it', () => {
  const p = page();
  try {
    assert.equal(p.chrome.slashPick({ page: true, name: 'mcp' }), true);
    const ask = p.posted.find((m) => m.type === 'cxChromeMcp');
    assert.ok(ask, 'the page asks the host for the list');
    p.hear({ type: 'cxChromeMcp', seq: ask.seq, servers: [{ name: 'broken', state: 'Enabled', how: 'Auth unsupported' }, { name: 'ledger', state: 'Enabled', how: 'Auth unsupported' }] });
    const box = p.pops()[0];
    assert.ok(box && box.classList.contains('cx-mcp'), 'the list is open');
    const items = box.querySelectorAll('.cx-pop-item');
    assert.equal(items.length, 2);
    for (const b of items) {
      assert.equal(b.children[0].className, 'cx-pop-words', `${b.textContent}: its words first`);
      assert.equal(b.querySelectorAll('.codicon').length, 0, `${b.textContent}: no codicon in it`);
    }
  } finally { p.restore(); }
});
