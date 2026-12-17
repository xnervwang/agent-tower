// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rest of a Codex page's icons (the others are in codex-panel-cx101icon.test.js), drawn with the same paths in the
 * same frames (the SVG viewBox) as on Codex's own page:
 *
 *   the approval mode's button   the mode's name alone where the row under the message box has room for it; where it
 *                                has not (a row no wider than 440px, or a wider one that drops the name,
 *                                data-cx-icons), Codex's 16px icon for the mode instead: a hand for Ask for approval,
 *                                and for each other mode the icon its menu row has, a gear for Custom and a named
 *                                profile (media/codex-chrome.js paintMode and modeButtonMark, media/codex-chrome.css);
 *                                the sidebar's home page the same icons where the page is narrow enough for the button
 *                                to show no words (472px or narrower) (media/codex-home.js, src/host/chat-sidebar.js)
 *   the approval mode's menu     the mode in use checked with Codex's 16px checkmark at the row's right end, at
 *                                three-quarter opacity until its row is under the pointer or has the focus; a named
 *                                profile's row led by the gear, as in Codex's menu
 *   the change card              the arrow up and out after View changes, in place of the head's added and removed line
 *                                counts while the pointer is on the card's head, 14px (media/codex-timeline.css, over
 *                                the codicon it is made with)
 *
 * Each icon is recorded as Codex's frame, the number of its paths and a digest of them
 * (test/vscode/chat/lib/cx-icons.js, which the window steps read the page against too).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');
const HOME = require('../../media/codex-home.js');
const sidebarMod = require('../../src/host/chat-sidebar');
const { OFFICIAL, MODE_KEYS, BUTTON_KEYS, drawing, digest, maskSvg, against } = require('../../../test/vscode/chat/lib/cx-icons.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CHROME = read('media', 'codex-chrome.css');
const TL = read('media', 'codex-timeline.css');
const TLJS = read('media', 'codex-timeline.js');
const HOMEJS = read('media', 'codex-home.js');

function isOfficial(svg, key, what) {
  const d = drawing(svg);
  const want = OFFICIAL[key];
  assert.ok(want, `${what}: ${key} is one of Codex's icons`);
  assert.equal(d.viewBox, want.viewBox, `${what}: Codex's frame`);
  assert.equal(d.paths.length, want.paths, `${what}: Codex's paths`);
  assert.ok(d.paths.every(([p]) => typeof p === 'string' && p.length > 20), `${what}: each path has its data`);
  assert.equal(digest(d.paths), want.digest, `${what}: the paths Codex's page draws`);
  assert.equal(against(svg, key).same, true);
  assert.ok(!/stroke=/.test(svg), `${what}: filled, as on Codex's page`);
  assert.match(svg, /^<svg [^>]*aria-hidden="true"/, `${what}: hidden from a screen reader`);
  return d;
}

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of every rule whose selector list is `sel`, one after the other, or null. */
function rule(css, sel) {
  const all = [...String(css || '').matchAll(new RegExp(`(?:^|\\n)[ \\t]*${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
  return all.length ? all.join('') : null;
}
function value(body, prop) {
  const all = body ? [...body.matchAll(new RegExp(`(?:^|[\\s;])${quoted(prop)}:\\s*([^;\\n]+);`, 'g'))] : [];
  return all.length ? all[all.length - 1][1].trim() : null;
}
/* Every block of `css` opened by `open` (an at-rule's head), each with its rules. */
const blocks = (css, open) => {
  const out = [];
  for (let i = css.indexOf(open); i >= 0; i = css.indexOf(open, i + 1)) out.push(css.slice(i, css.indexOf('\n}\n', i) + 2));
  return out;
};

/* ---- a stand-in page with the elements codex-chrome.js create() needs ---- */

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

/* ---- the approval mode's button ---- */

const MODES = [
  { value: 'ask', name: 'Ask for approval', description: 'Always ask to edit external files and use the internet' },
  { value: 'auto-review', name: 'Approve for me', description: 'Only ask for actions detected as potentially unsafe' },
  { value: 'full-access', name: 'Full access', description: 'Unrestricted access to the internet and any file on your computer' },
  { value: 'custom', name: 'Custom (config.toml)' },
];

test("the approval mode's button has Codex's 16px icon for each mode: the hand for Ask for approval, and for each other mode its menu row's icon", () => {
  for (const m of MODES) {
    const d = isOfficial(CH.modeButtonMark(m.value), BUTTON_KEYS[m.value], `${m.value}'s button`);
    assert.deepEqual([d.width, d.height], ['16', '16'], `${m.value}: 16px`);
  }
  assert.notEqual(against(CH.modeButtonMark('ask'), 'ask').same, true, "the button's hand is Codex's 16px one, not the menu's");
  isOfficial(CH.modeButtonMark('profile:team', 'profile'), 'profile', "a named profile's button: the gear");
  isOfficial(CH.modeButtonMark('other'), 'custom', 'a mode Codex has no icon for: the gear, as Codex\'s button falls back to Custom\'s');
  for (const m of MODES) assert.deepEqual(drawing(CH.modeButtonMark(m.value)).paths, m.value === 'ask' ? drawing(CH.modeButtonMark('ask')).paths : drawing(CH.approvalRows([m], m.value)[0].mark).paths,
    `${m.value}: the same drawing as its menu row's, but the hand`);
});

test("for every mode the button holds Codex's icon and the mode's name, and no codicon", () => withPage({}, (p) => {
  for (const m of MODES) { const o = p.el('option'); o.value = m.value; o.textContent = m.name; o.title = m.description || ''; p.mode.append(o); }
  for (const m of MODES) {
    p.mode.value = m.value;
    p.chrome.paint();
    const btn = p.doc.body.querySelector('.cx-mode');
    assert.equal(btn.hidden, false);
    assert.deepEqual(btn.children.map((c) => c.className), ['cx-mode-mark', 'cx-mode-words'], `${m.value}: its icon, then its name`);
    isOfficial(btn.children[0].innerHTML, BUTTON_KEYS[m.value], `${m.value}'s button`);
    assert.equal(btn.textContent, m.name.replace(' (config.toml)', ''));
    assert.equal(btn.querySelectorAll('.codicon').length, 0, `${m.value}: no codicon`);
  }
}));

test("codex-chrome.css: the button shows the name alone, and Codex's 16px icon only where the name gives way", () => {
  const box = rule(CHROME, '.cx-mode');
  assert.equal(value(box, 'padding'), '0 6px', 'as much room on either side of the name, with no icon before it, as Codex\'s permissions button');
  const mark = rule(CHROME, '.cx-mode .cx-mode-mark');
  assert.ok(mark, 'a rule for the icon');
  assert.equal(value(mark, 'display'), 'none', 'not shown beside the name');
  assert.equal(value(mark, 'width'), '16px');
  assert.equal(value(mark, 'height'), '16px');
  assert.equal(value(mark, 'flex'), 'none');
  const svg = rule(CHROME, '.cx-mode .cx-mode-mark svg');
  assert.equal(value(svg, 'width'), '16px');
  assert.equal(value(svg, 'height'), '16px');
  assert.equal(rule(CHROME, '.cx-mode .codicon'), null, 'no codicon of the mode to size');
  const narrow = blocks(CHROME, '\n@container tools (max-width: 440px) {\n');
  assert.ok(narrow.some((b) => value(rule(b, 'body.cx-chrome #tools .cx-mode .cx-mode-mark'), 'display') === 'inline-flex'), 'the icon in a row no wider than 440px');
  assert.ok(narrow.some((b) => value(rule(b, 'body.cx-chrome #tools .cx-mode .cx-mode-words'), 'display') === 'none'), 'where the name is hidden');
  assert.equal(value(rule(CHROME, 'body.cx-chrome #tools[data-cx-icons~="mode"] .cx-mode .cx-mode-mark'), 'display'), 'inline-flex', 'and in a wider row that drops the name');
  assert.match(CHROME, /body\.cx-chrome #tools\[data-cx-icons~="mode"\] \.cx-mode \.cx-mode-words \{\n\s*display: none;/, 'with the name hidden there');
});

/* ---- the approval mode's menu ---- */

test("the mode in use is checked with Codex's 16px checkmark, and a named profile's row has the gear, as in Codex's menu", () => {
  const rows = CH.approvalRows([...MODES, { value: 'profile:team', name: 'team', kind: 'profile' }], 'auto-review');
  for (const r of rows) {
    const d = isOfficial(r.tick, 'tick', `${r.value}'s check`);
    assert.deepEqual([d.width, d.height], ['16', '16']);
  }
  const profile = rows.find((r) => r.value === 'profile:team');
  isOfficial(profile.mark, 'profile', "a named profile's row");
  isOfficial(profile.mark, 'custom', "a named profile's row, Custom's gear");
  for (const r of rows.filter((x) => x.value !== 'profile:team')) isOfficial(r.mark, MODE_KEYS[r.value], r.value);
});

test("the opened menu draws the check of the mode in use as Codex's, at its row's right end, and no codicon check", () => withPage({}, (p) => {
  for (const m of MODES) { const o = p.el('option'); o.value = m.value; o.textContent = m.name; o.title = m.description || ''; p.mode.append(o); }
  p.mode.value = 'auto-review';
  p.chrome.paint();
  p.doc.body.querySelector('.cx-mode').click();
  const menu = p.pops()[0];
  assert.ok(menu && menu.classList.contains('cx-modes'), "the approval mode's menu is open");
  const items = menu.querySelectorAll('.cx-pop-item');
  assert.equal(items.length, 4);
  items.forEach((b, i) => {
    const current = MODES[i].value === 'auto-review';
    assert.equal(b.querySelectorAll('.cx-pop-tick').length, current ? 1 : 0, `${MODES[i].value}: checked only if in use`);
    assert.equal(b.querySelectorAll('.codicon').length, 0, `${MODES[i].value}: no codicon`);
    if (current) {
      const last = b.children[b.children.length - 1];
      assert.equal(last.className, 'cx-pop-tick', 'the check last, at the row\'s right');
      isOfficial(last.innerHTML, 'tick', 'the check');
    }
  });
}));

test('codex-chrome.css: the check is 16px at the row\'s right end, at three-quarter opacity, fully opaque under the pointer or with the focus', () => {
  const MENU = '.cx-pop.cx-modes';
  const tick = rule(CHROME, `${MENU} .cx-pop-tick`);
  assert.ok(tick, 'a rule for the check in the approval mode menu');
  assert.equal(value(tick, 'width'), '16px');
  assert.equal(value(tick, 'height'), '16px');
  assert.equal(value(tick, 'opacity'), '0.75');
  assert.equal(value(tick, 'margin-left'), 'auto', 'at the row\'s right end');
  assert.equal(value(tick, 'flex'), 'none');
  assert.equal(value(rule(CHROME, `${MENU} .cx-pop-tick svg`), 'display'), 'block');
  const lit = rule(CHROME, `${MENU} .cx-pop-item:hover:not(:disabled) .cx-pop-tick, ${MENU} .cx-pop-item:focus-visible .cx-pop-tick`);
  assert.equal(value(lit, 'opacity'), '1');
});

/* ---- the change card ---- */

const CARD = 'body.cx-tl #log .changes-card';

test("View changes' arrow over the card's head is Codex's, up and out to the right, 14px", () => {
  assert.match(TLJS, /entry\.cxHover\.append\(el\('span', null, 'View changes'\), icon\('link-external'\)\);/, 'the words, then the codicon drawn over');
  const before = rule(TL, `${CARD} .cx-changes-hover .codicon-link-external::before`);
  assert.ok(before, 'a rule drawing over the codicon');
  assert.equal(value(before, 'content'), "''", "the codicon's glyph gone");
  assert.equal(value(before, 'display'), 'block');
  assert.equal(value(before, 'width'), '14px');
  assert.equal(value(before, 'height'), '14px');
  assert.equal(value(before, 'background-color'), 'currentColor', 'in the words\' colour');
  for (const prop of ['mask', '-webkit-mask']) {
    const svg = maskSvg(value(before, prop)).replace('<svg ', '<svg aria-hidden="true" ');
    isOfficial(svg, 'viewChanges', `the arrow (${prop})`);
    assert.match(value(before, prop), /\) center \/ 14px 14px no-repeat$/);
  }
});

/* ---- the sidebar's home page ---- */

test("the sidebar's home page draws the approval mode's button with the same Codex icons, in the button's colour", () => {
  for (const m of MODES) isOfficial(HOME.modeMark(m.value), BUTTON_KEYS[m.value], `${m.value} on the home page`);
  isOfficial(HOME.modeMark('profile:team'), 'custom', 'a named profile on the home page: the gear');
  assert.equal(HOME.MODE_ICONS, undefined, 'no icons of the page\'s own for the modes');
  assert.match(HOMEJS, /iconWords\(modeBtn, '', mode, modeMark\(H\.mode\)\);/);
  const html = sidebarMod.emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  for (const name of ['person', 'shield', 'warning']) assert.ok(!html.includes(`"${name}":"<svg`), `no drawn ${name} icon`);
  assert.match(html, /#homeMode \.home-glyph \{ color: inherit; \}/, "the icon in the button's colour, Full access's in the warning colour");
  assert.match(html, /@media \(max-width: 472px\) \{\n\s+#homeMode \.home-ico \{ display: inline-flex; \}\n\s+#homeMode \.home-words \{ display: none; \}/, 'the icon alone where the page is narrow, the words alone elsewhere');
  assert.match(html, /\.home-tool \.home-ico \{ display: none; \}/);
});
