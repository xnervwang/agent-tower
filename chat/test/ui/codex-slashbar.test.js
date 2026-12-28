// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's slash menu and toolbar as Codex's own page has them (media/codex-chrome.js, media/codex-turn.js
 * and their host's side, src/host/codex-chrome.js, src/host/codex-composer.js, src/host/recent-models.js):
 *   the slash menu   Codex's titles (New chat, Code review, Reasoning, Model) and words (Branch this chat, Show MCP
 *                    server status, Turn plan mode on/off), Compact's share as Codex counts it, MCP's list as the
 *                    home page's, Model's Recent models and Reasoning's efforts where Codex's composer lists them
 *   the toolbar      the plan placeholder and switch, what a click on the meter did said over it, Work locally's
 *                    hover, title and Local's branch, and its row as the page's HTML says from the first frame, the
 *                    approval mode's profiles, greyed modes and Custom · Auto-review,
 *                    Ctrl+Shift+M with Ctrl alone, the slider's ring only for the keys' focus, its ticks
 *                    under the pointer and the knob's edge, IDE context's hover laid out as Codex's, the queue's names
 * A page of elements enough for codex-chrome.js create() drives the parts that are wired on the page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const CH = require('../../media/codex-chrome.js');
const T = require('../../media/codex-turn.js');
const host = require('../../src/host/codex-chrome');
const composer = require('../../src/host/codex-composer');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
/* codex-chrome.css and the model popup's sheet after it, as a conversation's page loads them. */
const CSS = read('media', 'codex-chrome.css') + read('media', 'codex-model-popup.css');
const rule = (sel) => { const i = CSS.indexOf(`${sel} {`); assert.ok(i >= 0, `no rule ${sel}`); return CSS.slice(i, CSS.indexOf('}', i)); };
const settle = () => new Promise((r) => setImmediate(r));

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
  get lastChild() { return this.children[this.children.length - 1] || null; }
  get firstElementChild() { return this.children.find((c) => c.nodeType === 1) || null; }
  get childElementCount() { return this.children.filter((c) => c.nodeType === 1).length; }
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

function page({ caps = { compact: true }, head = { status: 'idle', contextWindow: 10000, contextUsed: 1000 }, items = [], hostCommands = [], body = {} } = {}) {
  const doc = { listeners: {}, activeElement: null, keys: false };
  doc.createElement = (t) => new El(t, doc);
  doc.body = new El('body', doc);
  /* The body's data- attributes as the page's HTML gives them (src/ui/chat-panel.js). */
  Object.assign(doc.body.dataset, body);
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
  const sent = [];
  const notes = [];
  const later = [];
  const state = { caps, head, items, hostCommands, effort: 'medium' };
  const saved = { document: global.document, window: global.window, setTimeout: global.setTimeout, clearTimeout: global.clearTimeout };
  global.document = doc;
  global.window = win;
  global.setTimeout = (fn, ms) => { later.push([fn, ms]); return later.length; };
  global.clearTimeout = (id) => { if (later[id - 1]) later[id - 1][0] = () => {}; };
  const chrome = CH.create({ api: { postMessage: (m) => sent.push(m) }, el, icon, form, showNote: (t) => notes.push(t), head: () => state.head, caps: () => state.caps,
    items: () => state.items, effort: () => state.effort, hostCommands: () => state.hostCommands, closeCtxBox: () => {}, markdown: () => '', addImageFile: () => {}, repaintModel: () => {} });
  const restore = () => Object.assign(global, saved);
  const hear = (data) => { for (const fn of win.listeners.message || []) fn({ data }); if (chrome.handles(data.type)) chrome.onMessage(data); };
  const pops = () => doc.body.children.filter((c) => c.nodeType === 1 && c.classList.contains('cx-pop'));
  const tips = () => doc.body.children.filter((c) => c.nodeType === 1 && c.classList.contains('cx-tip'));
  const words = (box) => box.querySelectorAll('.cx-pop-item').map((b) => b.textContent);
  /* A slash menu row as chat.js draws one: its name and description, then codex-chrome.js's slashRow. */
  const slashRow = (it) => {
    const row = el('div', `menu-item slash${it.page ? ' page' : ''}`);
    const title = chrome.slashTitle(it);
    row.append(el('span', 'menu-name', title || `/${it.name}`), el('span', 'menu-desc', it.description || ''));
    chrome.slashRow(it, row);
    return row;
  };
  return { doc, win, chrome, sent, notes, later, state, mode, plan, ide, form, hear, pops, tips, words, slashRow, restore, el };
}
const withPage = (opts, fn) => { const p = page(opts); try { return fn(p); } finally { p.restore(); } };

/* ---- the slash menu ---- */

test('the slash menu has Codex\'s titles: New chat, Code review, Reasoning, and the rows it named already', () => {
  assert.equal(CH.slashTitle({ name: 'new' }), 'New chat');
  assert.equal(CH.slashTitle({ name: 'review' }), 'Code review');
  assert.equal(CH.slashTitle({ name: 'reasoning' }), 'Reasoning');
  assert.equal(CH.slashTitle({ name: 'model' }), '', 'the page\'s own /model keeps its name where Codex lists no Model');
  assert.deepEqual(T.REVIEW_ROWS.map((r) => [r.label, !!r.section]), [['Review uncommitted changes', false], ['Review against a base branch', true]],
    'Code review\'s second way is the title of a section of branches');
});

test('Branch chat says "Branch this chat", MCP "Show MCP server status", and Plan mode what a pick does now', () => withPage({}, (p) => {
  assert.equal(p.slashRow({ name: 'fork', page: true, description: 'Continue this session in a copy of it' }).querySelector('.menu-desc').textContent, 'Branch this chat');
  assert.equal(p.slashRow({ name: 'mcp', page: true, description: "List Codex's MCP servers" }).querySelector('.menu-desc').textContent, 'Show MCP server status');
  const plan = { name: 'plan', page: true, description: 'Turn plan mode on: Codex works out a plan with you before it changes anything' };
  assert.equal(p.slashRow(plan).querySelector('.menu-desc').textContent, 'Turn plan mode on');
  p.plan.classList.add('on');
  assert.equal(p.slashRow(plan).querySelector('.menu-desc').textContent, 'Turn plan mode off');
  assert.deepEqual([CH.planSlashWords(false), CH.planSlashWords(true)], ['Turn plan mode on', 'Turn plan mode off']);
}));

test('Compact\'s share is the last call\'s input and output out of the window, as Codex counts its totalTokens', () => withPage({}, (p) => {
  assert.equal(Math.round(CH.compactShare({ contextWindow: 10000, contextUsed: 1000, lastCall: { input: 1000, output: 500 } })), 15);
  assert.equal(Math.round(CH.compactShare({ contextWindow: 10000, contextUsed: 1000, lastCall: null })), 10, 'the context in use without a last call');
  assert.equal(CH.compactShare({ contextWindow: 0, contextUsed: 1000 }), null);
  p.state.head = { status: 'idle', contextWindow: 10000, contextUsed: 1000, lastCall: { input: 1000, cacheRead: 800, cacheWrite: 0, output: 500 } };
  assert.equal(p.slashRow({ name: 'compact', description: '' }).querySelector('.menu-desc').textContent, "Compact this chat's context (15% full)");
}));

test('MCP\'s list is the home page\'s: by name, Enabled beside it and the sign-in under it, none to pick, no row after them', async () => {
  assert.equal(host.serverForPage({ name: 'x', enabled: true }).how, 'Auth unsupported', 'a sign-in Codex does not know');
  assert.equal(host.serverForPage({ name: 'x', enabled: true, authStatus: 'unknown' }).how, 'Auth unsupported');
  const posts = [];
  const engine = { mcpServers: async () => ({ servers: [{ name: 'zeta', enabled: true, authStatus: 'oAuth', listed: true },
    { name: 'alpha', enabled: false, authStatus: 'unknown', listed: true }, { name: 'only-in-config', enabled: true, listed: false }] }) };
  const c = host.createCodexChrome({ conversation: { id: 'th', cwd: '/w' }, engine: () => engine, post: (m) => posts.push(m), vscode: {} });
  c.onMessage({ type: 'cxChromeMcp', seq: 4 });
  await settle(); await settle();
  assert.deepEqual(posts.pop(), { type: 'cxChromeMcp', seq: 4, servers: [{ name: 'alpha', state: 'Disabled', how: 'Auth unsupported' }, { name: 'zeta', state: 'Enabled', how: 'Authenticated (OAuth)' }] },
    'only those of Codex\'s status list, by name');
  withPage({}, (p) => {
    assert.equal(p.chrome.slashPick({ name: 'mcp', page: true }), true);
    assert.deepEqual(p.words(p.pops()[0]), ['Loading MCP status…']);
    const seq = p.sent.find((m) => m.type === 'cxChromeMcp').seq;
    p.hear({ type: 'cxChromeMcp', seq, servers: [{ name: 'alpha', state: 'Disabled', how: 'Auth unsupported' }, { name: 'zeta', state: 'Enabled', how: 'Authenticated (OAuth)' }] });
    const box = p.pops()[0];
    const rows = box.querySelectorAll('.cx-pop-item');
    assert.deepEqual(rows.map((b) => [b.querySelector('.cx-pop-name').textContent, b.querySelector('.cx-pop-side').textContent, b.querySelector('.cx-pop-desc').textContent, b.disabled]),
      [['alpha', 'Disabled', 'Auth unsupported', true], ['zeta', 'Enabled', 'Authenticated (OAuth)', true]]);
    assert.equal(box.textContent.includes('Show MCP server status'), false, 'no row after the servers');
    p.hear({ type: 'cxChromeMcp', seq, servers: [], error: 'spawn ENOENT' });
    assert.deepEqual(p.words(p.pops()[0]), ['Unable to load MCP status'], 'Codex\'s words alone, without the error');
  });
  assert.match(rule('.cx-pop.cx-mcp .cx-pop-item:disabled'), /opacity: 0\.5;/);
});

test('Reasoning is listed for a sign-in that takes an OpenAI account, its description the effort in use, its list the efforts', () => withPage({}, (p) => {
  assert.equal(composer.takesModelRows({ authMethod: 'chatgpt', requiresAuth: true }), true);
  assert.equal(composer.takesModelRows({ authMethod: null, requiresAuth: true }), true, 'signed out of a provider that takes an OpenAI sign-in');
  assert.equal(composer.takesModelRows({ authMethod: 'amazonBedrock', requiresAuth: false }), false, 'Codex lists neither for a provider that needs no OpenAI sign-in');
  assert.equal(composer.takesModelRows({ authMethod: 'copilot', requiresAuth: true }), false, 'nor for Copilot\'s');
  p.hear({ type: 'options', options: [{ id: 'effort', value: 'medium', values: [{ value: 'low' }, { value: 'medium' }, { value: 'high' }] }] });
  p.state.hostCommands = [{ name: 'reasoning' }];
  const row = p.slashRow({ name: 'reasoning', page: true, description: 'Change the reasoning effort' });
  assert.deepEqual([row.querySelector('.menu-name').textContent, row.querySelector('.menu-desc').textContent], ['Reasoning', 'Medium']);
  assert.ok(row.querySelector('.codicon-chevron-right'), 'a list of its own');
  assert.equal(p.chrome.slashPick({ name: 'reasoning', page: true }), true);
  const items = p.pops()[0].querySelectorAll('.cx-pop-item');
  assert.deepEqual(items.map((b) => [b.querySelector('.cx-pop-name').textContent, !!b.querySelector('.cx-pop-tick')]), [['Light', false], ['Medium', true], ['High', false]],
    'the effort in use has Codex\'s check (codex-panel-cx101icons3.test.js)');
  items[2].click();
  assert.deepEqual(p.sent.pop(), { type: 'setOption', id: 'effort', value: 'high' });
}));

test('the host lists Reasoning from the engine\'s authState(), and the commands change when the sign-in does', async () => {
  let auth = { authMethod: 'amazonBedrock', requiresAuth: false };
  /* Every listener of the account's changes: the header's part listens too. */
  const listeners = [];
  const changed = () => { for (const fn of listeners) fn(); };
  const asked = [];
  const engine = { authState: async (o) => { asked.push(o); return auth; }, onDidChangeCodexSettings: () => ({ dispose() {} }),
    onDidChangeAccountInfo: (fn) => { listeners.push(fn); return { dispose() {} }; } };
  let told = 0;
  const c = composer.createCodexComposer({ conversation: { id: 'th', cwd: '/w', on: () => () => {} }, engine: () => engine, post: () => {}, vscode: {}, onCommands: () => { told++; } });
  c.onMessage({ type: 'codexReady' });
  for (let i = 0; i < 6; i++) await settle();
  assert.deepEqual(asked[0], { sessionId: 'th' });
  assert.equal(c.pageCommands().some((x) => x.name === 'reasoning'), false);
  assert.equal(told, 0);
  auth = { authMethod: 'chatgpt', requiresAuth: true };
  changed();
  for (let i = 0; i < 6; i++) await settle();
  assert.deepEqual(c.pageCommands().find((x) => x.name === 'reasoning'), composer.REASONING);
  assert.equal(told, 1, 'the page is sent its commands again');
  assert.equal(c.runs('reasoning'), true, 'its list is the page\'s, the host runs nothing for it');
  assert.equal(c.run('reasoning'), undefined);
});

test('Model is Codex\'s own row there: no description, and Recent models with its three keys, the effort under each and the speed beside it', () => withPage({}, (p) => {
  const it = { name: 'model', page: true, description: 'Choose the model' };
  assert.equal(p.slashRow(it).querySelector('.menu-desc').textContent, 'Choose the model', 'the page\'s own /model where Codex lists no Model');
  assert.equal(p.chrome.slashPick(it), false);
  p.state.hostCommands = [{ name: 'reasoning' }];
  const row = p.slashRow(it);
  assert.deepEqual([row.querySelector('.menu-name').textContent, row.querySelector('.menu-desc').textContent], ['Model', '']);
  assert.equal(p.chrome.slashPick(it), true);
  const ask = p.sent.pop();
  assert.equal(ask.type, 'cxChromeRecent');
  p.hear({ type: 'cxChromeRecent', seq: ask.seq, rows: [{ model: 'gpt-5.6-sol', name: 'GPT-5.6-Sol', effort: 'high', tier: 'fast', tierName: 'Fast' },
    { model: 'gpt-5.5', name: 'GPT-5.5', effort: 'medium', tier: null }] });
  const box = p.pops()[0];
  assert.deepEqual(box.querySelector('.cx-pop-title').textContent, `Recent models${CH.RECENT_KEY(false)}`);
  const items = box.querySelectorAll('.cx-pop-item');
  assert.deepEqual(items.map((b) => [b.querySelector('.cx-pop-key').textContent, b.querySelector('.cx-pop-name').textContent, b.querySelector('.cx-pop-desc').textContent,
    b.querySelector('.cx-pop-trail') ? b.querySelector('.cx-pop-trail').textContent : '']), [['1', '5.6 Sol', 'High', 'Fast'], ['2', '5.5', 'Medium', '']]);
  box.fire('keydown', { key: '2' });
  assert.deepEqual(p.sent.slice(-1), [{ type: 'setModel', id: 'codex/gpt-5.5' }], 'its key picks it: the model, then its effort once the page has its efforts');
  assert.equal(CH.recentKey({ key: 'm', altKey: true }, false), true, 'Alt+M opens it, as Codex\'s');
  assert.equal(CH.recentKey({ key: 'm', ctrlKey: true, metaKey: true }, true), true, 'Ctrl+Cmd+M on a Mac');
}));

test('the host keeps the combinations turns start with, the latest first, and Recent models picks three as Codex\'s composer does', async () => {
  const recent = require('../../src/host/recent-models');
  let kept = [];
  const memo = { get: (k, d) => (k === recent.RECENT_KEYS.codex ? kept : d), update: async (k, v) => { if (k === recent.RECENT_KEYS.codex) kept = v; } };
  assert.equal(recent.RECENT_KEYS.codex, 'agentTower.chat.codexRecentModels');
  let model = 'codex/gpt-5.5';
  let effort = 'medium';
  const listeners = new Set();
  const conversation = { id: 'th', cwd: '/w', getModel: () => model, options: () => [{ id: 'effort', value: effort }], givenEffort: async () => '',
    on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); } };
  const models = [{ id: 'codex/gpt-5.6-sol', name: 'GPT-5.6-Sol', efforts: ['low', 'medium', 'high'], defaultEffort: 'medium' },
    { id: 'codex/gpt-5.5', name: 'GPT-5.5', efforts: ['low', 'medium', 'high'], defaultEffort: 'high' }, { id: 'codex/o3', name: 'o3', efforts: ['high'], defaultEffort: 'high' }];
  const posts = [];
  const c = host.createCodexChrome({ conversation, engine: () => ({ listModels: async () => models }), post: (m) => posts.push(m), vscode: {}, memo,
    tiers: () => ({ tiers: [{ id: 'fast', name: 'Fast' }], selected: model === 'codex/gpt-5.6-sol' ? 'fast' : null }) });
  c.ready();
  for (const fn of listeners) fn({ type: 'turnStart' });
  model = 'codex/gpt-5.6-sol'; effort = 'high';
  for (const fn of listeners) fn({ type: 'turnStart' });
  for (const fn of listeners) fn({ type: 'turnStart' });
  await settle();
  assert.deepEqual(kept, [{ model: 'gpt-5.6-sol', effort: 'high', tier: 'fast' }, { model: 'gpt-5.5', effort: 'medium', tier: null }], 'once each, the latest first');
  c.onMessage({ type: 'cxChromeRecent', seq: 7 });
  await settle(); await settle();
  assert.deepEqual(posts.find((m) => m.type === 'cxChromeRecent'), { type: 'cxChromeRecent', seq: 7, rows: [
    { model: 'gpt-5.6-sol', name: 'GPT-5.6-Sol', effort: 'high', tier: 'fast', tierName: 'Fast' }, { model: 'gpt-5.5', name: 'GPT-5.5', effort: 'medium', tier: null, tierName: '' },
    { model: 'gpt-5.5', name: 'GPT-5.5', effort: 'high', tier: null, tierName: '' }] }, 'the kept ones, then the first other model Codex lists at its default effort');
  assert.deepEqual(recent.recentRows({ recent: [{ model: 'gone', effort: 'low' }, { model: 'gpt-5.5', effort: 'xhigh' }, { model: 'gpt-5.5', effort: 'low', tier: 'ultra' }],
    models, current: { model: 'codex/gpt-5.5', effort: 'low', tier: null }, tiers: null }).map((r) => `${r.model}:${r.effort}`), ['gpt-5.5:low', 'gpt-5.6-sol:medium', 'o3:high'],
  'a model Codex does not list, an effort the model does not take and a speed there is none of are left out');
  assert.equal(recent.withRecent(Array.from({ length: 40 }, (_, i) => ({ model: `m${i}`, effort: '' })), { model: 'new' }).length, recent.MAX_RECENT);
  const child = host.createCodexChrome({ conversation: { ...conversation, parent: () => ({ id: 'p' }) }, engine: () => null, post: () => {}, vscode: {}, memo });
  const before = JSON.stringify(kept);
  child.ready();
  for (const fn of [...listeners].slice(-1)) fn({ type: 'turnStart' });
  await settle();
  assert.equal(JSON.stringify(kept), before, 'a sub-agent\'s turns are not kept');
});

/* ---- the reply's … menu ---- */

test('Branch in new chat has no hover, only its name for a screen reader, as Codex\'s', () => {
  const [row] = CH.replyRows([], { branch: true, branchable: true });
  assert.equal(row.title, undefined);
  assert.equal(row.aria, 'Branch in new chat');
  assert.doesNotMatch(read('media', 'codex-chrome.js'), /A new conversation with everything up to this reply/);
});

/* ---- the toolbar ---- */

test('plan mode\'s placeholder ends in three full stops, and its switch\'s hover is Turn plan mode off', () => {
  assert.equal(T.PLAN_PLACEHOLDER, 'Describe your task to generate a plan...');
  assert.equal(CH.placeholderOf({ plan: true }), 'Describe your task to generate a plan...');
  const PLAN = (value) => ({ id: 'collaborationMode', value, values: [{ value: 'default' }, { value: 'plan', name: 'Plan' }] });
  assert.equal(T.planToggle([PLAN('plan')]).title, 'Turn plan mode off');
});

test('a click on the meter says over it what came of it: Compaction started, Could not compact, the turn in progress, no answer yet', async () => {
  assert.deepEqual([CH.compactSaid('started'), CH.compactSaid('failed', 'no thread'), CH.compactSaid('failed', '')], ['Compaction started', 'Could not compact: no thread', 'Could not compact: Codex refused']);
  withPage({}, (p) => {
    const ring = p.el('button', 'ring');
    p.doc.body.append(ring);
    p.sent.splice(0);
    assert.equal(p.chrome.ringClick({ currentTarget: ring, target: ring, stopPropagation() {} }), true);
    const ask = p.sent.pop();
    assert.equal(ask.type, 'cxChromeCompact');
    assert.equal(p.chrome.ringClick({ currentTarget: ring, target: ring, stopPropagation() {} }), true);
    assert.equal(p.sent.length, 0, 'one click at a time');
    p.hear({ type: 'cxChromeCompacted', seq: ask.seq, outcome: 'started' });
    assert.deepEqual(p.tips().map((t) => t.textContent), ['Compaction started']);
    assert.ok(p.later.some(([, ms]) => ms === CH.FLASH_MS), 'for a while');
    p.chrome.ringClick({ currentTarget: ring, target: ring, stopPropagation() {} });
    p.hear({ type: 'cxChromeCompacted', seq: p.sent.pop().seq, outcome: 'failed', reason: 'thread not loaded' });
    assert.deepEqual(p.tips().map((t) => t.textContent), ['Could not compact: thread not loaded']);
    p.chrome.ringClick({ currentTarget: ring, target: ring, stopPropagation() {} });
    p.sent.pop();
    const [run, ms] = p.later.filter(([, m]) => m === CH.COMPACT_WAIT_MS).pop();
    assert.equal(ms, 8000);
    run();
    assert.deepEqual(p.tips().map((t) => t.textContent), ['Asked Codex to compact this conversation; it has not answered yet']);
    p.state.head = { status: 'running', contextWindow: 10000 };
    p.chrome.ringClick({ currentTarget: ring, target: ring, stopPropagation() {} });
    assert.deepEqual([p.tips().map((t) => t.textContent), p.notes], [['Compact is disabled while a chat is in progress'], []], 'on the meter, not over the message box');
  });
  const events = new Set();
  const posts = [];
  const conversation = { id: 'th', on: (fn) => { events.add(fn); return () => events.delete(fn); }, compact: async () => { for (const fn of [...events]) fn({ type: 'compaction', status: 'failed', error: 'no thread' }); return null; } };
  const c = host.createCodexChrome({ conversation, engine: () => null, post: (m) => posts.push(m), vscode: {} });
  c.onMessage({ type: 'cxChromeCompact', seq: 3 });
  await settle(); await settle();
  assert.deepEqual(posts.pop(), { type: 'cxChromeCompacted', seq: 3, outcome: 'failed', reason: 'no thread' });
  conversation.compact = async () => null;
  c.onMessage({ type: 'cxChromeCompact', seq: 4 });
  await settle(); await settle();
  assert.deepEqual(posts.pop(), { type: 'cxChromeCompacted', seq: 4, outcome: 'started', reason: '' });
  assert.equal(events.size, 0, 'it listens only while it asks');
});

test('Work locally: Codex\'s hover, Work in over a conversation that has not started, Local\'s branch, and no button there outside git', async () => {
  assert.deepEqual([CH.WHERE_HOVER, CH.whereTitle(false), CH.whereTitle(true), CH.localHover('main'), CH.localHover('')],
    ['Select where to run the chat', 'Work in', 'Continue in', 'Work on main', 'Work on your branch']);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cxwhere-'));
  fs.mkdirSync(path.join(dir, '.git'));
  fs.writeFileSync(path.join(dir, '.git', 'HEAD'), 'ref: refs/heads/feature/x\n');
  const plain = fs.mkdtempSync(path.join(os.tmpdir(), 'cxwhere-'));
  const posts = [];
  /* The branch as src/host/git-info.js reads it from .git/HEAD; asked only in a repository. */
  const asked = [];
  const git = { branchOf: async (d) => { asked.push(d); return require('../../src/host/git-info').branchIn(fs.readFileSync(path.join(d, '.git', 'HEAD'), 'utf8')); } };
  host.createCodexChrome({ conversation: { id: 'a', cwd: dir }, engine: () => null, post: (m) => posts.push(m), vscode: {}, git }).ready();
  host.createCodexChrome({ conversation: { id: 'b', cwd: plain }, engine: () => null, post: (m) => posts.push(m), vscode: {}, git }).ready();
  await settle(); await settle();
  assert.deepEqual(asked, [dir]);
  const said = posts.filter((m) => m.type === 'cxChromeWhere');
  assert.deepEqual([said.find((m) => m.git), said.find((m) => !m.git)], [{ type: 'cxChromeWhere', git: true, branch: 'feature/x' }, { type: 'cxChromeWhere', git: false, branch: '' }]);
  withPage({}, (p) => {
    const btn = p.doc.body.querySelector('.cx-where-btn');
    assert.equal(btn.getAttribute('aria-label'), 'Select where to run the chat');
    p.hear({ type: 'cxChromeWhere', git: true, branch: 'main' });
    btn.click();
    const box = p.pops()[0];
    assert.equal(box.querySelector('.cx-pop-title').textContent, 'Work in');
    assert.ok(!box.querySelector('.cx-pop-item').title, 'Work on main is a styled hover beside the row, not a native title (codex-panel-chrome2)');
    p.state.items = [{ kind: 'user', id: 'u1' }];
    btn.click(); btn.click();
    assert.equal(p.pops()[0].querySelector('.cx-pop-title').textContent, 'Continue in');
    p.state.items = [];
    p.hear({ type: 'cxChromeWhere', git: false, branch: '' });
    assert.equal(btn.parentNode.hidden, true, 'not over a conversation that has not started outside git');
    p.state.items = [{ kind: 'user', id: 'u1' }];
    p.chrome.paint();
    assert.equal(btn.parentNode.hidden, false);
  });
  /* Before its first state the page cannot tell whether the conversation has started, so it keeps Work locally's row
     when the host says the folder is outside git: hiding it would make an opened conversation's row flicker for a
     frame. */
  withPage({ head: null }, (p) => {
    const btn = p.doc.body.querySelector('.cx-where-btn');
    p.hear({ type: 'cxChromeWhere', git: false, branch: '' });
    assert.equal(btn.parentNode.hidden, false, 'kept before the first state');
  });
  /* When the host also says whether the conversation has started, the page does not wait for its first state: an opened
     conversation keeps the row, and a new one outside git hides it at once. */
  withPage({ head: null }, (p) => {
    const btn = p.doc.body.querySelector('.cx-where-btn');
    p.hear({ type: 'cxChromeWhere', git: false, branch: '', started: true });
    assert.equal(btn.parentNode.hidden, false, 'an opened conversation keeps it');
  });
  withPage({ head: null }, (p) => {
    const btn = p.doc.body.querySelector('.cx-where-btn');
    p.hear({ type: 'cxChromeWhere', git: false, branch: '', started: false });
    assert.equal(btn.parentNode.hidden, true, 'a new one outside git hides it before the first state');
  });
});

test('Work locally and the sidebar header are shown or hidden from the page\'s first frame, according to what its HTML says about git and about whether the conversation has started', () => {
  /* host.whereOf gives both, as the host sees them. */
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cxwhere-'));
  fs.mkdirSync(path.join(dir, '.git'));
  fs.writeFileSync(path.join(dir, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  const plain = fs.mkdtempSync(path.join(os.tmpdir(), 'cxwhere-'));
  assert.deepEqual([host.whereOf({ cwd: dir, hasThread: () => false }), host.whereOf({ cwd: plain, hasThread: () => true }), host.whereOf({ cwd: plain }), host.whereOf(null)],
    [{ git: true, started: false }, { git: false, started: true }, { git: false }, { git: false }], 'started only where the conversation has a thread');
  assert.deepEqual([CH.whereBoot({ dataset: { cxWhere: '{"git":false,"started":false}' } }), CH.whereBoot({ dataset: { cxWhere: '{"git":true}' } }),
    CH.whereBoot({ dataset: {} }), CH.whereBoot({ dataset: { cxWhere: '{' } })], [{ git: false, started: false }, { git: true }, null, null]);
  /* A Codex page's HTML carries it, and no other page's. */
  const { ChatPanel } = require('../../src/ui/chat-panel');
  const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
  const { createFakeConversation } = require('./fake-conversation');
  const htmlOf = (engine, cwd, thread) => {
    const panel = createFakePanel();
    const conversation = createFakeConversation({ turns: [] });
    Object.assign(conversation, { engine, cwd, hasThread: () => thread });
    const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
    try { return panel.webview.html; } finally { chat.dispose(); }
  };
  const said = (html) => { const m = /<body [^>]*data-cx-where="([^"]*)"/.exec(html); return m ? JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&')) : null; };
  assert.deepEqual([said(htmlOf('codex', plain, false)), said(htmlOf('codex', dir, true)), said(htmlOf('opencode', plain, false)), said(htmlOf('claude', plain, false))],
    [{ git: false, started: false }, { git: true, started: true }, null, null]);
  /* From the HTML alone, before any message from the host and before the page's first state: a new conversation
     outside git has no Work locally row, and in the sidebar Codex's header is hidden but keeps its space; an opened
     conversation keeps the row, and so does a later message from the host. */
  withPage({ head: null, body: { cxWhere: JSON.stringify({ git: false, started: false }) } }, (p) => {
    assert.deepEqual([p.doc.body.querySelector('.cx-where').hidden, p.doc.getElementById('cxHead').hasAttribute('data-fresh')], [true, true], 'a new conversation outside git');
    p.hear({ type: 'cxChromeWhere', git: false, branch: '', started: false });
    assert.equal(p.doc.body.querySelector('.cx-where').hidden, true);
  });
  withPage({ head: null, body: { cxWhere: JSON.stringify({ git: true, started: false }) } }, (p) => {
    assert.deepEqual([p.doc.body.querySelector('.cx-where').hidden, p.doc.getElementById('cxHead').hasAttribute('data-fresh')], [false, true], 'a new conversation in a repository');
  });
  withPage({ head: null, body: { cxWhere: JSON.stringify({ git: false, started: true }) } }, (p) => {
    assert.deepEqual([p.doc.body.querySelector('.cx-where').hidden, p.doc.getElementById('cxHead').hasAttribute('data-fresh')], [false, false], 'an opened conversation');
    p.hear({ type: 'cxChromeWhere', git: false, branch: '', started: true });
    assert.equal(p.doc.body.querySelector('.cx-where').hidden, false);
  });
  withPage({ head: null }, (p) => {
    assert.deepEqual([p.doc.body.querySelector('.cx-where').hidden, p.doc.getElementById('cxHead').hasAttribute('data-fresh')], [false, false], 'with nothing in the HTML, both wait for the host or the first state');
  });
});

test('the approval mode: a named profile, a mode the requirements leave out, and Custom', () => withPage({}, (p) => {
  const rows = CH.approvalRows([{ value: 'ask', name: 'Ask for approval', description: 'Always ask' }, { value: 'full-access', name: 'Full access', disabledBy: 'requirements' },
    { value: 'profile:locked', name: 'locked', kind: 'profile' }, { value: 'profile:team', name: 'team', kind: 'profile', description: 'Team rules' }], 'ask');
  assert.deepEqual(rows.map((r) => [r.value, r.description, r.icon, r.disabled]), [
    ['ask', 'Always ask', 'person', false], ['full-access', 'Disabled by requirements.toml', 'warning', true],
    ['profile:locked', 'Uses the permissions defined by this profile', 'workspace-trusted', false], ['profile:team', 'Team rules', 'workspace-trusted', false]]);
  assert.deepEqual([Object.keys(CH.DISABLED_WORDS).sort(), Object.keys(CH.KIND_ICONS), CH.AUTO_REVIEW_WORD, CH.MODE_HOVER_AUTO],
    [['required', 'requirements', 'sandbox'], ['profile'], undefined, undefined], 'only the reasons and kinds the engine gives, with no Managed row and no Auto-review word');
  for (const [v, n] of [['ask', 'Ask for approval'], ['full-access', 'Full access'], ['custom', 'Custom (config.toml)']]) { const o = p.el('option'); o.value = v; o.textContent = n; p.mode.append(o); }
  p.mode.value = 'custom';
  p.hear({ type: 'options', options: [{ id: 'mode', value: 'custom', values: [{ value: 'ask' }, { value: 'full-access', disabledBy: 'requirements' }, { value: 'custom' }] }] });
  p.chrome.paint();
  const btn = p.doc.body.querySelector('.cx-mode');
  assert.deepEqual([btn.querySelector('.cx-mode-words').textContent, btn.getAttribute('aria-label')], ['Custom', 'Approval mode: Custom (config.toml)']);
  btn.click();
  const items = p.pops()[0].querySelectorAll('.cx-pop-item');
  assert.deepEqual(items.map((b) => [b.querySelector('.cx-pop-name').textContent, b.disabled]), [['Ask for approval', false], ['Full access', true], ['Custom (config.toml)', false]]);
  assert.equal(items[1].querySelector('.cx-pop-desc').textContent, 'Disabled by requirements.toml');
}));

test('the approval mode: the conversation\'s own mode that the menu has no row for, and the reasons Codex\'s menu gives', () => withPage({}, (p) => {
  const rows = CH.approvalRows([{ value: 'ask', name: 'Ask for approval', description: 'Always ask', disabledBy: 'required' },
    { value: 'auto-review', name: 'Approve for me', description: 'Only ask', disabledBy: 'sandbox' }, { value: 'full-access', name: 'Full access', description: 'Unrestricted' },
    { value: 'custom', name: 'Custom (config.toml)', description: 'Uses permissions defined in config.toml', listed: false }], 'custom');
  assert.deepEqual(rows.map((r) => [r.value, r.description, r.disabled, r.current]), [['ask', 'Always ask', true, false],
    ['auto-review', 'Requires default sandboxed permissions in this workspace', true, false], ['full-access', 'Unrestricted', false, false]],
  'a mode the required automatic review rules out is greyed with its own line; one the sandbox rules out says so; the conversation\'s own Custom has no row');
  for (const [v, n] of [['ask', 'Ask for approval'], ['auto-review', 'Approve for me'], ['full-access', 'Full access'], ['custom', 'Custom (config.toml)']]) { const o = p.el('option'); o.value = v; o.textContent = n; p.mode.append(o); }
  p.mode.value = 'custom';
  p.hear({ type: 'options', options: [{ id: 'mode', value: 'custom', values: [{ value: 'ask' }, { value: 'auto-review' }, { value: 'full-access' }, { value: 'custom', listed: false }] }] });
  p.chrome.paint();
  const btn = p.doc.body.querySelector('.cx-mode');
  assert.equal(btn.querySelector('.cx-mode-words').textContent, 'Custom', 'the button names the conversation\'s own mode');
  btn.click();
  const items = p.pops()[0].querySelectorAll('.cx-pop-item');
  assert.deepEqual(items.map((b) => [b.querySelector('.cx-pop-name').textContent, / current\b/.test(b.className)]), [['Ask for approval', false], ['Approve for me', false], ['Full access', false]],
    'and the menu lists Codex\'s three modes with none lit, as Codex\'s menu has them for settings of no mode');
}));

test('Ctrl+Shift+M is Codex\'s with Ctrl itself, also on a Mac, on both pages', () => {
  assert.equal(CH.modelKey({ key: 'M', shiftKey: true, ctrlKey: true }), true);
  assert.equal(CH.modelKey({ key: 'M', shiftKey: true, metaKey: true }), false, 'Cmd+Shift+M stays VS Code\'s');
  assert.equal(CH.modelKey({ key: 'M', shiftKey: true, ctrlKey: true, metaKey: true }), false);
  withPage({}, (p) => {
    const m = p.el('button');
    m.id = 'model';
    p.form.append(m);
    let clicks = 0;
    m.addEventListener('click', () => { clicks++; });
    /* The key is taken on the window, where VS Code would also open its Problems panel for one that bubbles there. */
    const key = (more) => { const ev = { key: 'M', shiftKey: true, ctrlKey: false, metaKey: false, altKey: false, preventDefault() { this.prevented = true; },
      stopImmediatePropagation() { this.stopped = true; }, ...more }; for (const fn of p.win.listeners.keydown || []) fn(ev); return ev; };
    assert.equal(key({ metaKey: true }).prevented, undefined);
    assert.equal(clicks, 0);
    const taken = key({ ctrlKey: true });
    assert.deepEqual([taken.prevented, taken.stopped, clicks], [true, true, 1], 'Ctrl+Shift+M opens the model popup and goes no further');
  });
  assert.match(read('media', 'codex-home.js'), /if \(!H\.codex \|\| modelBtn\.hidden \|\| !CH\.modelKey\(e\)\) return;/);
});

test('the slider\'s knob has its ring only while the keys gave the track the focus, as Codex\'s data-keyboard-focused', () => {
  const listeners = {};
  const track = { dataset: {}, attrs: {}, keys: false, addEventListener: (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); },
    setAttribute(k, v) { this.attrs[k] = v; }, matches() { return this.keys; } };
  const fire = (t, ev = {}) => (listeners[t] || []).forEach((fn) => fn(ev));
  CH.keyboardFocus(track);
  CH.keyboardFocus(track);
  assert.equal(listeners.focus.length, 1, 'marked once');
  assert.equal(track.attrs['data-keyboard-focused'], 'false');
  fire('focus');
  assert.equal(track.attrs['data-keyboard-focused'], 'false', 'a focus the pointer gave');
  track.keys = true;
  fire('focus');
  assert.equal(track.attrs['data-keyboard-focused'], 'true', 'a focus the keys gave');
  fire('pointermove');
  assert.equal(track.attrs['data-keyboard-focused'], 'false');
  fire('keydown', { key: 'ArrowRight' });
  assert.equal(track.attrs['data-keyboard-focused'], 'true');
  fire('pointerdown');
  assert.equal(track.attrs['data-keyboard-focused'], 'false');
  assert.ok(CSS.includes('.cx-mp-slide .home-effort-track[data-keyboard-focused="true"]:focus .home-effort-stop.current {'), 'the home page\'s slider, the one left');
  assert.equal(CSS.includes('.cx-mp-slide .home-effort-track:focus .home-effort-stop.current'), false, 'no ring for any focus');
  assert.match(read('media', 'codex-chrome.js'), /for \(const s of track\.querySelectorAll\('\.cx-effort-stop, \.home-effort-stop'\)\) \{[^\n]*\}\n\s+keyboardFocus\(track\);/, 'each slider either page draws');
});

test('the home page\'s slider\'s ticks grow under the pointer while it is not pressed, and the knob has Codex\'s half-pixel edge', () => {
  const side = read('src', 'host', 'chat-sidebar.js');
  assert.match(side, /\.home-effort-track:not\(\[data-pointer-down="true"\]\) \.home-effort-stop:not\(\.current\):hover \{ transform: translate\(-50%, -50%\) scale\(2\); filter: brightness\(\.85\); \}/);
  assert.match(side, /\.home-effort-stop\.current \{[^}]*border: 0\.5px solid color-mix\(in oklab, var\(--vscode-foreground\) 12%, transparent\);/);
  assert.doesNotMatch(CSS, /\n\.model-effort-box\.cx-effort \.cx-effort-stop/, 'a conversation\'s page has the panel\'s steps (codex-shared-menus.test.js)');
});

test('IDE context\'s hover is centred 4px over it, broken after "such as", with /ide as a key', () => withPage({}, (p) => {
  assert.deepEqual(CH.IDE_TIP, { lines: ['Include context from IDE such as', 'selection state and open files'], key: '/ide', after: 'to toggle' });
  assert.match(read('media', 'codex-chrome.js'), /if \(ideBtn\) tip\(ideBtn, IDE_TIP, \{ centre: true \}\);/);
  p.ide.fire('mouseenter');
  p.later.filter(([, ms]) => ms === 300).pop()[0]();
  const [box] = p.tips();
  assert.equal(box.className, 'cx-tip cx-tip-codex cx-tip-centre');
  const main = box.querySelector('.cx-tip-main');
  assert.deepEqual(main.children.map((c) => (c.nodeType === 1 ? c.tagName : c.textContent)), ['Include context from IDE such as', 'BR', 'selection state and open files']);
  assert.deepEqual([box.querySelector('.cx-tip-key').tagName, box.querySelector('.cx-tip-key').textContent, box.querySelector('.cx-tip-keyline').textContent], ['KBD', '/ide', '/ideto toggle']);
  assert.match(rule('.cx-tip.cx-tip-centre'), /text-align: center;/);
  assert.equal(box.style.top, `${400 - 40 - 4}px`, '4px over the button');
  assert.equal(box.style.left, `${100 + 60 - 80}px`, 'its middle over the button\'s');
}));

test('the queue\'s buttons are named as Codex\'s, and Turn on queueing has its words', () => {
  assert.equal(T.QUEUE_WORDS.remove, 'Delete queued message');
  assert.equal(T.QUEUE_WORDS.more, 'Queued message actions');
  assert.equal(T.QUEUE_WORDS.turnOn, 'Turn on queueing');
});

/* ---- the speeds' rows, the rows that open a list, the placeholder with background agents, Ctrl+F ---- */

test('a speed\'s row is titled by the speed\'s name the host gives, Fast, Ultrafast or another\'s own, as Codex\'s composer titles it', () => withPage({}, (p) => {
  p.hear({ type: 'codexSpeeds', available: true, selected: null, tiers: [{ id: 'priority', name: 'Fast', description: '1.5x speed, increased usage', kind: 'fast', command: 'fast' },
    { id: 'flex', name: 'Flex', description: 'Cheaper', kind: null, command: 'flex' }] });
  assert.equal(p.chrome.slashTitle({ name: 'fast', page: true }), 'Fast');
  assert.equal(p.chrome.slashTitle({ name: 'flex', page: true }), 'Flex', 'another speed by its own name, not /flex');
  assert.equal(p.slashRow({ name: 'flex', page: true, description: 'Cheaper' }).querySelector('.menu-name').textContent, 'Flex');
  assert.equal(p.chrome.slashTitle({ name: 'flex' }), '', 'an agent\'s own /flex keeps its name');
  p.hear({ type: 'codexSpeeds', available: false, tiers: [] });
  assert.equal(p.chrome.slashTitle({ name: 'flex', page: true }), '', 'no speeds, no title from them');
  assert.equal(p.chrome.slashTitle({ name: 'fast', page: true }), 'Fast', 'Fast keeps its name');
}));

test('/approve has › as its list of denials opens, /persistent while it lists models, as on Codex\'s composer', () => withPage({}, (p) => {
  const chevron = (row) => !!row.querySelector('.codicon-chevron-right');
  assert.equal(chevron(p.slashRow({ name: 'approve', page: true, description: 'Approve a recent auto-review denial' })), true);
  assert.equal(p.chrome.slashPick({ name: 'approve', page: true }), false, 'the composer\'s part opens its list, not this one');
  const persistent = { name: 'persistent', page: true, description: 'Keep working on long-running tasks' };
  assert.equal(chevron(p.slashRow(persistent)), false, 'none before the host says');
  p.hear({ type: 'codexPersistent', submenu: true });
  assert.equal(chevron(p.slashRow(persistent)), true, 'a list of models to pick from');
  p.hear({ type: 'codexPersistent', submenu: false });
  assert.equal(chevron(p.slashRow(persistent)), false, 'none where the conversation\'s own model is put on straight away');
  assert.equal(chevron(p.slashRow({ name: 'approve', description: '' })), false, 'an agent\'s own /approve has none');
}));

test('a conversation whose latest turn started background agents asks for a follow-up or an agent tagged, as Codex\'s placeholder', () => withPage({}, (p) => {
  assert.equal(CH.placeholderOf({ started: true, agents: true }), 'Ask for follow up changes or @ to tag an agent');
  assert.equal(CH.placeholderOf({ started: true }), 'Ask for follow-up changes');
  assert.equal(CH.placeholderOf({ agents: true }), 'Ask Codex anything. @ to use plugins or mention files', 'not before the first message');
  assert.equal(CH.placeholderOf({ started: true, agents: true, plan: true }), 'Describe your task to generate a plan...', 'plan mode\'s first');
  const user = { kind: 'user', turn: 't1' };
  const call = { kind: 'tool', turn: 't2', child: { childId: 'sub-made-up-1', title: 'Look' } };
  assert.equal(CH.agentsShown([user, call]), true, 'a call of the latest turn started one');
  assert.equal(CH.agentsShown([user, { kind: 'subagent', turn: 't2', childId: 'sub-made-up-2' }]), true, 'or one on a row of its own');
  assert.equal(CH.agentsShown([call, { kind: 'user', turn: 't3' }]), false, 'an earlier turn\'s');
  assert.equal(CH.agentsShown([user, call, { kind: 'permission', turn: 't2' }]), false, 'while a request waits for the user over the message box');
  assert.equal(CH.agentsShown([user, call, { kind: 'permission', turn: 't2', decision: 'allow' }]), true);
  p.state.items = [user, call];
  assert.equal(p.chrome.placeholder({ started: true, plan: false }), 'Ask for follow up changes or @ to tag an agent', 'the page reads its own log');
  p.state.items = [user];
  assert.equal(p.chrome.placeholder({ started: true, plan: false }), 'Ask for follow-up changes');
}));

