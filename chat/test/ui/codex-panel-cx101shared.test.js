// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Codex page differs from the other agents' pages in the parts all three share (src/ui/chat-panel.js,
 * media/chat.js, chat.css, composer.js, claude-page-head.css). On a Codex page each part follows Codex's page or the
 * Claude Code panel, while the Claude Code and OpenCode pages keep their own:
 *   the header       in a tab, the new look's header (claude-page-head.css) with Bookmarks, and Codex's More and
 *                    Settings first among its buttons; no Recent chats or New chat there (the conversation list shows
 *                    Codex's conversations, those in progress among them), so nothing in the header turns into a
 *                    spinner
 *   reply actions    shown at rest only under the last reply, as on the other pages
 *   a review's line  the rows a review's folded Worked line hides are left off the line down the turn's rows
 *   a patch          each file's row in a change ends with its added and removed line counts
 *   the / menu       the Goal row takes the title Codex's composer gives it for what is typed (Gooal for /goo)
 *   the lock         a conversation open in another app shows its notice in place of the message box
 * The tests run parts of media/chat.js on their own, on stand-in elements.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const CH = require('../../media/codex-chrome.js');
const P = require('../../media/chat.js');
const claudePageHead = require('../../src/ui/claude-page-head');
const vm = require('../../src/ui/view-model.js');
const { toolCallOf } = require('../../../src/engines/codex/mapper.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
/* The log's rows as the page walks them (media/chat.js LB). */
const { logRows } = require('./log-rows');
const { el, findAll } = require('./codex-fake-page');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const PAGE = chatText.script();
const CSS = chatText.style();
const HEAD_CSS = read('media', 'claude-page-head.css');
/* The body of rule `sel` in `css`, from its selector line to its closing brace. */
const rule = (css, sel) => { const i = css.indexOf(`\n${sel} {\n`); assert.ok(i >= 0, `no rule ${sel}`); return css.slice(i, css.indexOf('\n}', i)); };
/* The part of the page script from `from` to the line after `to` (both found in order). */
const slice = (from, to) => {
  const a = PAGE.indexOf(from);
  assert.ok(a >= 0, `no ${from}`);
  const b = PAGE.indexOf(to, a);
  assert.ok(b > a, `no ${to} after ${from}`);
  return PAGE.slice(a, b + to.length);
};

/* ---- the header ---- */

function htmlOf(engine, { inSidebar = false } = {}) {
  const panel = createFakePanel();
  if (inSidebar) panel.inSidebar = true;
  const conversation = Object.assign(createFakeConversation({ turns: [] }), { engine });
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  try { return panel.webview.html; } finally { chat.dispose(); }
}
const headOf = (engine, opts) => (/<header id="pageHead"[\s\S]*?<\/header>\n/.exec(htmlOf(engine, opts)) || [''])[0];
const headButtons = (h) => [...h.matchAll(/<button id="(head\w+)" class="head-btn" type="button" title="([^"]+)"/g)].map((m) => [m[1], m[2]]);

test("a Codex page in a tab has the new look's header: its title is the title button, and Bookmarks is the only button the shared page draws in it", () => {
  const codex = headOf('codex');
  assert.equal(codex, claudePageHead.html(), "the Claude Code page's header, drawn by claude-page-head.js");
  assert.match(codex, /^<header id="pageHead" class="cc-head"><div class="title-group"><button class="title-text"/);
  assert.deepEqual(headButtons(codex), [['headMarks', 'Bookmarks']]);
  assert.equal((codex.match(/<svg class="head-mark"/g) || []).length, 1, 'Bookmarks\' mark drawn in lines, no codicon');
  assert.doesNotMatch(codex, /Open another conversation of this folder|New conversation|Session history|New session|codicon/);
  assert.equal(headOf('codex', { inSidebar: true }), '', "in the sidebar the page draws Codex's own header (codex-chrome.js)");
});

test("the Claude Code and OpenCode pages have the panel's header, whose title is a button that renames the conversation", () => {
  assert.equal(headOf('claude'), claudePageHead.html(), "a Claude Code page has it");
  assert.equal(headOf('opencode'), claudePageHead.html(), "an OpenCode page has the same");
  assert.deepEqual(headButtons(headOf('claude')), [['headMarks', 'Bookmarks']]);
  for (const engine of ['claude', 'opencode']) assert.equal(headOf(engine, { inSidebar: true }), claudePageHead.html({ sideBar: true }), `${engine} in the sidebar has the panel's side bar header`);
});

test("the new look's header rules apply to a Codex page too, each through one attribute on the body, and a Codex page's header is measured from the page's sides", () => {
  assert.doesNotMatch(HEAD_CSS, /\[data-look="panel"\]/, 'no header rule excludes a Codex page');
  /* Review changes is a button only a Claude Code page has (claude-extras.js), and it has rules of its own as well. */
  const sels = [...HEAD_CSS.matchAll(/^\s*(body[^{]*\[data-agent[^{]*)\{/gm)].map((m) => m[1].trim()).filter((s) => !/\.cl-review\b/.test(s));
  assert.equal(sels.length, 12, "the rules for the header's box and buttons, all set on the body");
  for (const s of sels) assert.match(s, /^body(?:\.[\w-]+|\[data-ground\])*\[data-agent\] #pageHead\.cc-head/, `${s}: one attribute on the body, the same specificity as [data-look="panel"]`);
  assert.match(rule(CSS, 'body[data-look="codex"] #pageHead.cc-head'), /--chat-edge: var\(--page-side\);/);
  assert.match(rule(CSS, 'body[data-look="codex"] #pageHead.cc-head .head-btn > .codicon'), /font-size: var\(--cc-head-icon\);/, "Codex's More and Settings icons are the same size as the drawn marks");
});

/* A stand-in page with the elements codex-chrome.js create() needs. Its header is the one src/ui/chat-panel.js writes
   in a tab, where the history button's clock is an svg of class head-mark. */
class Text {
  constructor(t) { this.nodeType = 3; this.textContent = String(t); this.parentNode = null; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
}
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
class El {
  constructor(tag, doc) {
    Object.assign(this, { tagName: tag.toUpperCase(), ownerDocument: doc, nodeType: 1, children: [], parentNode: null, attrs: {}, dataset: {}, listeners: {},
      className: '', hidden: false, disabled: false, type: '', id: '', value: '', title: '', tabIndex: 0 });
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
  replaceWith(n) { const p = this.parentNode; if (!p) return; const i = p.children.indexOf(this); const k = p.adopt(n); p.children.splice(p.children.indexOf(this), 1, k); this.parentNode = null; return i; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  after(n) { const p = this.parentNode; if (!p) return; const k = p.adopt(n); p.children.splice(p.children.indexOf(this) + 1, 0, k); }
  before(n) { const p = this.parentNode; if (!p) return; const k = p.adopt(n); p.children.splice(p.children.indexOf(this), 0, k); }
  get firstChild() { return this.children[0] || null; }
  get firstElementChild() { return this.children.find((c) => c.nodeType === 1) || null; }
  get nextElementSibling() { const p = this.parentNode; if (!p) return null; const k = p.children.filter((c) => c.nodeType === 1); return k[k.indexOf(this) + 1] || null; }
  get previousElementSibling() { const p = this.parentNode; if (!p) return null; const k = p.children.filter((c) => c.nodeType === 1); return k[k.indexOf(this) - 1] || null; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument.body; }
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  get textContent() { return this.children.map((c) => c.textContent).join(''); }
  set textContent(t) { this.replaceChildren(); if (t !== '' && t != null) this.append(String(t)); }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  hasAttribute(k) { return k in this.attrs; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  click() { for (const fn of this.listeners.click || []) fn({ type: 'click', target: this, currentTarget: this, detail: 1, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} }); }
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
function chromePage() {
  const doc = { listeners: {}, activeElement: null };
  doc.createElement = (t) => new El(t, doc);
  doc.createTextNode = (t) => new Text(t);
  doc.body = new El('body', doc);
  doc.getElementById = (id) => doc.body.all().find((e) => e.id === id) || null;
  doc.addEventListener = (type, fn) => { (doc.listeners[type] = doc.listeners[type] || []).push(fn); };
  const win = { listeners: {}, innerWidth: 1000, innerHeight: 800, setTimeout: () => 0, clearTimeout() {} };
  win.addEventListener = (type, fn) => { (win.listeners[type] = win.listeners[type] || []).push(fn); };
  const mk = (tag, id, cls = '') => { const e = new El(tag, doc); if (id) e.id = id; e.className = cls; return e; };
  const pageHead = mk('header', 'pageHead', 'cc-head');
  const acts = mk('div', '', 'page-acts');
  const marks = mk('button', 'headMarks', 'head-btn');
  marks.append(mk('svg', '', 'head-mark'));
  acts.append(marks);
  pageHead.append(mk('h1', '', 'page-title'), acts);
  doc.body.append(pageHead);
  const middle = mk('div', 'middle');
  const form = mk('form', 'composer');
  const tools = mk('div', 'tools');
  const sendGroup = mk('span', '', 'send-group');
  const pick = mk('label', '', 'mode-pick');
  const mode = mk('select', 'mode', 'option');
  for (const [value, name] of [['ask', 'Ask for approval'], ['full-access', 'Full access']]) { const o = mk('option'); o.value = value; o.textContent = name; mode.append(o); }
  mode.value = 'ask';
  pick.append(mode);
  sendGroup.append(pick, mk('button', 'stop', 'send-btn'), mk('button', 'send', 'send-btn'));
  tools.append(mk('button', 'attach', 'tool-btn'), mk('button', 'model'), mk('span', '', 'spacer'), sendGroup);
  form.append(mk('textarea', 'input'), tools);
  doc.body.append(middle, mk('div', 'menu'), form);
  const mkEl = (tag, cls, text) => { const e = new El(tag, doc); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => mkEl('i', `codicon codicon-${name}`);
  const state = { head: { status: 'idle', title: 'Fix the test' }, items: [{ kind: 'user', id: 'u1' }] };
  const saved = { document: global.document, window: global.window };
  global.document = doc;
  global.window = win;
  let chrome = null;
  try {
    chrome = CH.create({ api: { postMessage() {} }, el: mkEl, icon, form, showNote: () => {}, head: () => state.head, caps: () => ({}),
      items: () => state.items, effort: () => 'medium', hostCommands: () => [], closeCtxBox: () => {}, markdown: () => '', addImageFile: () => {}, repaintModel: () => {} });
  } catch (e) { Object.assign(global, saved); throw e; }
  return { doc, chrome, state, restore: () => Object.assign(global, saved) };
}

test("in the new look's header Codex's More and Settings come before Bookmarks, and nothing there turns into a spinner while a Codex conversation is in progress", () => {
  const p = chromePage();
  try {
    const acts = p.doc.body.querySelector('.page-acts');
    assert.deepEqual(acts.children.map((c) => c.id || c.className), ['head-btn cx-actions', 'head-btn cx-settings', 'headMarks']);
    const spinners = () => p.doc.body.all().filter((e) => /codicon-loading/.test(e.className || '')).length;
    p.state.head = { status: 'working', title: 'Fix the test' };
    p.chrome.paint();
    assert.equal(spinners(), 0, 'no spinner on the page while a conversation is in progress');
    assert.deepEqual(acts.children[2].children.map((c) => c.className), ['head-mark'], 'Bookmarks keeps its mark');
  } finally { p.restore(); }
});

/* ---- the line down a turn's rows, and the reply actions (chat.js markLines) ---- */

/* Runs markLines on its own, on a page of agent `agent` whose log holds `rows` (elements of codex-fake-page.js). */
function marker(agent, rows, bodyClasses = []) {
  const body = slice('  function markLines() {', '\n  }\n');
  const log = el('main', '');
  log.root = true;
  log.append(...rows);
  Object.defineProperty(log, 'firstElementChild', { get: () => log.children[0] || null });
  for (const r of rows) {
    r.hasAttribute = (k) => Object.prototype.hasOwnProperty.call(r.attrs, k);
    r.toggleAttribute = (k, on) => { if (on) r.attrs[k] = ''; else delete r.attrs[k]; return !!on; };
  }
  const bodyEl = el('body', bodyClasses.join(' '));
  const document = { body: bodyEl };
  const fn = new Function('document', 'log', 'earlierEl', 'statusEl', 'queuedEl', 'AGENT', 'P', 'cardRows', 'remarkRows', 'LB',
    `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${body}\nreturn markLines;`)(document, log, null, null, null, agent, P, new WeakMap(), () => new Set(), logRows(log));
  return fn;
}
const reply = (id) => { const r = el('div', 'msg reply tl'); r.dataset.id = id; r.append(el('div', 'reply-acts')); return r; };
const user = (id) => { const r = el('div', 'msg user'); r.dataset.id = id; return r; };
const lastOf = (rows) => rows.filter((r) => r.classList.contains('last-reply')).map((r) => r.dataset.id);

test('a Codex page shows the reply actions at rest only under the last reply, as the other pages do', () => {
  const rows = [user('u1'), reply('r1'), user('u2'), reply('r2')];
  marker('Codex', rows, ['cx-tl'])();
  assert.deepEqual(lastOf(rows), ['r2']);
  assert.equal(rows[3].dataset.actsRoom, undefined, 'a Codex page does not reserve the panel\'s space under the replies (claude-reply-room.css)');
  const css = rule(CSS, 'body[data-agent] .msg.reply > .reply-acts > .reply-act');
  assert.match(css, /opacity: 0;/, 'hidden at rest on every page');
  const shown = CSS.slice(CSS.indexOf('\nbody[data-look="codex"] .msg.reply.last-reply > .reply-acts > .reply-act,'));
  assert.match(shown, /^\nbody\[data-look="codex"\] \.msg\.reply\.last-reply > \.reply-acts > \.reply-act,\nbody\[data-agent\]\[data-look="panel"\] \.msg\.reply\.last-reply\.turn-tail > \.reply-acts > \.reply-act,\nbody\[data-agent\] \.msg\.reply:is\(:hover, :focus-within\) > \.reply-acts > \.reply-act,\nbody\[data-agent\] \.msg\.reply > \.reply-acts:has\(> \.reply-mark\.on\) > \.reply-act \{\n {2}opacity: 1;/,
    'shown under the last reply, under the pointer, with the focus, and once the reply is bookmarked');
  assert.doesNotMatch(CSS, /body\[data-look="panel"\] \.msg\.reply[^{]*\.reply-act/, 'none of their rules excludes a Codex page');
  assert.match(rule(CSS, 'body[data-look="codex"] .msg.reply > .reply-acts:has(> [aria-expanded="true"]) > .reply-act'), /opacity: 1;/, "and shown while the reply's … menu is open, as on Codex's page");
});

test('on a Claude Code or OpenCode page markLines marks the last reply and the space under the other replies', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    const rows = [user('u1'), reply('r1'), user('u2'), reply('r2')];
    marker(agent, rows)();
    assert.deepEqual(lastOf(rows), ['r2'], agent);
    assert.equal(rows[1].dataset.actsRoom, undefined, `${agent}: a reply whose row has no actions keeps no room for them`);
    /* A row of a later turn, even a hidden one, means the reply before it is not the last. */
    const later = el('div', 'tl');
    later.hidden = true;
    const rows2 = [user('u1'), reply('r1'), later];
    marker(agent, rows2)();
    assert.deepEqual(lastOf(rows2), [], `${agent}: a hidden row of a later turn still counts`);
  }
});

test("the rows a review's folded Worked line hides are left off the turn's line, and the reply after them is still the last", () => {
  const worked = el('div', 'cx-worked tl cx-review-worked');
  const out1 = el('div', 'tool tl cx-review-work-out');
  const out2 = el('div', 'tool tl cx-review-work-out');
  const answer = reply('r1');
  const rows = [user('u1'), worked, out1, out2, answer];
  marker('Codex', rows, ['cx-tl'])();
  assert.equal(worked.dataset.next, 'reply', 'the Worked line connects to the reply, not to a hidden row');
  assert.equal(worked.dataset.line, 'first');
  assert.equal(answer.dataset.line, 'last');
  assert.equal(out1.dataset.line, undefined, 'a hidden row is not on the line');
  assert.deepEqual(lastOf(rows), ['r1']);
  /* Once unfolded, the rows are on the line again. */
  out1.classList.remove('cx-review-work-out');
  out2.classList.remove('cx-review-work-out');
  marker('Codex', rows, ['cx-tl'])();
  assert.equal(worked.dataset.next, 'row');
  assert.equal(out1.dataset.line, '');
});

/* ---- a patch's change (chat.js fileHead, drawChange) ---- */

const WS = '/work/expense-tracker';
function drawer(agent) {
  const cwds = slice('  const CWDS = (document.body.dataset.cwd', '\n  const inFolder = ');
  const inFolderLine = PAGE.slice(PAGE.indexOf('  const inFolder = '), PAGE.indexOf('\n', PAGE.indexOf('  const inFolder = ')) + 1);
  const draw = slice('  function diffCell(', '\n  }\n  function changeLabel(').replace(/\n {2}function changeLabel\($/, '');
  const document = { body: { dataset: { cwd: WS } }, createTextNode: (t) => ({ textContent: String(t), parent: null, remove() { this.parent = null; } }) };
  return new Function('document', 'el', 'AGENT', 'hook', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${cwds.replace(/\n {2}const inFolder = $/, '')}\n${inFolderLine}${draw}\nreturn { drawChange };`)(document, el, agent, pageHook({ AGENT: agent }));
}
const patch = () => vm.changeOf(...(({ name, input }) => [name, input])(toolCallOf({ type: 'fileChange', id: 'p1', status: 'completed', changes: [
  { path: `${WS}/NOTES.md`, kind: { type: 'update' }, diff: '@@ -5,2 +5,3 @@\n-Keep one statement per file.\n+Keep one statement per file, named by month.\n+Name it by month.\n context\n' },
  { path: `${WS}/tests/test_notes.py`, kind: { type: 'add' }, diff: 'def test_notes():\n    assert True\n' },
  { path: `${WS}/old.md`, kind: { type: 'delete' }, diff: 'gone\n' },
] })));
const heads = (pg, change, split) => {
  const box = el('div', 'diff');
  pg.drawChange(box, change, split);
  return findAll(box, /(?:^|\s)d-file(?:\s|$)/).map((r) => [r.textContent, r.title]);
};

test("on a Codex page each file's row in a patch ends with its added and removed line counts, except a deleted file's", () => {
  const pg = drawer('Codex');
  const want = [['Update NOTES.md+2 -1', `Update ${WS}/NOTES.md`], ['Add tests/test_notes.py+2 -0', `Add ${WS}/tests/test_notes.py`], ['Delete old.md', `Delete ${WS}/old.md`]];
  assert.deepEqual(heads(pg, patch(), true), want, 'side by side');
  assert.deepEqual(heads(pg, patch(), false), want, 'and in one column');
  const box = el('div', 'diff');
  pg.drawChange(box, patch(), true);
  const count = findAll(box, /\bd-file-count\b/)[0];
  assert.deepEqual(count.children.filter((c) => c.className).map((c) => [c.className, c.textContent]), [['n-add', '+2'], ['n-del', '-1']]);
  assert.match(rule(CSS, '.diff-row.d-file > .d-file-count'), /gap: 4px;\n {2}margin-left: 8px;\n {2}font-weight: 400;/);
});

test("on a Claude Code or OpenCode page a file's row in a change has no line counts", () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    assert.deepEqual(heads(drawer(agent), patch(), true), [['Update NOTES.md', `Update ${WS}/NOTES.md`], ['Add tests/test_notes.py', `Add ${WS}/tests/test_notes.py`], ['Delete old.md', `Delete ${WS}/old.md`]], agent);
  }
});

/* ---- the / menu's Goal row (composer.js codexPanel, chat.js) ---- */

test("the Goal row of a Codex page's / menu takes the title Codex's composer gives it for what is typed", () => {
  assert.equal(typeof C.goalTitle, 'function');
  const titles = Object.fromEntries(['g', 'go', 'goa', 'goal', 'goo', 'gooa', 'gooal', 'GOOAL', 'goooooal', 'gol', 'goals', 'gooall'].map((q) => [q, C.goalTitle(q)]));
  assert.deepEqual(titles, { g: null, go: 'Goal', goa: 'Goal', goal: 'Goal', goo: 'Gooal', gooa: 'Gooal', gooal: 'Gooal', GOOAL: 'Gooal', goooooal: 'Goooooal', gol: null, goals: null, gooall: null });
  const theirs = [{ name: 'goal', description: 'Set a goal to keep pursuing' }, { name: 'init', description: 'Create an AGENTS.md file' }];
  const goalOf = (agentName, q) => C.slashItems(theirs, [], q, { agentName, titleOf: CH.slashTitle }).find((c) => c.name === 'goal');
  assert.equal(goalOf('Codex', 'goo').displayTitle, 'Gooal');
  assert.equal(goalOf('Codex', 'gooal').displayTitle, 'Gooal');
  assert.equal(goalOf('Codex', 'goal').displayTitle, 'Goal');
  assert.equal('displayTitle' in goalOf('Codex', ''), false, 'with nothing typed its title is its own');
  for (const agentName of ['Claude Code', 'OpenCode']) {
    const it = goalOf(agentName, 'goo') || goalOf(agentName, 'goal');
    assert.ok(!it || !('displayTitle' in it), `${agentName}: no such title`);
  }
  assert.match(PAGE, /const title = CH \? \(typeof it\.displayTitle === 'string' && it\.displayTitle\) \|\| CH\.slashTitle\(it\) : '';/, 'a Codex page draws the row with that title');
});

/* ---- the lock (chat.js applyReadOnly) ---- */

function lockPage(agent) {
  const src = slice('  let heldBar = null;', '\n    if (window.ResumeFailed) window.ResumeFailed.composer(form);\n  }\n');
  const doc = {};
  const mk = (tag, cls = '', text) => { const e = new El(tag, doc); e.className = cls; if (text != null) e.textContent = text; return e; };
  const body = mk('body');
  doc.body = body;
  const middle = mk('div');
  middle.id = 'middle';
  const bottom = mk('footer');
  const dock = mk('div');
  const where = mk('div', 'cx-where');
  const form = mk('form');
  form.inert = false;
  dock.append(where, form);
  bottom.append(dock);
  body.append(middle, bottom);
  const $ = (id) => (id === 'middle' ? middle : null);
  const sent = [];
  const api = { postMessage: (m) => sent.push(m) };
  const fns = new Function('document', 'window', 'el', 'icon', 'api', '$', 'form', 'AGENT', 'placeholder', 'P',
    `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${src}\nreturn { applyReadOnly, releaseReadOnly };`)(doc, {}, mk, (n) => mk('i', `codicon codicon-${n}`), api, $, form, agent, () => {}, P);
  return { ...fns, body, middle, dock, form, where, sent };
}
const HELD = 'This is open in another app\nClose it there to continue here.';

test("a Codex conversation open in another app shows its notice in place of the message box, which is hidden", () => {
  const p = lockPage('Codex');
  p.applyReadOnly({ text: HELD, retry: true, busy: false });
  const bar = p.form.previousElementSibling;
  assert.ok(bar && bar.id === 'heldBar', 'in the dock, right before the message box');
  assert.equal(bar.classList.contains('held-box'), true);
  assert.equal(p.body.classList.contains('cx-held-box'), true);
  assert.equal(p.middle.previousElementSibling, null, 'nothing over the log');
  assert.equal(bar.textContent, `${HELD}Retry`);
  p.applyReadOnly({ text: 'Opening this conversation here…', retry: true, busy: true });
  assert.equal(p.form.previousElementSibling, bar, 'still there while it opens');
  assert.equal(bar.querySelector('.held-retry').disabled, true);
  /* A conversation that did not open gets Codex's red row over the log. The banner also stays over the log for a
     sub-agent's conversation and for one whose turn takes the page's messages (`live` below). */
  for (const m of [{ text: 'Failed to resume chat\nno rollout found', retry: true, error: true }, { text: 'x', child: true }, { text: 'x', live: true, retry: true }]) {
    p.applyReadOnly(m);
    assert.equal(p.middle.previousElementSibling, bar, JSON.stringify(m));
    assert.equal(bar.classList.contains('held-box'), false);
    assert.equal(p.body.classList.contains('cx-held-box'), false);
  }
  p.applyReadOnly({ text: HELD, retry: true });
  p.releaseReadOnly();
  assert.equal(p.body.classList.contains('cx-held-box'), false, 'gone once the conversation opens here');
  assert.equal(p.dock.children.length, 2);
  for (const sel of ['body[data-look="codex"].cx-held-box #composer,', 'body[data-look="codex"].cx-held-box #dock > .cx-where,']) assert.ok(CSS.includes(`\n${sel}\n`), sel);
  const box = rule(CSS, 'body[data-look="codex"] .held-bar.held-box');
  assert.match(box, /padding: 16px 12px 16px 20px;/);
  assert.match(box, /border: 1px solid var\(--at-hairline-strong\);\n {2}border-radius: 24px;/);
});

test("the banner's button says Try again on a Claude Code or OpenCode page, as the Claude Code panel words it, and Retry on a Codex page, as Codex's page does", () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    const p = lockPage(agent);
    p.applyReadOnly({ text: 'Open in another process.', retry: true });
    const bar = p.middle.previousElementSibling;
    assert.equal(bar.querySelector('.held-retry').textContent, 'Try again', agent);
    assert.equal(bar.querySelector('.held-retry').classList.contains('secondary'), true, `${agent}: the secondary button`);
    p.applyReadOnly({ text: 'Opening this conversation here…', retry: true, busy: true });
    assert.equal(bar.querySelector('.held-retry').textContent, 'Try again', `${agent}: while it opens`);
    p.applyReadOnly({ text: 'Failed to resume chat\nno rollout found', retry: true, error: true });
    assert.equal(bar.querySelector('.held-retry').textContent, 'Retry', `${agent}: Codex's red row keeps Retry on whatever page it is drawn`);
    p.applyReadOnly({ text: 'Open in another process.', retry: true });
    assert.equal(bar.querySelector('.held-retry').textContent, 'Try again', `${agent}: and the banner after it says Try again again`);
  }
  const cx = lockPage('Codex');
  cx.applyReadOnly({ text: HELD, retry: true });
  const bar = cx.form.previousElementSibling;
  assert.equal(bar.querySelector('.held-retry').textContent, 'Retry', 'open in another app');
  cx.applyReadOnly({ text: 'Failed to resume chat\nno rollout found', retry: true, error: true });
  assert.equal(bar.querySelector('.held-retry').textContent, 'Retry', 'could not resume');
});

test('on a Claude Code or OpenCode page the banner stays over the log and the message box stays under it', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    const p = lockPage(agent);
    p.applyReadOnly({ text: 'Open in another process.', retry: true });
    const bar = p.middle.previousElementSibling;
    assert.ok(bar && bar.id === 'heldBar', agent);
    assert.equal(bar.classList.contains('held-box'), false);
    assert.equal(p.body.classList.contains('cx-held-box'), false);
    assert.equal(p.form.previousElementSibling, p.where);
  }
});
