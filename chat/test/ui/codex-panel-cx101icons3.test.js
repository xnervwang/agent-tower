// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The checks and icons in the menus of a Codex page, apart from the approval mode menu, and in the approval menu of the
 * sidebar's home page are the ones Codex's own page draws, with the same paths in the same viewBox:
 *
 *   Reasoning's list     the effort in use checked with Codex's medium checkmark, 16px at the row's right end and at
 *                        full opacity, the way Codex's slash menu marks a submenu's row
 *                        (media/codex-chrome.js reasoningRows, REASONING_TICK; media/codex-chrome.css .cx-reasoning)
 *   Work in's menu       its Local row led by Codex's laptop and checked with the approval mode menu's checkmark, both
 *                        16px and at 75% opacity until the row is hovered or focused (LOCAL_MARK, TICK_MARK;
 *                        .cx-where-pop)
 *   the home page's      each mode with its icon first and the mode in use checked, as a conversation's page draws its
 *   approval menu        approval menu: the icon 18px, 11px from the popup's left edge and 5px from the name, the check
 *                        16px at the row's end, both at 75% opacity until the row is hovered or focused, Full access in
 *                        Codex's warning colour; no text check (media/codex-home.js openList, MODES_STYLE)
 *
 * Each icon is stored as Codex's viewBox, the number of its paths and a digest of them
 * (test/vscode/chat/lib/cx-icons.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');
const { homePage } = require('./home-dom.js');
const { OFFICIAL, MODE_KEYS, drawing, digest, against } = require('../../../test/vscode/chat/lib/cx-icons.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CHROME = read('media', 'codex-chrome.css');

function isOfficial(svg, key, what) {
  const d = drawing(svg);
  const want = OFFICIAL[key];
  assert.ok(want, `${what}: ${key} is one of Codex's icons`);
  assert.equal(d.viewBox, want.viewBox, `${what}: Codex's frame`);
  assert.equal(d.paths.length, want.paths, `${what}: Codex's paths`);
  assert.equal(digest(d.paths), want.digest, `${what}: the paths Codex's page draws`);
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

/* ---- Reasoning's list ---- */

test("Reasoning's list marks the effort in use with Codex's medium 16px checkmark", () => {
  const d = isOfficial(CH.REASONING_TICK, 'reasoningTick', "Reasoning's check");
  assert.deepEqual([d.width, d.height], ['16', '16']);
  assert.notEqual(against(CH.REASONING_TICK, 'tick').same, true, 'the medium checkmark, not the large one of the approval menu');
  const rows = CH.reasoningRows(EFFORTS.options[0]);
  assert.deepEqual(rows.map((r) => [r.effort, r.current, r.tick === CH.REASONING_TICK]), [['low', false, true], ['medium', true, true], ['high', false, true]]);
});

test("the opened Reasoning list draws Codex's check at the right end of the current row, and no codicon check", () => withPage({}, (p) => {
  p.hear(EFFORTS);
  assert.equal(p.chrome.slashPick({ name: 'reasoning', page: true }), true);
  const box = p.pops()[0];
  assert.ok(box && box.classList.contains('cx-reasoning'), 'the list is marked as Reasoning\'s');
  const items = box.querySelectorAll('.cx-pop-item');
  assert.deepEqual(items.map((b) => !!b.querySelector('.cx-pop-tick')), [false, true, false], 'only the effort in use has a check');
  const cur = items[1];
  const tick = cur.querySelector('.cx-pop-tick');
  assert.equal(cur.children[cur.children.length - 1], tick, 'at the row\'s right end');
  isOfficial(tick.innerHTML, 'reasoningTick', 'the drawn check');
  assert.equal(box.querySelector('.codicon-check'), null, 'no codicon check');
}));

/* ---- Work in's menu ---- */

test("Work in's Local row starts with Codex's laptop and ends with Codex's large checkmark, both 16px", () => withPage({}, (p) => {
  const d = isOfficial(CH.LOCAL_MARK, 'laptop', "Local's laptop");
  assert.deepEqual([d.width, d.height], ['16', '16']);
  isOfficial(CH.TICK_MARK, 'tick', "Local's check");
  const btn = p.doc.body.all().find((e) => e.classList.contains('cx-where-btn'));
  assert.ok(btn, 'Work locally is on the page');
  btn.click();
  const box = p.pops()[0];
  assert.ok(box && box.classList.contains('cx-where-pop'), 'the menu is marked as Work in\'s');
  const row = box.querySelector('.cx-pop-item');
  assert.equal(row.querySelector('.cx-pop-name').textContent, 'Local');
  const elems = row.children.filter((c) => c.nodeType === 1);
  assert.equal(elems[0].className, 'cx-pop-mark', 'the laptop leads the row');
  assert.equal(elems[0].innerHTML, CH.LOCAL_MARK);
  assert.equal(elems[elems.length - 1].className, 'cx-pop-tick', 'the check ends it');
  assert.equal(elems[elems.length - 1].innerHTML, CH.TICK_MARK);
  assert.equal(row.querySelector('.codicon'), null, 'no codicon, neither the computer nor the check');
}));

test('codex-chrome.css: Local\'s laptop and check and Reasoning\'s check 16px, the checks at the row\'s end; Local\'s at 75% opacity until the row is hovered or focused, Reasoning\'s at full opacity', () => {
  const box = rule(CHROME, '.cx-pop.cx-where-pop .cx-pop-mark, .cx-pop.cx-where-pop .cx-pop-tick, .cx-pop.cx-reasoning .cx-pop-tick');
  assert.ok(box, 'one rule sizes the three');
  for (const [p, v] of [['flex', 'none'], ['display', 'inline-flex'], ['width', '16px'], ['height', '16px']]) assert.equal(value(box, p), v, p);
  assert.match(rule(CHROME, '.cx-pop.cx-where-pop .cx-pop-mark svg, .cx-pop.cx-where-pop .cx-pop-tick svg, .cx-pop.cx-reasoning .cx-pop-tick svg') || '', /display: block;/);
  assert.equal(value(rule(CHROME, '.cx-pop.cx-where-pop .cx-pop-tick, .cx-pop.cx-reasoning .cx-pop-tick'), 'margin-left'), 'auto');
  assert.equal(value(rule(CHROME, '.cx-pop.cx-where-pop .cx-pop-mark, .cx-pop.cx-where-pop .cx-pop-tick'), 'opacity'), '0.75');
  assert.equal(value(rule(CHROME, '.cx-pop.cx-where-pop .cx-pop-item:hover:not(:disabled) .cx-pop-mark, .cx-pop.cx-where-pop .cx-pop-item:hover:not(:disabled) .cx-pop-tick,\n'
    + '.cx-pop.cx-where-pop .cx-pop-item:focus-visible .cx-pop-mark, .cx-pop.cx-where-pop .cx-pop-item:focus-visible .cx-pop-tick'), 'opacity'), '1');
  const reasoningOpacity = [...CHROME.matchAll(/(^|\n)([^{}\n][^{}]*)\{([^}]*)\}/g)].filter((m) => /\.cx-reasoning/.test(m[2]) && /opacity/.test(m[3]));
  assert.deepEqual(reasoningOpacity, [], 'no rule dims Reasoning\'s check');
});

/* ---- the home page's approval menu ---- */

const homeRows = (p) => p.$('homePop').querySelectorAll('.home-item');

test("the home page's approval menu shows Codex's icon before each mode and Codex's checkmark on the mode in use, with no text check", () => {
  const p = homePage();
  p.codex();
  p.$('homeMode').click();
  const pop = p.$('homePop');
  assert.ok(pop.classList.contains('home-modes'), 'the popup is marked as the approval menu');
  const rows = homeRows(p);
  assert.deepEqual(rows.map((b) => b.querySelector('.home-name').textContent), ['Ask for approval', 'Approve for me', 'Full access']);
  for (const [i, value] of ['ask', 'auto-review', 'full-access'].entries()) {
    const elems = rows[i].children.filter((c) => c.nodeType === 1);
    assert.equal(elems[0].className, 'home-mark', `${value}: the icon leads the row`);
    const d = isOfficial(elems[0].innerHTML, MODE_KEYS[value], `${value}'s icon`);
    assert.deepEqual([d.width, d.height], ['18', '18'], `${value}: 18px`);
  }
  const ask = rows[0].children.filter((c) => c.nodeType === 1);
  assert.equal(ask[ask.length - 1].className, 'home-tick', 'the row of the mode in use ends with the check');
  isOfficial(ask[ask.length - 1].innerHTML, 'tick', 'the check');
  assert.deepEqual(rows.map((b) => !!b.querySelector('.home-tick')), [true, false, false], 'only the mode in use is checked');
  assert.equal(pop.querySelector('.home-check'), null, 'no text check');
  assert.ok(!pop.textContent.includes('✓'), 'no ✓ in the menu\'s text');
  assert.deepEqual(rows.map((b) => b.classList.contains('warn')), [false, false, true], 'Full access in the warning colour');
});

test("the home page's approval menu moves its check to a mode once it is picked, and the page's other lists keep their own look", () => {
  const p = homePage();
  p.codex({ mode: 'auto-review' });
  p.$('homeMode').click();
  assert.deepEqual(homeRows(p).map((b) => !!b.querySelector('.home-tick')), [false, true, false]);
  homeRows(p)[0].click();
  p.$('homeMode').click();
  assert.deepEqual(homeRows(p).map((b) => !!b.querySelector('.home-tick')), [true, false, false], 'Ask for approval checked after picking it');
  p.$('homeMode').click();
  p.$('homeSettings').click();
  const pop = p.$('homePop');
  assert.ok(!pop.classList.contains('home-modes'), 'the settings list is not the approval menu');
  assert.equal(pop.querySelector('.home-mark'), null);
  assert.equal(pop.querySelector('.home-tick'), null);
});

test("the home page adds the approval menu's style element once, and the menu looks like a conversation page's approval menu", () => {
  const p = homePage();
  p.codex();
  p.$('homeMode').click();
  p.$('homeMode').click();
  p.$('homeMode').click();
  const styles = p.doc.querySelectorAll('style').filter((s) => s.id === 'homeModesStyle');
  assert.equal(styles.length, 1, 'one style element, however often the menu opens');
  const css = styles[0].textContent;
  assert.equal(css, p.HOME.MODES_STYLE);
  const item = lineRule(css, '.home-pop.home-modes .home-item');
  assert.equal(value(item, 'gap'), '5px', '5px between the icon and the name, as the conversation\'s menu');
  assert.equal(value(item, 'align-items'), 'center');
  const mark = lineRule(css, '.home-pop.home-modes .home-mark');
  for (const [k, v] of [['width', '18px'], ['height', '18px'], ['margin-left', '-1px'], ['opacity', '0.75'], ['flex', 'none']]) assert.equal(value(mark, k), v, `the icon's ${k}`);
  const tick = lineRule(css, '.home-pop.home-modes .home-tick');
  for (const [k, v] of [['width', '16px'], ['height', '16px'], ['margin-left', 'auto'], ['opacity', '0.75'], ['flex', 'none']]) assert.equal(value(tick, k), v, `the check's ${k}`);
  assert.equal(value(lineRule(css, '.home-pop.home-modes .home-item:hover:not(:disabled) .home-mark, .home-pop.home-modes .home-item:focus-visible .home-mark,'
    + ' .home-pop.home-modes .home-item:hover:not(:disabled) .home-tick, .home-pop.home-modes .home-item:focus-visible .home-tick'), 'opacity'), '1');
  /* A conversation's menu puts the icon 11px in: the popup's 4px padding and the row's 8px, less the icon's 1px. */
  assert.match(read('src', 'host', 'chat-sidebar.js'), /\.home-pop \{[^}]*padding: 4px;/);
  assert.match(read('src', 'host', 'chat-sidebar.js'), /\.home-item \{[^}]*padding: 5px 8px;/);
  for (const theme of ['vscode-dark', 'vscode-light', 'vscode-high-contrast', 'vscode-high-contrast-light']) {
    const own = lineRule(css, `body.${theme} .home-pop.home-modes .home-item.warn`);
    const conv = rule(CHROME, `body.${theme} .cx-pop.cx-modes .cx-pop-item.warn`);
    assert.ok(own && conv, `${theme}: a warning colour on both pages`);
    assert.equal(value(own, 'color'), value(conv, 'color'), `${theme}: the same warning colour as the conversation's menu`);
  }
  assert.ok(!/[+~]/.test(css.replace(/\([^)]*\)/g, '')), 'no sibling combinators');
});
