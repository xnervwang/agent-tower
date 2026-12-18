// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two things a Codex conversation's page says as Codex's own page says them:
 *   a hidden model   a conversation that runs a model model/list marks hidden: Codex's composer adds the model in use to
 *                    the list it names models from, so its pill names that model ("5.6 Sol Medium", not "Custom
 *                    Medium") and its efforts' row has the model's own efforts, while the list of models it opens still
 *                    leaves the hidden model out. The engine reads the model in use from the catalog with the hidden
 *                    models (src/engines/codex/model-offers.js catalogModel), the host tells the page
 *                    (src/host/codex-chrome.js 'cxChromeModel'), and the page names it (media/codex-chrome.js).
 *   open elsewhere   a conversation another program has open: the banner over its history has Codex's title "This is
 *                    open in another app", its line "Close it there to continue here." and Retry
 *                    (src/host/chat-editor.js heldText), the title a line of its own over the other (codex-chrome.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');
const host = require('../../src/host/codex-chrome');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.css'), 'utf8');
const settle = () => new Promise((r) => setImmediate(r));

/* model/list's entries as Codex gives them with the hidden ones: a listed model, a hidden one, and one only Codex's
   automatic review uses. */
const CATALOG = [
  { id: 'gpt-6.2-sol', model: 'gpt-6.2-sol', displayName: 'GPT-6.2-Sol', hidden: false, isDefault: true, defaultReasoningEffort: 'medium',
    supportedReasoningEfforts: [{ reasoningEffort: 'low' }, { reasoningEffort: 'medium' }, { reasoningEffort: 'high' }] },
  { id: 'gpt-5.6-sol', model: 'gpt-5.6-sol', displayName: 'GPT-5.6-Sol', hidden: true, isDefault: false, defaultReasoningEffort: 'medium',
    supportedReasoningEfforts: [{ reasoningEffort: 'low' }, { reasoningEffort: 'medium' }, { reasoningEffort: 'high' }, { reasoningEffort: 'xhigh' }, { reasoningEffort: 'ultra' }] },
];
const HIDDEN = { id: 'codex/gpt-5.6-sol', name: 'GPT-5.6 Sol', efforts: ['low', 'medium', 'high', 'xhigh', 'ultra'], defaultEffort: 'medium' };

/* ---- the engine: the model in use from the catalog with the hidden models ---- */

test('the engine reads the model a conversation runs from model/list with the hidden models, named as Codex names it', async () => {
  const offers = require('../../../src/engines/codex/model-offers.js');
  const asked = [];
  const server = { request: async (method, params) => { asked.push([method, params && params.includeHidden]); return { data: CATALOG, nextCursor: null }; } };
  let model = 'codex/gpt-5.6-sol';
  const conv = { _server: server, getModel: () => model };
  const part = offers.create({ ctx: {}, open: new Map([['th1', conv]]), pick: () => ({ name: 'Test' }), server: async () => server });
  assert.equal(typeof part.engine.catalogModel, 'function', 'the engine has the read');
  assert.deepEqual(await part.engine.catalogModel({ sessionId: 'th1' }),
    { id: 'codex/gpt-5.6-sol', model: 'gpt-5.6-sol', name: 'GPT-5.6 Sol', efforts: ['low', 'medium', 'high', 'xhigh', 'ultra'], defaultEffort: 'medium', hidden: true },
    'a hidden model, its name written as native.js modelLabel writes it');
  assert.deepEqual(asked[0], ['model/list', true], 'asked with the hidden models');
  model = 'codex/gpt-6.2-sol';
  assert.equal((await part.engine.catalogModel({ sessionId: 'th1' })).hidden, false, 'a listed one says it is not hidden');
  model = 'codex/my-own-model';
  assert.equal(await part.engine.catalogModel({ sessionId: 'th1' }), null, 'one Codex does not have at all is none: Custom stays its name');
  assert.equal(await part.engine.catalogModel({ model: 'gpt-5.6-sol' }).then((m) => m && m.name), 'GPT-5.6 Sol', 'a model named without a conversation');
  assert.equal(await part.engine.catalogModel({}), null, 'nothing named, nothing read');
});

/* ---- the host: tells the page the hidden model in use ---- */

function hostWith({ catalogModel, model = 'codex/gpt-5.6-sol', options = [] } = {}) {
  const posts = [];
  const set = [];
  const listeners = new Set();
  const state = { model, options };
  const conversation = { id: 'th1', cwd: '/w', getModel: () => state.model, options: () => state.options, givenEffort: async () => 'medium',
    setOption: async (id, v) => { set.push([id, v]); }, on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); } };
  const engine = { catalogModel };
  const c = host.createCodexChrome({ conversation, engine: () => engine, post: (m) => { if (m.type === 'cxChromeModel') posts.push(m); }, vscode: {} });
  const fire = (ev) => { for (const fn of listeners) fn(ev); };
  return { c, posts, set, state, fire };
}

test('the host tells the page the hidden model in use once the page has loaded, and again when the model changes', async () => {
  const asked = [];
  const h = hostWith({ catalogModel: async (o) => { asked.push(o); const m = CATALOG.find((x) => `codex/${x.id}` === `codex/${String(o.model).replace(/^codex\//, '')}`);
    return m ? { id: `codex/${m.id}`, model: m.model, name: m.displayName.replace('5.6-Sol', '5.6 Sol').replace('6.2-Sol', '6.2 Sol'), efforts: m.supportedReasoningEfforts.map((e) => e.reasoningEffort),
      defaultEffort: m.defaultReasoningEffort, hidden: m.hidden } : null; } });
  h.c.ready();
  await settle();
  assert.deepEqual(h.posts, [{ type: 'cxChromeModel', model: HIDDEN }]);
  assert.deepEqual(asked[0], { sessionId: 'th1', model: 'codex/gpt-5.6-sol' });
  h.fire({ type: 'text', delta: 'x' });
  h.fire({ type: 'options', options: [] });
  await settle();
  assert.equal(h.posts.length, 1, 'the same model is not told again');
  h.state.model = 'codex/gpt-6.2-sol';
  h.fire({ type: 'options', options: [] });
  await settle();
  assert.deepEqual(h.posts.map((m) => m.model), [HIDDEN, null], 'a listed model is the page\'s own list\'s: none to add');
  h.c.ready();
  await settle();
  assert.equal(h.posts.length, 3, 'a page loaded again hears it again');
  h.c.dispose();
});

test('a pick in the row of a hidden model\'s efforts is set while the conversation lists none, among the model\'s own', async () => {
  const h = hostWith({ catalogModel: async () => ({ ...HIDDEN, model: 'gpt-5.6-sol', hidden: true }) });
  h.c.ready();
  await settle();
  for (const value of ['ultra', 'max', 'xhigh']) h.c.onMessage({ type: 'cxChromeEffortPick', value });
  await settle();
  assert.deepEqual(h.set, [['effort', 'ultra'], ['effort', 'max'], ['effort', 'xhigh']],
    'the model\'s own Ultra too; Max stays one a model Codex does not list may take');
  h.c.dispose();
});

/* ---- the page: the pill and the list ---- */

test('the pill names the hidden model in use by Codex\'s name for it, and the list leaves it out', () => {
  assert.equal(typeof CH.pillKnown, 'function', 'the page has the pill\'s model');
  const known = CH.pillKnown('codex/gpt-5.6-sol', null, HIDDEN);
  const w = CH.modelWords('codex/gpt-5.6-sol', known, 'medium');
  assert.equal(`${w.model} ${w.effort}`, '5.6 Sol Medium', 'not Custom Medium');
  assert.equal(CH.pillKnown('codex/my-own-model', null, HIDDEN), null, 'another model Codex does not list is still Custom');
  const listed = { id: 'codex/gpt-6.2-sol', name: 'GPT-6.2-Sol' };
  assert.equal(CH.pillKnown('codex/gpt-6.2-sol', listed, HIDDEN), listed, 'a listed one is the list\'s');
  const rows = CH.pickerRows({ models: [listed], model: 'codex/gpt-5.6-sol', effort: 'medium', set: [], explicit: true });
  assert.deepEqual(rows.map((r) => [r.name, r.checked]), [['6.2 Sol', false]], 'Codex\'s list has no row for a hidden model, and none checked');
});

test('the efforts\' row of the hidden model in use is the model\'s own, as Codex\'s composer reads them from its catalog', () => {
  assert.equal(typeof CH.hiddenOption, 'function');
  const o = CH.hiddenOption('medium', HIDDEN);
  assert.deepEqual([o.value, o.name, o.values.map((v) => v.value), o.given], ['medium', 'Medium', ['low', 'medium', 'high', 'xhigh', 'ultra'], true]);
  assert.equal(CH.hiddenOption('max', HIDDEN).value, 'medium', 'an effort the model does not take is its default');
  assert.equal(CH.hiddenOption('medium', { ...HIDDEN, efforts: [] }), null, 'a model with no efforts has no row');
});

/* A page of elements enough for create(), as chat-panel.js lays them out around the model pill. */
class Text {
  constructor(t) { this.nodeType = 3; this.textContent = String(t); this.parentNode = null; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
}
function matchOne(e, sel) {
  const m = /^([a-z0-9]+)?(#[\w-]+)?((?:\.[\w-]+)*)$/i.exec(sel.trim());
  if (!m || e.nodeType !== 1) return false;
  if (m[1] && e.tagName !== m[1].toUpperCase()) return false;
  if (m[2] && e.id !== m[2].slice(1)) return false;
  for (const c of (m[3] || '').split('.').filter(Boolean)) if (!e.classList.contains(c)) return false;
  return true;
}
const matches = (e, sel) => sel.split(',').some((s) => matchOne(e, s));
class El {
  constructor(tag, doc) {
    Object.assign(this, { tagName: tag.toUpperCase(), ownerDocument: doc, nodeType: 1, children: [], parentNode: null, attrs: {}, dataset: {}, listeners: {},
      className: '', hidden: false, disabled: false, type: '', id: '', value: '', title: '', tabIndex: -1, _html: '' });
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
  after(n) { const p = this.parentNode; if (!p) return; const k = p.adopt(n); p.children.splice(p.children.indexOf(this) + 1, 0, k); }
  before(n) { const p = this.parentNode; if (!p) return; const k = p.adopt(n); p.children.splice(p.children.indexOf(this), 0, k); }
  get firstChild() { return this.children[0] || null; }
  get firstElementChild() { return this.children.find((c) => c.nodeType === 1) || null; }
  get nextElementSibling() { const p = this.parentNode; if (!p) return null; const s = p.children.slice(p.children.indexOf(this) + 1); return s.find((c) => c.nodeType === 1) || null; }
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
  removeEventListener() {}
  all() { const out = []; const walk = (n) => { for (const c of n.children) if (c.nodeType === 1) { out.push(c); walk(c); } }; walk(this); return out; }
  querySelectorAll(sel) { return this.all().filter((e) => matches(e, sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  matches(sel) { return matches(this, sel); }
  closest(sel) { for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (matches(n, sel)) return n; return null; }
  getBoundingClientRect() { return { left: 100, top: 400, right: 220, bottom: 422, width: 120, height: 22 }; }
  getClientRects() { return this.hidden ? [] : [this.getBoundingClientRect()]; }
  scrollIntoView() {}
  get offsetWidth() { return 160; }
  get offsetHeight() { return 40; }
  focus() { this.ownerDocument.activeElement = this; }
  get options() { return this.children.filter((c) => c.tagName === 'OPTION'); }
}
function page() {
  const doc = { listeners: {}, activeElement: null };
  doc.createElement = (t) => new El(t, doc);
  doc.createTextNode = (t) => new Text(t);
  doc.body = new El('body', doc);
  doc.getElementById = (id) => doc.body.all().find((e) => e.id === id) || null;
  doc.querySelectorAll = (sel) => doc.body.querySelectorAll(sel);
  doc.querySelector = (sel) => doc.body.querySelector(sel);
  doc.addEventListener = (type, fn) => { (doc.listeners[type] = doc.listeners[type] || []).push(fn); };
  class FakeObserver { observe() {} disconnect() {} }
  const win = { listeners: {}, innerWidth: 1000, innerHeight: 800, setTimeout: () => 0, clearTimeout() {} };
  win.addEventListener = (type, fn) => { (win.listeners[type] = win.listeners[type] || []).push(fn); };
  const mk = (tag, id, cls = '') => { const e = new El(tag, doc); if (id) e.id = id; e.className = cls; return e; };
  const middle = mk('div', 'middle');
  middle.append(mk('main', 'log'), mk('div', 'welcome'));
  const bottom = mk('footer', 'bottom');
  const form = mk('form', 'composer');
  const tools = mk('div', 'tools');
  const sendGroup = mk('span', '', 'send-group');
  const pick = mk('label', '', 'mode-pick');
  const mode = mk('select', 'mode', 'option');
  pick.append(mode);
  sendGroup.append(pick, mk('button', 'stop', 'send-btn'), mk('button', 'send', 'send-btn'));
  const model = mk('button', 'model');
  model.dataset.current = 'codex/gpt-5.6-sol';
  model.append(mk('span', '', 'model-name'), mk('span', '', 'model-effort'));
  tools.append(mk('button', 'attach', 'tool-btn'), model, mk('span', '', 'spacer'), sendGroup);
  form.append(mk('textarea', 'input'), tools);
  bottom.append(mk('div', 'status'), form);
  doc.body.append(middle, mk('div', 'menu'), bottom);
  const el = (tag, cls, text) => { const e = new El(tag, doc); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const saved = { document: global.document, window: global.window, MutationObserver: global.MutationObserver, Node: global.Node };
  global.document = doc;
  global.window = win;
  global.MutationObserver = FakeObserver;
  global.Node = { DOCUMENT_POSITION_FOLLOWING: 4 };
  const restore = () => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete global[k]; else global[k] = v; } };
  let chrome = null;
  let repaints = 0;
  try {
    chrome = CH.create({ api: { postMessage: () => {} }, el, icon, form, showNote: () => {}, head: () => ({ status: 'idle', title: 'x' }), caps: () => ({}),
      items: () => [], effort: () => 'medium', hostCommands: () => [], closeCtxBox: () => {}, markdown: () => '', addImageFile: () => {}, repaintModel: () => { repaints++; } });
  } catch (e) { restore(); throw e; }
  const tell = (m) => { for (const fn of win.listeners.message || []) fn({ data: m }); if (chrome.handles(m.type)) chrome.onMessage(m); };
  return { doc, chrome, model, restore, tell, repaints: () => repaints };
}

test('on the page, the pill of a conversation on a hidden model names it once the host has told it, and the row has its efforts', () => {
  const p = page();
  try {
    p.tell({ type: 'models', models: [] });
    p.tell({ type: 'cxChromeEffort', effort: 'medium' });
    const paint = () => {
      const effort = p.chrome.givenEffort(undefined);
      p.chrome.paintModel(p.model, { current: 'codex/gpt-5.6-sol', known: null, effort });
      return `${p.model.querySelector('.model-name').textContent}${p.model.querySelector('.model-effort').textContent}`;
    };
    assert.equal(paint(), 'gpt-5.6-sol Medium', 'before the host has told it, a model the list does not have is named by its own name, where Codex\'s composer says Custom');
    const before = p.repaints();
    p.tell({ type: 'cxChromeModel', model: HIDDEN });
    assert.ok(p.repaints() > before, 'the pill and the popup are drawn again when it comes');
    assert.equal(paint(), '5.6 Sol Medium');
    assert.deepEqual(p.chrome.effortRow(p.chrome.givenEffort(undefined)).values.map((v) => v.value), ['low', 'medium', 'high', 'xhigh', 'ultra'], 'the model\'s own efforts');
    assert.deepEqual(p.chrome.listRows({ list: [{ id: 'codex/gpt-6.2-sol', name: 'GPT-6.2-Sol' }], current: 'codex/gpt-5.6-sol' }).map((r) => r.name), ['6.2 Sol'],
      'the list Codex opens has no row for it');
    p.tell({ type: 'cxChromeModel', model: null });
    assert.equal(paint(), 'gpt-5.6-sol Medium', 'told none, as for a model Codex does not have');
    p.tell({ type: 'cxChromeModel', model: { id: 42, name: ['x'] } });
    assert.equal(paint(), 'gpt-5.6-sol Medium', 'what is not a model is none');
  } finally { p.restore(); }
});

/* ---- open elsewhere ---- */

test('the banner of a Codex conversation another program has open has Codex\'s title, line and Retry', () => {
  /* chat-editor.js loads VS Code's API: the host tests' stand-in. */
  const fake = require('../host/fake-vscode');
  fake.install(fake.create().vscode);
  const { heldText } = require('../../src/host/chat-editor');
  const WORDS = 'This is open in another app\nClose it there to continue here.';
  assert.equal(heldText('', 'codex'), WORDS, 'where no program can be named');
  assert.equal(heldText('codex exec in ~/proj', 'codex'), WORDS, 'and where one can: Codex\'s page names none');
  assert.equal(heldText('', 'opencode'), 'Open in another OpenCode process.', 'the other agents\' banners are theirs');
  assert.equal(heldText('the terminal interface on pts/3', 'claude'), 'Open in the terminal interface on pts/3. This tab opens it here once it is closed there.');
  const rule = /body\[data-agent="Codex"\] \.held-bar:not\(\.held-error\) \.held-text \{[^}]*white-space: pre-line;[^}]*\}/.exec(CSS);
  assert.ok(rule, 'on a Codex page the title is a line of its own over the line under it');
  assert.match(CSS, /body\[data-agent="Codex"\] \.held-bar:not\(\.held-error\) \.held-text::first-line \{[^}]*font-weight: 600;[^}]*\}/, 'the title stands out');
});
