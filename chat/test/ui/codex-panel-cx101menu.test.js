// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The menus and hover boxes of a Codex page, drawn to match Codex's own page:
 *
 *   the approval mode's menu    two 0.5px rings of the foreground at 8% and Codex's extra large shadow (8px down, 16px
 *                               soft, 12% black) around its 90% opaque surface, which blurs what is behind it by 8px;
 *                               its question on 16px lines (media/codex-chrome.css .cx-pop.cx-modes)
 *   Codex's hover boxes         the other way round in a light theme and a high contrast light one: the theme's
 *                               foreground as the background and the dropdowns' background colour for the text
 *                               (.cx-tip.cx-tip-codex)
 *   the goal bar's buttons      their tooltip 6px above the bar's top edge (media/codex-chrome.js goalTipGap)
 *   the speed menu              moved left where it would end past the page's right edge (speedMenuLeft)
 *   the /mcp list               no icon before each server's name, as in Codex's list (mcpMenuRows, menuBox)
 *   Full access                 picked in the approval menu, confirmed in the page with Codex's dialog, modal and of a
 *                               fixed size, with the home page's wording (media/codex-home.js FULL_ACCESS_WORDS),
 *                               which the host gives (src/ui/chat-panel.js askFullAccessInPage); asked from anywhere
 *                               else, with VS Code's warning
 *   a reply's turn box          its Auto-review stats or memory citations, a dialog as Codex's: the focus kept in it
 *                               and Esc closing it wherever the focus is, also while a turn runs, before Esc arms the
 *                               stop button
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
/* The value of `prop` in `body`, joined into one line; the last one if `prop` is set more than once. */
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

test('codex-chrome.css: in a light theme and a high contrast light one, Codex\'s hover box has the foreground colour as its background and the dropdowns\' background colour as its text', () => {
  const LIGHT = 'body.vscode-light .cx-tip.cx-tip-codex, body.vscode-high-contrast-light .cx-tip.cx-tip-codex';
  const body = rule(CHROME, LIGHT);
  assert.ok(body, 'one rule for both light kinds');
  assert.equal(value(body, 'background'), 'var(--vscode-foreground)');
  assert.equal(value(body, 'color'), 'var(--vscode-dropdown-background, var(--vscode-editor-background))');
  assert.match(value(body, 'border-color'), /var\(--vscode-dropdown-background[^)]*\)\) 5%, transparent\)$/, 'its edge 5% of its text colour');
  const sub = rule(CHROME, 'body.vscode-light .cx-tip.cx-tip-codex .cx-tip-sub, body.vscode-high-contrast-light .cx-tip.cx-tip-codex .cx-tip-sub');
  assert.equal(value(sub, 'color'), 'color-mix(in oklab, currentColor 90%, transparent)', 'a second line at 90% of the text colour, not the description colour');
  const key = rule(CHROME, 'body.vscode-light .cx-tip-codex .cx-tip-key.cx-tip-key-tooltip, body.vscode-high-contrast-light .cx-tip-codex .cx-tip-key.cx-tip-key-tooltip');
  assert.equal(value(key, 'background'), 'color-mix(in srgb, currentColor 25%, transparent)', 'the key\'s badge 25% of the text colour');
  /* In a dark theme the box's own background is the dropdowns' background colour. */
  assert.match(value(rule(CHROME, '.cx-tip.cx-tip-codex'), 'background'), /^var\(--vscode-dropdown-background/);
});

test('the goal bar\'s hover ends 6px above the bar\'s top edge, wherever the button is in the bar', () => {
  assert.equal(CH.GOAL_TIP_GAP, 6);
  assert.equal(CH.goalTipGap(406, 400), 12, 'a button 6px below the bar\'s top: a gap of 12px from the button\'s top');
  assert.equal(CH.goalTipGap(400, 400), 6);
  assert.equal(CH.goalTipGap(410, NaN), 6, 'with no bar, 6px from the button');
  const page = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.js'), 'utf8');
  assert.match(page, /placeAround\(tipBox, target, opts\.gap == null \? aroundGap\(target\) : opts\.gap/, 'a tooltip placed like Codex\'s takes its gap from aroundGap');
  assert.match(page, /function aroundGap\(target\) \{[\s\S]{0,160}closest\('\.goal-bar'\)[\s\S]{0,120}return goalTipGap\(target\.getBoundingClientRect\(\)\.top, bar\.getBoundingClientRect\(\)\.top\);/,
    'a goal bar button\'s hover is given that gap from the bar\'s top');
});

test('codex-chrome.css: the dialog before Full access on a conversation\'s page is modal and fixed in size, as Codex\'s is', () => {
  assert.equal(value(rule(CHROME, '.cx-fb-cover.cx-fa-cover'), 'pointer-events'), 'auto', 'its dimmed layer takes the clicks beside it');
  assert.equal(value(rule(CHROME, '.cx-fb.cx-fa'), 'resize'), 'none', 'no corner to drag');
});

/* ---- the speed menu ---- */

test('the speed menu starts 1px in from its button where it fits, and otherwise ends 7px inside the page\'s right edge', () => {
  assert.equal(CH.PICKER_EDGE, 7);
  assert.equal(CH.speedMenuLeft(40, 233, 786), 41, 'where it fits: 1px in from the button');
  /* A page 390px wide with the speed control at the right of its row: the menu would end at 581. */
  const left = CH.speedMenuLeft(348, 233, 390);
  assert.equal(left, 390 - 7 - 233);
  assert.ok(left + 233 <= 390 - 7, 'its right end inside the page');
  assert.equal(CH.speedMenuLeft(2, 233, 200), 7, 'never nearer the left than the edge');
  assert.equal(CH.speedMenuLeft(348, 233, 0), 349, 'a page of unknown width: at the button');
});

/* ---- the /mcp list ---- */

test('the /mcp list\'s rows have no icon, and its loading row shows a spinner', () => {
  const rows = CH.mcpMenuRows({ servers: [{ name: 'ledger', state: 'Enabled', how: 'Auth unsupported' }, { name: 'off_one', state: 'Disabled', how: '' }] });
  assert.deepEqual(rows.map((r) => r.icon), [false, false]);
  assert.equal(CH.mcpMenuRows({ servers: [] })[0].icon, false);
  assert.equal(CH.mcpMenuRows({ error: 'x' })[0].icon, false);
  assert.equal(CH.mcpMenuRows(null)[0].icon, 'loading');
});

/* A fake page with just enough elements for create() and its menus. */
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
function page({ stop = false } = {}) {
  const doc = { listeners: {}, activeElement: null };
  doc.createElement = (t) => new El(t, doc);
  doc.body = new El('body', doc);
  doc.getElementById = (id) => doc.body.all().find((e) => e.id === id) || null;
  doc.querySelectorAll = (sel) => doc.body.querySelectorAll(sel);
  doc.addEventListener = (type, fn) => { (doc.listeners[type] = doc.listeners[type] || []).push(fn); };
  doc.removeEventListener = (type, fn) => { doc.listeners[type] = (doc.listeners[type] || []).filter((f) => f !== fn); };
  const win = { listeners: {}, innerWidth: 1000, innerHeight: 800 };
  win.addEventListener = (type, fn) => { (win.listeners[type] = win.listeners[type] || []).push(fn); };
  const mk = (tag, id) => { const e = new El(tag, doc); if (id) e.id = id; return e; };
  const form = mk('form', 'form');
  form.append(mk('button', 'attach'), mk('select', 'mode'), mk('button', 'planToggle'), mk('button', 'ideCtx'), mk('textarea', 'input'));
  /* The stop button of a turn that runs, with the page saying a turn runs (busy), for Esc on a running turn
     (escapeStep). */
  if (stop) form.append(mk('button', 'stop'));
  doc.body.append(mk('div', 'middle'), form);
  const el = (tag, cls, text) => { const e = new El(tag, doc); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const posted = [];
  const saved = { document: global.document, window: global.window, setTimeout: global.setTimeout, clearTimeout: global.clearTimeout };
  Object.assign(global, { document: doc, window: win, setTimeout: () => 0, clearTimeout: () => {} });
  const chrome = CH.create({ api: { postMessage: (m) => posted.push(m) }, el, icon, form, showNote: () => {}, head: () => ({ status: 'idle' }), caps: () => ({}),
    items: () => [], busy: () => !!stop, effort: () => 'medium', hostCommands: () => [], closeCtxBox: () => {}, markdown: () => '', addImageFile: () => {}, repaintModel: () => {} });
  const hear = (data) => { if (chrome.handles(data.type)) chrome.onMessage(data); };
  const pops = () => doc.body.children.filter((c) => c.nodeType === 1 && c.classList.contains('cx-pop'));
  return { chrome, hear, pops, posted, restore: () => Object.assign(global, saved) };
}

test('the opened /mcp list puts no icon before each server\'s name', () => {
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

/* ---- the dialog before Full access, in the page ---- */

const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const HOME = require('../../media/codex-home.js');

const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
function codexConversation({ model = 'gpt-5.5' } = {}) {
  let opts = [{ id: 'mode', name: 'Mode', value: 'ask', values: [{ value: 'ask', name: 'Ask for approval' }, { value: 'auto-review', name: 'Approve for me' },
    { value: 'full-access', name: 'Full access' }] }];
  const c = {
    engine: 'codex', set: [],
    on() { return () => {}; }, send() {}, abort() {}, setModel: async () => {}, getModel: () => ({ id: model }),
    async setOption(id, value) { c.set.push([id, value]); opts = opts.map((o) => (o.id === id ? { ...o, value } : o)); },
    options: () => opts, dispose() {},
  };
  return c;
}
async function askFromPage({ answer, model, inPage = true }) {
  const conv = codexConversation({ model });
  const vscode = createFakeVscode({ warning: 'Confirm' });
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {} });
  panel.fromPage({ type: 'ready' });
  await settle();
  panel.fromPage({ type: 'setOption', id: 'mode', value: 'full-access', ...(inPage ? { inPage: true } : {}) });
  await settle();
  const ask = panel.posted.find((m) => m.type === 'cxChromeFullAccess');
  if (ask && answer !== undefined) { panel.fromPage({ type: 'fullAccessAnswer', id: ask.id, ok: answer }); await settle(); }
  const out = { conv, vscode, panel, ask, chat };
  return out;
}

test('the host sends Codex\'s words for the Full access dialog to a Codex page that draws it, and VS Code\'s warning is not shown', async () => {
  const yes = await askFromPage({ answer: true });
  assert.ok(yes.ask, 'the page is asked (cxChromeFullAccess)');
  assert.deepEqual(yes.ask.words, JSON.parse(JSON.stringify(HOME.FULL_ACCESS_WORDS)), 'with the wording in media/codex-home.js FULL_ACCESS_WORDS');
  assert.equal(yes.ask.cyber, false);
  assert.deepEqual(yes.vscode.rec.warnings, [], 'no modal');
  assert.deepEqual(yes.conv.set, [['mode', 'full-access']], 'Confirm sets it');
  yes.chat.dispose();
  const no = await askFromPage({ answer: false });
  assert.deepEqual(no.conv.set, [], 'Cancel leaves it');
  assert.equal(no.panel.posted.filter((m) => m.type === 'options').pop().options[0].value, 'ask', 'the page is put back on the mode it had');
  no.chat.dispose();
  const cyber = await askFromPage({ answer: false, model: 'gpt-5.5-cyber' });
  assert.equal(cyber.ask.cyber, true, 'a Cyber model\'s dialog');
  cyber.chat.dispose();
  const closed = await askFromPage({});
  closed.chat.dispose();
  await settle();
  assert.deepEqual(closed.conv.set, [], 'a page closed while the dialog is open counts as no');
  const elsewhere = await askFromPage({ inPage: false });
  assert.equal(elsewhere.ask, undefined, 'asked for elsewhere, the page draws no dialog');
  assert.equal(elsewhere.vscode.rec.warnings[0][0], 'Turn on Full Access?', 'VS Code\'s warning asks there');
  elsewhere.chat.dispose();
});

test('picking Full access in the approval menu asks the host and leaves the button on the mode in use; the page draws Codex\'s dialog when asked', () => {
  const p = page();
  try {
    const doc = global.document;
    const mode = doc.getElementById('mode');
    const MODES = [['ask', 'Ask for approval'], ['auto-review', 'Approve for me'], ['full-access', 'Full access']];
    for (const [value, name] of MODES) { const o = doc.createElement('option'); o.tagName = 'OPTION'; o.value = value; o.textContent = name; mode.append(o); }
    mode.value = 'ask';
    p.chrome.paint();
    doc.body.querySelector('.cx-mode').click();
    const menu = p.pops()[0];
    assert.ok(menu && menu.classList.contains('cx-modes'), 'the approval menu is open');
    const full = menu.querySelectorAll('.cx-pop-item').find((b) => b.textContent.includes('Full access'));
    full.click();
    assert.deepEqual(p.posted.filter((m) => m.type === 'setOption'), [{ type: 'setOption', id: 'mode', value: 'full-access', inPage: true }]);
    assert.equal(mode.value, 'ask', 'the select keeps the mode in use');
    assert.match(doc.body.querySelector('.cx-mode').textContent, /Ask for approval/, 'and so does the button, until Confirm');
    p.hear({ type: 'cxChromeFullAccess', id: 'f1', words: HOME.FULL_ACCESS_WORDS, cyber: false });
    const d = doc.body.querySelector('.cx-fa');
    assert.ok(d, 'the dialog is in the page');
    assert.ok(doc.body.querySelector('.cx-fa-cover'), 'over the dimmed page');
    assert.equal(d.querySelector('.cx-fa-title').textContent, 'Turn on Full Access?');
    const caps = d.querySelectorAll('.cx-fa-cap');
    assert.deepEqual(caps.map((c) => c.querySelector('.cx-fa-cap-title').textContent), ['Files and folders', 'Terminal commands', 'Internet and connected apps']);
    assert.ok(caps.every((c) => /<svg/.test(c.querySelector('.cx-fa-cap-ico').innerHTML)), 'each row with its coloured icon');
    assert.match(d.querySelector('.cx-fa-risk').textContent, /^This comes with risks like loss or exposure of sensitive data and prompt injection\. You can turn this off\. Learn more$/);
    assert.equal(d.querySelector('.cx-fa-cancel').textContent, 'Cancel');
    const ok = d.querySelector('.cx-fa-confirm');
    assert.ok(/<svg/.test(ok.querySelector('.cx-fa-ok-mark').innerHTML) && ok.textContent === 'Confirm', 'Confirm with its warning');
    d.querySelector('.cx-fa-learn').click();
    assert.equal(p.posted.filter((m) => m.type === 'codexOpenUrl').pop().url, CH.FULL_ACCESS_LEARN.plain);
    ok.click();
    assert.deepEqual(p.posted.filter((m) => m.type === 'fullAccessAnswer'), [{ type: 'fullAccessAnswer', id: 'f1', ok: true }]);
    assert.equal(doc.body.querySelector('.cx-fa'), null, 'gone once answered');
    p.hear({ type: 'cxChromeFullAccess', id: 'f2', words: HOME.FULL_ACCESS_WORDS, cyber: true });
    assert.equal(doc.body.querySelector('.cx-fa-title').textContent, 'Enable Full Access for Cyber model?');
    assert.ok(doc.body.querySelector('.cx-fa-danger'), 'the Cyber model\'s dialog with its red warning line');
    doc.body.querySelector('.cx-fa-cancel').click();
    assert.deepEqual(p.posted.filter((m) => m.type === 'fullAccessAnswer').pop(), { type: 'fullAccessAnswer', id: 'f2', ok: false });
    p.hear({ type: 'cxChromeFullAccess', id: 'f3', words: { title: 'x' }, cyber: false });
    assert.equal(doc.body.querySelector('.cx-fa'), null, 'no dialog for a message that does not carry a dialog\'s words');
    assert.deepEqual(p.posted.filter((m) => m.type === 'fullAccessAnswer').pop(), { type: 'fullAccessAnswer', id: 'f3', ok: false }, 'and answer no');
  } finally { p.restore(); }
});

test('on a conversation\'s page the dialog before Full access keeps the focus among its three controls, and Esc closes it wherever the focus is', () => {
  const p = page();
  try {
    const doc = global.document;
    const had = { keydown: (doc.listeners.keydown || []).length, focusin: (doc.listeners.focusin || []).length };
    p.hear({ type: 'cxChromeFullAccess', id: 'f9', words: HOME.FULL_ACCESS_WORDS, cyber: false });
    const d = doc.body.querySelector('.cx-fa');
    const [learn, cancel, ok] = ['.cx-fa-learn', '.cx-fa-cancel', '.cx-fa-confirm'].map((s) => d.querySelector(s));
    assert.equal(doc.activeElement, learn, 'Learn more has the focus as it opens');
    /* The dialog's own listeners, those it added to the page's document as it opened. */
    const mine = (type) => (doc.listeners[type] || []).slice(had[type]);
    assert.equal(mine('keydown').length, 1);
    const press = (key, shiftKey = false) => {
      const ev = { key, shiftKey, target: doc.activeElement, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {} };
      for (const fn of mine('keydown')) fn(ev);
      return ev;
    };
    const names = new Map([[learn, 'Learn more'], [cancel, 'Cancel'], [ok, 'Confirm']]);
    const went = (key, shift) => { const ev = press(key, shift); return [names.get(doc.activeElement) || 'outside', ev.defaultPrevented]; };
    assert.deepEqual([went('Tab'), went('Tab'), went('Tab')], [['Cancel', true], ['Confirm', true], ['Learn more', true]], 'Tab goes round them, from Confirm on to Learn more');
    assert.deepEqual([went('Tab', true), went('Tab', true), went('Tab', true)], [['Confirm', true], ['Cancel', true], ['Learn more', true]], 'Shift+Tab back round them, from Learn more back to Confirm');
    const box = doc.getElementById('input');
    box.focus();
    for (const fn of mine('focusin')) fn({ type: 'focusin', target: box });
    assert.equal(doc.activeElement, learn, 'a focus that comes to rest outside it is brought back to the control that had it');
    doc.activeElement = doc.body;
    press('Escape');
    assert.equal(doc.body.querySelector('.cx-fa'), null, 'Esc closes it with the focus nowhere in it');
    assert.deepEqual(p.posted.filter((m) => m.type === 'fullAccessAnswer').pop(), { type: 'fullAccessAnswer', id: 'f9', ok: false }, 'and answers no');
  } finally { p.restore(); }
});

/* ---- a reply's turn box ---- */

/* The … menu of a reply of turn `turn`, as chat.js fills it, with the button it hangs from. */
function replyMenuOf(doc, turn) {
  const btn = doc.createElement('button');
  btn.className = 'reply-more';
  const menu = doc.createElement('div');
  menu.className = 'copy-menu';
  const row = doc.createElement('button');
  row.className = 'menu-item';
  row.dataset.copy = 'text';
  menu.append(row);
  doc.body.append(btn, menu);
  Object.assign(menu, { host: { item: { turn } }, btn });
  return { menu, btn };
}
/* A key pressed where the focus is, as the page's document hears it: a listener that stops it stops it. */
function pressIn(doc, key, shiftKey = false) {
  let stopped = false;
  const ev = { key, shiftKey, target: doc.activeElement, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { stopped = true; },
    stopImmediatePropagation() { stopped = true; } };
  for (const fn of [...(doc.listeners.keydown || [])]) { if (stopped) break; fn(ev); }
  return ev;
}

test('a reply\'s memory citations open in a dialog that keeps the focus on its Close, as Codex\'s does, and Esc closes it wherever the focus is', () => {
  const p = page();
  try {
    const doc = global.document;
    p.hear({ type: 'cxChromeTurnExtras', turns: [{ turnId: 't3', memoryCitations: [{ note: 'The user keeps tabs, not spaces.', path: 'memory.md' }] }] });
    const { menu, btn } = replyMenuOf(doc, 't3');
    p.chrome.replyMenu(menu, {});
    menu.querySelectorAll('.menu-item').find((b) => b.dataset.copy === 'memories').click();
    const box = doc.body.querySelector('.cx-turn-box');
    const close = box.querySelector('.cx-turn-close');
    assert.equal(box.parentNode.hidden, false, 'the box is open');
    assert.equal(doc.activeElement, close, 'Close has the focus as it opens');
    const tabs = [pressIn(doc, 'Tab'), pressIn(doc, 'Tab'), pressIn(doc, 'Tab', true), pressIn(doc, 'Tab', true)];
    assert.deepEqual(tabs.map((ev) => [doc.activeElement === close, ev.defaultPrevented]), [[true, true], [true, true], [true, true], [true, true]],
      'Tab and Shift+Tab keep the focus on Close, its one control');
    const input = doc.getElementById('input');
    input.focus();
    for (const fn of doc.listeners.focusin || []) fn({ type: 'focusin', target: input });
    assert.equal(doc.activeElement, close, 'a focus that comes to rest outside it is brought back');
    doc.activeElement = doc.body;
    pressIn(doc, 'Escape');
    assert.equal(box.parentNode.hidden, true, 'Esc closes it with the focus nowhere in it');
    assert.equal(doc.activeElement, btn, 'and the focus goes back to the reply\'s …');
    assert.equal(CH.dialogHeld(), false, 'it lets go of the page\'s keys');
    btn.focus();
    assert.equal(pressIn(doc, 'Tab').defaultPrevented, false, 'once it is closed Tab is the page\'s again');
  } finally { p.restore(); }
});

test('while a turn runs, Esc with a dialog open closes the dialog rather than arming the stop button', () => {
  const p = page({ stop: true });
  try {
    const doc = global.document;
    const stopBtn = doc.getElementById('stop');
    p.hear({ type: 'cxChromeTurnExtras', turns: [{ turnId: 't4', memoryCitations: [{ note: 'The user keeps tabs, not spaces.', path: 'memory.md' }] }] });
    const { menu } = replyMenuOf(doc, 't4');
    p.chrome.replyMenu(menu, {});
    menu.querySelectorAll('.menu-item').find((b) => b.dataset.copy === 'memories').click();
    const box = doc.body.querySelector('.cx-turn-box');
    assert.equal(CH.dialogHeld(), true, 'the dialog holds the page\'s keys');
    doc.activeElement = doc.body;
    pressIn(doc, 'Escape');
    assert.equal(box.parentNode.hidden, true, 'Esc with the focus on none of its controls closes it');
    assert.equal(stopBtn.classList.contains('cx-stop-armed'), false, 'and does not arm the stop button');
    doc.activeElement = doc.body;
    pressIn(doc, 'Escape');
    assert.equal(stopBtn.classList.contains('cx-stop-armed'), true, 'once it is closed, Esc arms it as before');
  } finally { p.restore(); }
});
