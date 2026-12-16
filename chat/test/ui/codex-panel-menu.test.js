// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The header's Chat actions (its "…") on a Codex conversation's page, as Codex's own page has them (media/codex-chrome.js):
 * Rename, Copy › and Archive with a line between each two, on the page of a conversation that has begun; the copies
 * alone on one with no message yet and on a sub-agent's page; no hover on the button. Rename and Archive run the host's
 * page commands of those names, the tab's Rename Conversation and Archive Conversation: through extension.js, with
 * Codex the stand-in app-server (test/fake-codex-app-server.js), Rename's box names the thread in Codex and Archive
 * marks the conversation archived in Agent Tower's conversation list. Codex's own "/" list has neither; the page's has
 * /rename, as the Claude Code panel's has, and no /archive (chat/test/host/codex-page-commands.test.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('../host/fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-codex-panel-menu-'));
const CODEX_HOME = path.join(HOME, 'codex');
fs.mkdirSync(CODEX_HOME);
const LOG = path.join(HOME, 'requests.jsonl');
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
control.state.config['agentTower.chat.codex.channels'] = [{ name: 'Test', program: process.execPath, args: [path.join(REPO, 'test', 'fake-codex-app-server.js')],
  env: { FAKE_CODEX_LOG: LOG, CODEX_HOME } }];
const CH = require('../../media/codex-chrome.js');
const extension = require('../../index');
test.after(() => extension.deactivate());

/* ---- a page of elements enough for create(), with the header of a page in a tab (`head`) or Codex's own ---- */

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

/* `post(msg)` is where the page's messages go besides the list `sent`; `state` the header and rows the page has. */
function page({ head = true, post = () => {}, state = { head: { status: 'idle', title: 'Port the parser' }, items: [{ kind: 'user', id: 'u1' }] } } = {}) {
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
    const history = mk('button', 'headHistory', 'head-btn');
    history.append(mk('i', '', 'codicon codicon-history'));
    acts.append(mk('button', 'headMarks', 'head-btn'), history, mk('button', 'headNew', 'head-btn'));
    pageHead.append(mk('h1', '', 'page-title'), acts);
    doc.body.append(pageHead);
  }
  const form = mk('form', 'composer');
  const tools = mk('div', 'tools');
  const sendGroup = mk('span', '', 'send-group');
  const pick = mk('label', '', 'mode-pick');
  const mode = mk('select', 'mode', 'option');
  const o = mk('option');
  o.value = 'ask';
  o.textContent = 'Ask for approval';
  mode.append(o);
  mode.value = 'ask';
  pick.append(mode);
  sendGroup.append(pick, mk('button', 'stop', 'send-btn'), mk('button', 'send', 'send-btn'));
  tools.append(mk('button', 'attach', 'tool-btn'), mk('button', 'model'), mk('span', '', 'spacer'), sendGroup);
  form.append(mk('textarea', 'input'), tools);
  doc.body.append(mk('div', 'middle'), mk('div', 'menu'), form);
  const el = (tag, cls, text) => { const e = new El(tag, doc); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const sent = [];
  const saved = { document: global.document, window: global.window };
  global.document = doc;
  global.window = win;
  try {
    CH.create({ api: { postMessage: (m) => { sent.push(m); post(m); } }, el, icon, form, showNote: () => {}, head: () => state.head, caps: () => ({ cwd: true }),
      items: () => state.items, effort: () => 'medium', hostCommands: () => [], closeCtxBox: () => {}, markdown: () => '', addImageFile: () => {}, repaintModel: () => {} });
  } catch (e) { Object.assign(global, saved); throw e; }
  const hear = (data) => { for (const fn of win.listeners.message || []) fn({ data }); };
  const more = () => doc.body.querySelector('.cx-actions');
  /* The rows of the popup More opened, a line as '---'. */
  const menu = () => {
    const box = doc.body.querySelector('.cx-pop');
    return box ? box.children.filter((c) => c.nodeType === 1).map((c) => (c.classList.contains('cx-pop-sep') ? '---' : (c.querySelector('.cx-pop-name') || c).textContent)) : null;
  };
  const row = (name) => {
    const box = doc.body.querySelector('.cx-pop');
    return box ? box.querySelectorAll('.cx-pop-item').find((b) => (b.querySelector('.cx-pop-name') || b).textContent === name) || null : null;
  };
  return { doc, sent, state, hear, more, menu, row, restore: () => Object.assign(global, saved) };
}
const withPage = (opts, fn) => { const p = page(opts); try { return fn(p); } finally { p.restore(); } };

test('on the page of a conversation that has begun, More lists Rename, Copy › and Archive with a line between each two, as Codex\'s page', () => {
  for (const head of [true, false]) {
    withPage({ head }, (p) => {
      p.more().click();
      assert.deepEqual(p.menu(), ['Rename', '---', 'Copy', '---', 'Archive'], head ? 'in a tab\'s header' : 'in Codex\'s own header (the sidebar)');
      assert.equal(p.doc.body.querySelector('.cx-pop-sep').getAttribute('role'), 'separator', 'the lines read as separators');
      assert.ok(p.row('Copy').querySelector('.codicon-chevron-right'), 'Copy opens its submenu');
    });
  }
});

test('Rename and Archive run the page commands of those names, which the host runs as the tab\'s Rename and Archive Conversation', () => withPage({}, (p) => {
  p.more().click();
  p.row('Rename').click();
  assert.deepEqual(p.sent.filter((m) => m.type === 'pageCommand'), [{ type: 'pageCommand', name: 'rename' }]);
  assert.equal(p.doc.body.querySelector('.cx-pop'), null, 'the menu closes');
  p.more().click();
  p.row('Archive').click();
  assert.deepEqual(p.sent.filter((m) => m.type === 'pageCommand'), [{ type: 'pageCommand', name: 'rename' }, { type: 'pageCommand', name: 'archive' }]);
}));

test('a conversation with no message yet and a sub-agent\'s page have the copies alone', () => {
  withPage({ state: { head: { status: 'idle', title: '' }, items: [] } }, (p) => {
    p.more().click();
    assert.deepEqual(p.menu(), ['Copy'], 'no message yet: no header of Codex\'s own, nothing to rename or archive');
  });
  withPage({ state: { head: { status: 'idle', title: 'Check the totals' }, items: [{ kind: 'user', id: 'u1' }] } }, (p) => {
    p.hear({ type: 'parent', parent: { id: 'parent-1', title: 'Port the parser', nickname: 'Rn' }, open: true });
    p.more().click();
    assert.deepEqual(p.menu(), ['Copy'], 'a sub-agent\'s page');
  });
});

test('More has no hover, as on Codex\'s page; the header\'s other buttons keep theirs', () => {
  withPage({ head: true }, (p) => {
    const gear = p.doc.body.querySelector('.cx-settings');
    assert.deepEqual([p.more().title, p.more().getAttribute('aria-label')], ['', 'Chat actions'], 'its name for a screen reader, no title');
    assert.equal(gear.title, 'Settings');
  });
  withPage({ head: false }, (p) => {
    assert.equal((p.more().listeners.mouseenter || []).length, 0, 'in Codex\'s own header, no hover box either');
    assert.ok((p.doc.body.querySelector('.cx-settings').listeners.mouseenter || []).length > 0, 'while Settings has its');
  });
  assert.equal(CH.HEAD_WORDS.more.tip, '');
  assert.equal(CH.HEAD_WORDS.more.label, 'Chat actions');
});

/* ---- through extension.js: the page's Rename and Archive reach Codex and Agent Tower's list ---- */

const memento = (m) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { if (v === undefined) m.delete(k); else m.set(k, v); }, keys: () => [...m.keys()] });
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')),
  globalState: memento(new Map()),
  workspaceState: memento(new Map()),
  extension: { packageJSON: { version: '0.0.1' } },
};
/*
 * Waits for fn() to hold, each look after the window and the stand-in have had a turn to go on. It sets no time limit:
 * each wait is for something a correct window does, so a machine too busy to run the window or the stand-in only makes
 * it take longer. A window that never gets there is ended by the test runner's limit for a test.
 */
const until = async (fn) => {
  for (;;) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};
/* The stand-in's log: each request on a line of its own; a last line with no line end yet is still being written. */
const requests = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').slice(0, -1).filter(Boolean).map((l) => JSON.parse(l)) : []);
const TAB = '01a2dddd-0000-7000-8000-000000000a01';
const NAME = 'Parser plan';

test('in a Codex tab, Rename in More names the thread in Codex by the title typed in its box, and Archive marks it archived in the conversation list', async () => {
  const archived = [];
  const core = { version: '1.20.0', features: ['archive'], sources: [],
    registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
    archive: async (arg) => { archived.push(arg); return arg.sessionIds.map((sessionId) => ({ sessionId, outcome: 'archived', reason: '' })); } };
  const api = extension.activate(context, { core });
  await api.test.registered;
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(HOME), name: 'home', index: 0 }];
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const tab = control.chatTab(TAB);
  control.setTabs([tab]);
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(tab.input.uri), panel);
  assert.ok(await until(() => api.test.conversations().some((c) => c.sessionId === TAB)), 'the tab\'s Codex conversation is open');
  panel.fromPage({ type: 'ready' });
  /* The page of that tab: what it posts goes to the tab's host. */
  const p = page({ post: (m) => panel.fromPage(m) });
  try {
    control.state.inputAnswer = NAME;
    p.more().click();
    const rename = p.row('Rename');
    assert.ok(rename, 'More lists Rename');
    rename.click();
    const named = await until(() => requests().find((r) => r.method === 'thread/name/set'));
    assert.deepEqual(named.params, { threadId: TAB, name: NAME }, 'Codex is asked to name the thread');
    assert.equal(control.state.inputs.at(-1).prompt, 'A new title for this Codex conversation', 'from the box the tab\'s Rename Conversation opens');
    p.more().click();
    const archive = p.row('Archive');
    assert.ok(archive, 'More lists Archive');
    archive.click();
    assert.ok(await until(() => archived.length > 0), 'Agent Tower is asked to archive it');
    assert.deepEqual(archived, [{ sourceId: 'codex', sessionIds: [TAB] }], 'under Codex\'s source, this conversation alone');
  } finally { p.restore(); }
});
