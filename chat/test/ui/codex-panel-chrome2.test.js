// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Three parts of what a Codex conversation's page has around its log and message box (media/codex-chrome.js):
 *   the foot's heading   "Latest response", only a screen reader's, is there once the log has a row, as Codex's page
 *                        has it in a conversation's thread and not on the page of a new chat
 *   Work locally         a down arrow after its words, as Codex's run location has; Local's hover in its menu is Codex's
 *                        tooltip at the row's right, not a native title
 *   Ctrl+F               opens the page's Find in session bar, as on the other agents' pages (media/claude-find.js): the
 *                        page takes no find of its own, and Find in Conversation's key is the one every chat tab has
 * A page of elements enough for codex-chrome.js create() drives them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const TRUST = fs.readFileSync(path.join(ROOT, 'src', 'host', 'trust-gate.js'), 'utf8');
const PAGE = chatText.script();
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.css'), 'utf8');

/* ---- a page of elements enough for create() ---- */

function matchOne(e, sel) {
  const m = /^([a-z0-9]+)?(#[\w-]+)?((?:\.[\w-]+)*)(:not\(:disabled\))?$/i.exec(sel.trim());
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
      className: '', hidden: false, disabled: false, type: '', id: '', value: '', title: '', tabIndex: -1, _html: '', rect: null, keys: false });
    this.style = { setProperty() {} };
  }
  get classList() {
    const set = () => new Set(this.className.split(/\s+/).filter(Boolean));
    const put = (s) => { this.className = [...s].join(' '); if (this.ownerDocument.changed) this.ownerDocument.changed(this, 'class'); };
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
  after(n) { const p = this.parentNode; if (!p) return; const k = p.adopt(n); p.children.splice(p.children.indexOf(this) + 1, 0, k); }
  get firstChild() { return this.children[0] || null; }
  get firstElementChild() { return this.children.find((c) => c.nodeType === 1) || null; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument.body; }
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  get textContent() { return this.children.map((c) => c.textContent).join(''); }
  set textContent(t) { this.replaceChildren(); if (t !== '' && t != null) this.append(String(t)); }
  set innerHTML(h) { this.replaceChildren(); this._html = String(h); }
  get innerHTML() { return this._html; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); if (k === 'title') this.title = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  hasAttribute(k) { return k in this.attrs; }
  removeAttribute(k) { delete this.attrs[k]; if (k === 'title') this.title = ''; }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  fire(type, more = {}) {
    const ev = { type, target: this, currentTarget: this, detail: 1, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {},
      stopImmediatePropagation() {}, ...more };
    for (const fn of this.listeners[type] || []) fn(ev);
    return ev;
  }
  click() { this.fire('click'); }
  all() { const out = []; const walk = (n) => { for (const c of n.children) if (c.nodeType === 1) { out.push(c); walk(c); } }; walk(this); return out; }
  querySelectorAll(sel) { return this.all().filter((e) => matches(e, sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  matches(sel) { return sel === ':focus-visible' ? this.keys : matches(this, sel); }
  closest(sel) { for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (matches(n, sel)) return n; return null; }
  getBoundingClientRect() { return this.rect || { left: 100, top: 400, right: 220, bottom: 422, width: 120, height: 22 }; }
  getClientRects() { return this.hidden ? [] : [this.getBoundingClientRect()]; }
  scrollIntoView() {}
  get offsetWidth() { return 160; }
  get offsetHeight() { return 40; }
  focus() { this.ownerDocument.activeElement = this; }
  get options() { return this.children.filter((c) => c.tagName === 'OPTION'); }
}

/* The parts of the page create() wires, laid out as src/ui/chat-panel.js writes them: the log and the empty page in
   the middle, the message box in the page's foot. `rows` for a page whose log already has rows (chat.js paintWelcome
   marks the empty page then), `welcome` false for a page without the empty page. */
function page({ rows = false, welcome = true } = {}) {
  const doc = { listeners: {}, activeElement: null, watchers: [] };
  doc.createElement = (t) => new El(t, doc);
  doc.createTextNode = (t) => new Text(t);
  doc.body = new El('body', doc);
  doc.getElementById = (id) => doc.body.all().find((e) => e.id === id) || null;
  doc.querySelectorAll = (sel) => doc.body.querySelectorAll(sel);
  doc.querySelector = (sel) => doc.body.querySelector(sel);
  doc.addEventListener = (type, fn) => { (doc.listeners[type] = doc.listeners[type] || []).push(fn); };
  /* A MutationObserver that hears what it observes once the test says so (flush), so that nothing waits on a timer. */
  const pending = new Set();
  doc.changed = (node, attr) => { for (const w of doc.watchers) if (w.target === node && w.opts.attributes && (!w.opts.attributeFilter || w.opts.attributeFilter.includes(attr))) pending.add(w); };
  class FakeObserver {
    constructor(fn) { this.fn = fn; }
    observe(target, opts) { doc.watchers.push({ target, opts: opts || {}, obs: this }); }
    disconnect() { doc.watchers = doc.watchers.filter((w) => w.obs !== this); }
  }
  const flush = () => { const ws = [...pending]; pending.clear(); for (const w of ws) w.obs.fn([{ type: 'attributes', target: w.target }], w.obs); };
  const win = { listeners: {}, innerWidth: 1000, innerHeight: 800, setTimeout: () => 0, clearTimeout() {} };
  win.addEventListener = (type, fn) => { (win.listeners[type] = win.listeners[type] || []).push(fn); };
  const mk = (tag, id, cls = '') => { const e = new El(tag, doc); if (id) e.id = id; e.className = cls; return e; };
  const middle = mk('div', 'middle');
  const log = mk('main', 'log');
  middle.append(log);
  if (welcome) middle.append(mk('div', 'welcome', rows ? 'log-has-rows' : ''));
  const bottom = mk('footer', 'bottom');
  const form = mk('form', 'composer');
  const tools = mk('div', 'tools');
  const sendGroup = mk('span', '', 'send-group');
  const pick = mk('label', '', 'mode-pick');
  const mode = mk('select', 'mode', 'option');
  for (const [value, name] of [['ask', 'Ask for approval'], ['full-access', 'Full access']]) {
    const o = mk('option');
    o.value = value;
    o.textContent = name;
    mode.append(o);
  }
  mode.value = 'ask';
  pick.append(mode);
  sendGroup.append(pick, mk('button', 'stop', 'send-btn'), mk('button', 'send', 'send-btn'));
  tools.append(mk('button', 'attach', 'tool-btn'), mk('button', 'model'), mk('span', '', 'spacer'), sendGroup);
  form.append(mk('textarea', 'input'), tools);
  bottom.append(mk('div', 'status'), form);
  doc.body.append(middle, mk('div', 'menu'), bottom);
  const el = (tag, cls, text) => { const e = new El(tag, doc); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const sent = [];
  const state = { head: { status: 'idle', title: rows ? 'Fix the test' : '' }, items: rows ? [{ kind: 'user', id: 'u1' }] : [] };
  const saved = { document: global.document, window: global.window, MutationObserver: global.MutationObserver, Node: global.Node };
  global.document = doc;
  global.window = win;
  global.MutationObserver = FakeObserver;
  global.Node = { DOCUMENT_POSITION_FOLLOWING: 4 };
  let chrome = null;
  try {
    chrome = CH.create({ api: { postMessage: (m) => sent.push(m) }, el, icon, form, showNote: () => {}, head: () => state.head, caps: () => ({}),
      items: () => state.items, effort: () => 'medium', hostCommands: () => [], closeCtxBox: () => {}, markdown: () => '', addImageFile: () => {}, repaintModel: () => {} });
  } catch (e) { Object.assign(global, saved); throw e; }
  const restore = () => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete global[k]; else global[k] = v; } };
  const $ = (id) => doc.getElementById(id);
  return { doc, win, chrome, sent, state, restore, $, log, flush };
}
const withPage = (opts, fn) => { const p = page(opts); try { return fn(p); } finally { p.restore(); } };
/* Runs `fn` with the page's timers held, and returns them to run when the test says so. */
function heldTimers(fn) {
  const held = [];
  const was = { set: global.setTimeout, clear: global.clearTimeout };
  global.setTimeout = (cb, ms) => { held.push({ cb, ms }); return held.length; };
  global.clearTimeout = () => {};
  try { fn(); } finally { global.setTimeout = was.set; global.clearTimeout = was.clear; }
  return held;
}

/* ---- the foot's heading only a screen reader sees ---- */

test('"Latest response" is not on the page of a new chat before its first message, as Codex\'s page has none there', () => withPage({}, (p) => {
  const latest = p.doc.body.querySelector('.cx-latest');
  assert.ok(latest, 'the heading is made');
  assert.equal(latest.tagName, 'H4');
  assert.equal(latest.parentNode, p.$('bottom'), 'in the page\'s foot');
  assert.equal(latest.hidden, true, 'hidden while the empty page shows: no heading for a screen reader to land on');
  /* The log's first row: chat.js paintWelcome marks the empty page as it gives way. */
  p.$('welcome').classList.add('log-has-rows');
  p.flush();
  assert.equal(latest.hidden, false, 'there once the log has a row, as Codex\'s thread has it');
  assert.equal(latest.tabIndex, 0, 'and reachable with Shift+Tab');
  assert.equal(latest.textContent, 'Latest response');
  /* A new chat over the same page, as the page's New chat starts: the empty page shows again. */
  p.$('welcome').classList.remove('log-has-rows');
  p.flush();
  assert.equal(latest.hidden, true, 'gone again with the empty page');
}));

test('"Latest response" is there at once on the page of a conversation opened with its history', () => withPage({ rows: true }, (p) => {
  const latest = p.doc.body.querySelector('.cx-latest');
  assert.equal(latest.hidden, false);
  assert.equal(latest.tabIndex, 0);
}));

test('"Latest response" is there on a page without the empty page', () => withPage({ welcome: false }, (p) => {
  assert.equal(p.doc.body.querySelector('.cx-latest').hidden, false);
}));

/* ---- Work locally: Local's hover ---- */

/* Opens Work locally's menu over a folder on `branch` and returns its Local row. */
function localRow(p, branch = 'main') {
  p.chrome.onMessage({ type: 'cxChromeWhere', git: true, branch });
  const btn = p.doc.body.querySelector('.cx-where-btn');
  assert.ok(btn, 'Work locally is drawn');
  btn.click();
  const menu = p.doc.body.querySelector('.cx-pop');
  assert.ok(menu, 'its menu opens');
  const row = menu.querySelectorAll('.cx-pop-item').find((b) => b.textContent === 'Local');
  assert.ok(row, 'with Local in it');
  return row;
}
const tipsOf = (p) => p.doc.body.children.filter((c) => c.nodeType === 1 && c.classList.contains('cx-tip'));

test("Work locally ends with a down arrow, as Codex's run location does, which stays where its words give way", () => withPage({}, (p) => {
  const btn = p.doc.body.querySelector('.cx-where-btn');
  assert.ok(btn, 'Work locally is drawn');
  const last = btn.children[btn.children.length - 1];
  assert.ok(last && last.classList.contains('codicon') && last.classList.contains('codicon-chevron-down'), 'its last part is the arrow of a menu');
  assert.equal(btn.textContent, 'Work locally', 'after its words');
  /* Under 348px its words go, the icons stay: the rule hides only what is not an icon. */
  assert.match(CSS, /@media \(max-width: 348px\) \{\n\s*\.cx-where-btn > span:not\(\.codicon\) \{\n\s*display: none;/);
}));

/* ---- Work locally: giving way to an approval's card on a short page ---- */

test("on a page too short for both, Work locally gives way to a waiting approval's card that cannot show all it holds under the header, and comes back once the card has the room or the approval goes", () => {
  /* A ResizeObserver that reports when the test says so (resized). */
  const sizers = [];
  const was = global.ResizeObserver;
  global.ResizeObserver = class { constructor(fn) { this.fn = fn; this.seen = new Set(); sizers.push(this); } observe(e) { this.seen.add(e); } unobserve(e) { this.seen.delete(e); } disconnect() { this.seen.clear(); } };
  const resized = () => { for (const o of sizers) if (o.seen.size) o.fn([]); };
  const box = (top, bottom) => ({ left: 0, right: 300, top, bottom, width: 300, height: bottom - top });
  try {
    withPage({ rows: true }, (p) => {
      const bottom = p.$('bottom');
      const where = p.doc.body.querySelector('.cx-where');
      assert.ok(where && !where.hidden, 'Work locally is drawn');
      /* A page 300px high, as the short tab of the window step lays it out: its header's foot at 31px, the log from
         the page's top, the bar's top at 144px with Work locally 40px high in it, and at the log's foot the card of an
         approval that holds 225px: shown whole in 106.9px, its 2px of edges included, the rest scrolling in it. */
      const head = new where.constructor('div', p.doc);
      head.id = 'pageHead';
      head.rect = box(0, 31);
      p.doc.body.prepend(head);
      p.log.rect = box(0, 300);
      where.rect = box(244, 284);
      bottom.rect = box(144, 300);
      const card = new where.constructor('div', p.doc);
      card.className = 'permission';
      const lay = (top, foot, inside = foot - top - 2) => { card.rect = box(top, foot); card.clientHeight = inside; card.scrollHeight = 223; };
      lay(37.1, 144);
      p.log.append(card);
      const mark = (on) => { if (on) bottom.setAttribute(CH.APPROVAL_COVERS, ''); else bottom.removeAttribute(CH.APPROVAL_COVERS); p.doc.changed(bottom, CH.APPROVAL_COVERS); p.flush(); };
      const gone = () => bottom.hasAttribute(CH.WHERE_GIVES);
      /* The menu of Work locally is open as the card comes: it closes with the row. */
      p.chrome.onMessage({ type: 'cxChromeWhere', git: true, branch: 'main' });
      p.doc.body.querySelector('.cx-where-btn').click();
      assert.ok(p.doc.body.querySelector('.cx-pop'), 'its menu is open');
      mark(true);
      assert.equal(gone(), true, 'the 225px the card holds are more than the 113px under the header: Work locally gives way');
      assert.equal(p.doc.body.querySelector('.cx-pop'), null, 'and its menu closes with it');
      /* The bar 40px lower without it, the card taller in the room: it stays away. */
      bottom.rect = box(184, 300);
      lay(49.1, 184);
      resized();
      assert.equal(gone(), true, 'with Work locally back the card could still not show all it holds');
      /* A taller page: the card shows all it holds, with room for Work locally under it, which comes back. */
      p.log.rect = box(0, 420);
      bottom.rect = box(304, 420);
      lay(79, 304);
      resized();
      assert.equal(gone(), false, 'room for both');
      /* Laid out with it again, the same page keeps it. */
      bottom.rect = box(264, 420);
      lay(39, 264);
      resized();
      assert.equal(gone(), false, 'the same answer with Work locally there');
      /* A card that shows all it holds but is cut under the header gives it room too. */
      p.log.rect = box(0, 300);
      bottom.rect = box(144, 300);
      lay(15.4, 144, 126.6);
      card.scrollHeight = 126.6;
      resized();
      assert.equal(gone(), true, 'a card cut 15.6px under the header');
      mark(false);
      assert.equal(gone(), false, 'back once no approval covers the box');
      /* A card folded to its title is not the one Work locally gives way to, even with the bar marked. */
      card.classList.add('folded');
      mark(true);
      assert.equal(gone(), false, 'not for a folded card');
      card.classList.remove('folded');
      mark(false);
      /* Where there is no Work locally (a new chat outside git), nothing gives way. */
      where.hidden = true;
      mark(true);
      assert.equal(gone(), false);
    });
  } finally {
    if (was === undefined) delete global.ResizeObserver; else global.ResizeObserver = was;
  }
});

test("Local's hover in Work locally's menu is Codex's tooltip at the row's right, not a native title", () => withPage({ rows: true }, (p) => {
  const row = localRow(p);
  assert.equal(row.title, '', 'no native title');
  assert.equal(row.hasAttribute('title'), false);
  const held = heldTimers(() => row.fire('mouseenter'));
  assert.equal(held.length, 1, 'shown after the hover delay, as the page\'s other Codex tooltips');
  assert.equal(tipsOf(p).length, 0, 'not before it');
  held[0].cb();
  const tips = tipsOf(p);
  assert.equal(tips.length, 1);
  const tip = tips[0];
  assert.equal(tip.textContent, 'Work on main');
  assert.equal(tip.getAttribute('role'), 'tooltip');
  assert.ok(tip.classList.contains('cx-tip-codex'), "in Codex's tooltip look");
  /* Codex's menu item puts its tooltip at the item's right, its default side offset away, centred on the row. */
  const r = row.getBoundingClientRect();
  assert.equal(tip.dataset.side, 'right');
  assert.equal(tip.style.left, `${r.right + CH.TIP_GAP_MENU}px`);
  assert.equal(tip.style.top, `${r.top + r.height / 2 - tip.offsetHeight / 2}px`);
  assert.equal(row.getAttribute('aria-describedby'), tip.id, 'read out with the row while it shows');
  row.fire('mouseleave');
  assert.equal(tipsOf(p).length, 0, 'gone when the pointer leaves');
}));

test("Local's hover goes to the row's left where the window has no room at its right, as Codex's tooltip flips", () => withPage({ rows: true }, (p) => {
  const row = localRow(p, '');
  row.rect = { left: 700, top: 300, right: 990, bottom: 322, width: 290, height: 22 };
  heldTimers(() => row.fire('mouseenter'))[0].cb();
  const tip = tipsOf(p)[0];
  assert.equal(tip.textContent, 'Work on your branch', 'without a branch to name');
  assert.equal(tip.dataset.side, 'left');
  assert.equal(tip.style.left, `${700 - CH.TIP_GAP_MENU - tip.offsetWidth}px`);
}));

test("Local's hover shows at once for the focus come from the keys, and goes with the menu", () => withPage({ rows: true }, (p) => {
  const row = localRow(p);
  row.keys = true;
  row.fire('focus');
  assert.equal(tipsOf(p).length, 1, 'at once for the keys');
  const esc = { key: 'Escape', isComposing: false, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() {} };
  for (const fn of p.doc.listeners.keydown || []) { fn(esc); if (esc.defaultPrevented) break; }
  assert.equal(p.doc.body.querySelector('.cx-pop'), null, 'Esc closes the menu');
  assert.equal(tipsOf(p).length, 0, 'and the hover with it');
}));

test("the tooltip at a row's side is drawn in Codex's look like the page's other Codex tooltips", () => {
  assert.match(CSS, /\.cx-tip\.cx-tip-codex \{[^}]*border-radius: 16px;/);
});

/* ---- Ctrl+F ---- */

test("Ctrl+F in a Codex tab opens the page's Find in session bar, as on the other agents' pages", () => withPage({ rows: true }, (p) => {
  assert.equal(p.sent.filter((m) => m && m.type === 'ownFind').length, 0, 'the page says nothing of a find bar of its own');
  assert.equal(p.chrome.handles('find'), false, "Codex's chrome leaves a find to the page's bar");
  assert.match(PAGE, /\n {2}if \(window\.ClaudeFind\) window\.ClaudeFind\.create\(/, 'which chat.js makes on every page, a Codex one too');
  /* With the keyboard on the tab's title, Find in Conversation's key is a Codex tab's as any chat tab's. */
  const keys = PKG.contributes.keybindings.filter((k) => k.command === 'agentTower.chat.findInConversation');
  assert.equal(keys.length, 1);
  assert.match(keys[0].when, /agentTower\.chat\.findBarTabInFront/);
  assert.doesNotMatch(keys[0].when, /codexOwnFind|codexTabInFront/);
  assert.match(TRUST, /webviewOptions: \{[^}]*enableFindWidget: true/, "VS Code's find box is still there for a page without the bar");
}));
