// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation's page shares with the other agents' pages, drawn as the Claude Code panel draws it
 * (src/ui/chat-panel.js, media/codex-chrome.js and .css), with what is Codex's own kept in it:
 *   the header       in a tab the header every page has there, Codex's More and Settings first among its buttons;
 *                    a sub-agent's back button and name in it
 *   the toolbar      the same buttons in the same order as the other pages; the approval mode's button where their
 *                    mode is, drawn as it is: its icon and name, no fill, only its icon in a narrow row
 *   the empty page   the agent's mark, a line under it and the folder's latest conversations
 * A page of elements enough for codex-chrome.js create() drives the parts that are wired on the page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CSS = read('media', 'codex-chrome.css');
const rule = (sel) => { const i = CSS.indexOf(`\n${sel} {\n`); assert.ok(i >= 0, `no rule ${sel}`); return CSS.slice(i, CSS.indexOf('\n}', i)); };

/* The page a conversation of `engine` gets, in a tab or in the sidebar, as written, and its panel. */
function built(engine, { inSidebar = false, recent = null } = {}) {
  const panel = createFakePanel();
  if (inSidebar) panel.inSidebar = true;
  const conversation = Object.assign(createFakeConversation({ turns: [] }), { engine });
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {},
    ...(recent ? { recent } : {}) });
  return { panel, chat, html: panel.webview.html };
}
const htmlOf = (engine, opts) => { const b = built(engine, opts); try { return b.html; } finally { b.chat.dispose(); } };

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
      className: '', hidden: false, disabled: false, type: '', id: '', value: '', title: '', tabIndex: 0, _html: '' });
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
    const ev = { type, target: this, currentTarget: this, detail: 1, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {}, ...more };
    for (const fn of this.listeners[type] || []) fn(ev);
    return ev;
  }
  click() { this.fire('click'); }
  all() { const out = []; const walk = (n) => { for (const c of n.children) if (c.nodeType === 1) { out.push(c); walk(c); } }; walk(this); return out; }
  querySelectorAll(sel) { return this.all().filter((e) => matches(e, sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  matches(sel) { return matches(this, sel); }
  closest(sel) { for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (matches(n, sel)) return n; return null; }
  getBoundingClientRect() { return { left: 100, top: 400, right: 220, bottom: 422, width: 120, height: 22 }; }
  get offsetWidth() { return 160; }
  get offsetHeight() { return 40; }
  focus() { this.ownerDocument.activeElement = this; }
  get options() { return this.children.filter((c) => c.tagName === 'OPTION'); }
}

/* The parts of the page create() wires, laid out as src/ui/chat-panel.js writes them: the header of a page in a tab
   (`head`), else none, as in the sidebar. */
function page({ head = true } = {}) {
  const doc = { listeners: {}, activeElement: null };
  doc.createElement = (t) => new El(t, doc);
  doc.createTextNode = (t) => new Text(t);
  doc.body = new El('body', doc);
  doc.getElementById = (id) => doc.body.all().find((e) => e.id === id) || null;
  doc.addEventListener = (type, fn) => { (doc.listeners[type] = doc.listeners[type] || []).push(fn); };
  const win = { listeners: {}, innerWidth: 1000, innerHeight: 800, setTimeout: () => 0, clearTimeout() {} };
  win.addEventListener = (type, fn) => { (win.listeners[type] = win.listeners[type] || []).push(fn); };
  const mk = (tag, id, cls = '') => { const e = new El(tag, doc); if (id) e.id = id; e.className = cls; return e; };
  if (head) {
    const pageHead = mk('header', 'pageHead');
    const acts = mk('div', '', 'page-acts');
    const marks = mk('button', 'headMarks', 'head-btn');
    marks.hidden = true;
    acts.append(marks);
    pageHead.append(mk('h1', '', 'page-title'), acts);
    doc.body.append(pageHead);
  }
  const middle = mk('div', 'middle');
  const form = mk('form', 'composer');
  const tools = mk('div', 'tools');
  const attach = mk('button', 'attach', 'tool-btn');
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
  tools.append(attach, mk('button', 'model'), mk('span', '', 'spacer'), sendGroup);
  form.append(mk('textarea', 'input'), tools);
  doc.body.append(middle, mk('div', 'menu'), form);
  const el = (tag, cls, text) => { const e = new El(tag, doc); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const sent = [];
  const state = { head: { status: 'idle', title: 'Fix the test' }, items: [{ kind: 'user', id: 'u1' }] };
  const saved = { document: global.document, window: global.window };
  global.document = doc;
  global.window = win;
  let chrome = null;
  try {
    chrome = CH.create({ api: { postMessage: (m) => sent.push(m) }, el, icon, form, showNote: () => {}, head: () => state.head, caps: () => ({}),
      items: () => state.items, effort: () => 'medium', hostCommands: () => [], closeCtxBox: () => {}, markdown: () => '', addImageFile: () => {}, repaintModel: () => {} });
  } catch (e) { Object.assign(global, saved); throw e; }
  const restore = () => Object.assign(global, saved);
  const hear = (data) => { for (const fn of win.listeners.message || []) fn({ data }); };
  const $ = (id) => doc.getElementById(id);
  return { doc, chrome, sent, state, hear, restore, $, sendGroup, pick, attach };
}
const withPage = (opts, fn) => { const p = page(opts); try { return fn(p); } finally { p.restore(); } };
const ids = (box) => box.children.filter((c) => c.nodeType === 1).map((c) => c.id || c.className);

/* ---- the header ---- */

test("a Codex page in a tab keeps its header, the title a button that renames it and Bookmarks in it; in the sidebar it has none", () => {
  const head = (engine, opts) => (/<header id="pageHead"[^>]*>[\s\S]*?<\/header>/.exec(htmlOf(engine, opts)) || [''])[0];
  const codex = head('codex');
  assert.ok(codex, 'a header in a tab');
  assert.match(codex, /^<header id="pageHead" class="cc-head"><div class="title-group"><button class="title-text" type="button"[^>]*aria-description="Rename session">[\s\S]*?<\/button><\/div><div class="page-acts">/,
    'the title is a button that renames the conversation and comes before the other buttons');
  assert.match(codex, /<button id="headMarks" class="head-btn" type="button" title="Bookmarks" aria-label="Bookmarks">/,
    'Bookmarks, as the Claude Code panel has it');
  assert.doesNotMatch(codex, / hidden>/, 'every button shown');
  assert.equal(head('codex', { inSidebar: true }), '', 'in the sidebar the page draws Codex\'s own (codex-chrome.js)');
  assert.match(rule('body.cx-chrome #pageHead .head-btn[hidden]'), /display: none;/, 'a hidden button of the header stays hidden');
});

test("in the shared header Codex's More and Settings come first among its buttons, and no header of Codex's own is drawn", () => withPage({}, (p) => {
  assert.equal(p.doc.body.querySelector('.cx-head'), null, 'no header of its own');
  const acts = p.doc.body.querySelector('.page-acts');
  assert.deepEqual(ids(acts), ['head-btn cx-actions', 'head-btn cx-settings', 'headMarks'], 'no Recent chats or New chat: the conversation list has those');
  const [more, gear] = acts.children;
  assert.equal(more.title, '');
  assert.equal(more.getAttribute('aria-label'), 'Chat actions');
  assert.equal(gear.title, 'Settings');
  more.click();
  const menu = p.doc.body.querySelector('.cx-pop');
  assert.ok(menu, 'More opens Codex\'s Chat actions');
  assert.equal(more.getAttribute('aria-expanded'), 'true');
  assert.match(rule('body.cx-chrome #pageHead .head-btn[aria-expanded="true"]'), /background: var\(--vscode-toolbar-hoverBackground/, 'lit while its menu is open');
  /* No spinner on the page while a Codex conversation is in progress: the conversation list shows which ones are. */
  p.state.head = { status: 'working', title: 'Fix the test' };
  p.chrome.paint();
  assert.equal(p.doc.body.all().filter((e) => /codicon-loading/.test(e.className || '')).length, 0, 'no spinner on the page');
}));

test("in the shared header a sub-agent's page has the back button before its title, which is the sub-agent's name", () => withPage({}, (p) => {
  const head = p.$('pageHead');
  const back = head.querySelector('.cx-head-back');
  assert.ok(back, 'a back button');
  assert.equal(head.children.indexOf(back), 0, 'first, before the title');
  assert.equal(back.hidden, true, 'not on a conversation that is no sub-agent');
  p.hear({ type: 'parent', parent: { id: 'p1', title: 'Parent', ownTitle: 'Look at the parser', nickname: 'Ada' }, open: true });
  assert.equal(back.hidden, false);
  const named = head.querySelector('.cx-page-child');
  assert.equal(named.hidden, false);
  assert.deepEqual(named.children.map((c) => c.className), ['cx-head-named'], 'in place of the title');
  assert.equal(named.textContent, 'Ada', 'its name while the conversation that started it lists it, as Codex\'s header has it');
  assert.equal(p.doc.body.classList.contains('cx-child-head'), true);
  assert.match(CSS, /body\.cx-chrome\.cx-child-head #pageHead > \.page-title:not\(\.cx-page-child\) \{\n\s*display: none;/, 'the title the page paints gives way');
  back.click();
  assert.deepEqual(p.sent.filter((m) => m.type === 'openParent'), [{ type: 'openParent' }]);
}));

/* Without Recent chats and New chat, as in a tab: the view's title bar has Session History and New Session for them. */
test("in the sidebar a Codex page still draws Codex's own header, with Chat actions and Settings only", () => withPage({ head: false }, (p) => {
  const bar = p.doc.body.querySelector('.cx-head');
  assert.ok(bar);
  assert.deepEqual(bar.querySelector('.cx-head-acts').children.map((c) => c.className), ['cx-head-btn cx-actions', 'cx-head-btn cx-settings']);
  assert.equal(p.doc.body.all().filter((e) => /\bcx-(recent|new)\b/.test(e.className || '')).length, 0, 'no Recent chats or New chat anywhere on the page');
}));

/* The sidebar's header cuts a long title with an ellipsis, as the header in a tab does and the official Codex panel's:
   the title button lays out a row, and words put straight in it would be cut mid-letter with none. */
test("in the sidebar Codex's header puts the title in its own box, so that a long title ends in an ellipsis", () => withPage({ head: false }, (p) => {
  p.state.head = { status: 'idle', title: 'Ask me which config to change.' };
  p.chrome.paint();
  const title = p.doc.body.querySelector('.cx-head-title');
  assert.ok(title);
  assert.deepEqual(title.children.map((c) => (c.nodeType === 1 ? c.className : '#text')), ['cx-head-words'], 'the title\'s box is the button\'s only child');
  assert.equal(title.textContent, 'Ask me which config to change.');
  p.state.head = { status: 'idle', title: 'Current card grid code store pause handle.' };
  p.chrome.paint();
  assert.deepEqual(title.children.map((c) => (c.nodeType === 1 ? c.className : '#text')), ['cx-head-words'], 'a new title goes in the same box');
  assert.equal(title.textContent, 'Current card grid code store pause handle.');
  assert.match(rule('.cx-head-title'), /display: flex;/, 'the button is a row');
  assert.match(rule('.cx-head-title'), /white-space: nowrap;/);
  const words = rule('.cx-head-words');
  for (const d of ['min-width: 0;', 'overflow: hidden;', 'text-overflow: ellipsis;']) assert.ok(words.includes(d), d);
}));

/* ---- the toolbar ---- */

test("a Codex page's toolbar has the other pages' buttons in their order: +, /, the ring and the model, then ℹ and ♪, the mode and send", () => {
  /* The "/" button's tooltip is each agent's own (Show command menu (/) on a Claude Code page, as its panel's). */
  const slashTip = (engine) => /<button id="slashBtn"[^>]* title="([^"]*)"/.exec(htmlOf(engine))[1];
  assert.deepEqual(['claude', 'codex', 'opencode'].map(slashTip), ['Show command menu (/)', 'Commands (/)', 'Commands (/)']);
  const tools = (engine) => /<div id="tools">([\s\S]*?)\n {6}<\/div>\n {4}<\/form>/.exec(htmlOf(engine))[1].replace(/(<button id="slashBtn"[^>]* title=")[^"]*"/, '$1"');
  assert.equal(tools('codex'), tools('claude'));
  assert.equal(tools('codex'), tools('opencode'));
  const t = tools('codex');
  const order = ['id="attach"', 'id="slashBtn"', 'id="ring"', 'id="model"', 'id="ctxPill"', 'id="ideCtx"', 'class="spacer"', 'id="infoBtn"', 'id="sound"', 'class="send-group"', 'id="mode"', 'id="send"']
    .map((k) => t.indexOf(k));
  assert.ok(order.every((x, i) => x >= 0 && (i === 0 || x > order[i - 1])), String(order));
});

test("the approval mode's button stands where the mode is, before its pill in the send button's group, its menu at its right edge", () => withPage({}, (p) => {
  const btn = p.doc.body.querySelector('.cx-mode');
  assert.equal(btn.parentNode, p.sendGroup, 'in the group the send button ends');
  assert.equal(p.sendGroup.children.indexOf(btn), p.sendGroup.children.indexOf(p.pick) - 1, 'right before the mode\'s own pill');
  assert.notEqual(p.attach.parentNode.children.indexOf(btn), p.attach.parentNode.children.indexOf(p.attach) + 1, 'no longer after +');
  p.chrome.paint();
  assert.equal(btn.hidden, false);
  assert.deepEqual(btn.children.map((c) => c.className), ['cx-mode-mark', 'cx-mode-words'], 'Codex\'s icon for the mode, then its name (codex-panel-cx101icon2.test.js)');
  assert.equal(btn.textContent, 'Ask for approval');
  btn.click();
  const menu = p.doc.body.querySelector('.cx-modes');
  assert.ok(menu, 'Codex\'s approval menu');
  /* The button is at [100, 220]; the menu 160 wide. */
  assert.equal(menu.style.left, `${220 - 160}px`, 'its right edge at the button\'s, as the mode\'s menu is at the row\'s right end');
}));

test("the approval mode's button is drawn as Codex's permissions button with no fill, 28px tall and round, showing its name where the row is wider than 440px and Codex's icon otherwise", () => {
  const box = rule('.cx-mode');
  for (const decl of ['display: inline-flex;', 'gap: 4px;', 'height: 28px;', 'padding: 0 6px;', 'border: 1px solid transparent;', 'border-radius: 9999px;', 'background: transparent;', 'color: inherit;', 'font-size: 12px;']) assert.ok(box.includes(decl), decl);
  assert.match(rule('.cx-mode .cx-mode-mark'), /flex: none;\n\s*display: none;\n\s*width: 16px;\n\s*height: 16px;/, 'Codex\'s icon, 16px, only where the name gives way, as Codex\'s button shows one or the other (codex-panel-cx101icon2.test.js)');
  const narrow = CSS.slice(CSS.indexOf('\n@container tools (max-width: 440px) {\n'), CSS.indexOf('\n}\n', CSS.indexOf('\n@container tools (max-width: 440px) {\n')));
  assert.match(narrow, /\n\s+body\.cx-chrome #tools \.cx-mode \.cx-mode-words \{\n\s*display: none;/, 'its icon alone in a row no wider than 440px (codex-panel-apprw.test.js)');
  assert.doesNotMatch(CSS.replace(narrow, ''), /#tools \.cx-mode \.cx-mode-words \{\n\s*display: none;/, 'its name in a wider row, but where it gives it up whole (codex-panel-idewidth.test.js)');
  assert.doesNotMatch(chatText.style(), /#tools \.mode-pick select \{\n\s*max-width: 0;/, 'as the other pages keep the mode\'s words');
  assert.doesNotMatch(CSS, /#tools #ring\.empty \{/, 'the ring shows before there is a context use, as on the other pages');
});

/* ---- the empty page ---- */

test("a new Codex conversation's empty page has Codex's wordmark, a line under it and the folder's latest conversations", async () => {
  const welcome = (engine) => (/<div id="welcome">[\s\S]*?<template id="agentMarks">[\s\S]*?<\/template><\/div>/.exec(htmlOf(engine)) || [''])[0];
  const codex = welcome('codex');
  assert.match(codex, /^<div id="welcome"><div class="welcome-words"><div class="wordmark"><svg class="wordmark-mark" aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none">/, 'the wordmark, its mark first');
  assert.match(codex, /d="M13\.795 23\.856/, "Codex's packed logo, as beside its conversations (src/host/logo.js logoFiles)");
  assert.match(codex, /<\/svg><span class="wordmark-name">Codex<\/span><\/div><p>Ask Codex about this project, or tell it what to change\.<\/p><div id="recent" hidden><\/div><\/div><div id="learn" hidden><\/div><template id="agentMarks">/);
  /* Laid out as on the other pages; the marks the rows start with are its own (chat-panel.js ROW_MARK_SET). */
  const own = (html) => html.replace(/<div class="wordmark">[\s\S]*?<\/div><p>[^<]*<\/p>/, '').replace(/<template id="agentMarks">[\s\S]*?<\/template>/, '<template id="agentMarks"></template>');
  assert.equal(own(codex), own(welcome('claude')), 'laid out as on the other pages');
  assert.doesNotMatch(CSS, /#welcome \{/, 'nothing hides it on a Codex page');
  const b = built('codex', { recent: async () => [{ id: 'c2', title: 'Earlier', agent: 'Codex', at: 1 }] });
  try {
    b.panel.fromPage({ type: 'ready' });
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(b.panel.posted.filter((m) => m.type === 'recent').map((m) => m.items), [[{ id: 'c2', title: 'Earlier', agent: 'Codex', at: 1 }]],
      'the latest conversations under it');
  } finally { b.chat.dispose(); }
});
