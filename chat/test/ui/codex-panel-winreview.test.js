// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for where a review comment's card says it is on a Codex page (media/codex-messages.js), as Codex's own page
 * writes it: relative to the conversation's folder, with forward slashes, a Windows path matched without regard to
 * case (VS Code names a folder with a lower-case drive letter, a program with an upper-case one), and a path outside
 * the folder in full. Each case runs on every system: the paths are strings, not files.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const M = require('../../media/codex-messages.js');

/* Just enough of the DOM for a reply's paragraphs, the comments' card and its hover card. */
function detach(n) {
  if (!n.parent) return;
  const i = n.parent.childNodes.indexOf(n);
  if (i >= 0) n.parent.childNodes.splice(i, 1);
  n.parent = null;
}
function put(parent, at, nodes) {
  for (const k of nodes) detach(k);
  parent.childNodes.splice(at, 0, ...nodes);
  for (const k of nodes) k.parent = parent;
}
class FakeText {
  constructor(t) { this.nodeType = 3; this._text = String(t); this.parent = null; }
  get textContent() { return this._text; }
  all() { return []; }
}
const node = (k) => (typeof k === 'string' ? new FakeText(k) : k);
function matches(e, sel) {
  return String(sel).split(',').map((s) => s.trim()).some((s) => {
    const m = /^([a-z]*)((?:\.[\w-]+)*)(?:\[([\w-]+)\])?$/i.exec(s);
    if (!m) throw new Error(`no selector ${s}`);
    if (m[1] && e.tagName !== m[1].toUpperCase()) return false;
    if (m[3] && !Object.prototype.hasOwnProperty.call(e.attrs, m[3])) return false;
    return m[2].split('.').filter(Boolean).every((c) => e.className.split(/\s+/).includes(c));
  });
}
class FakeEl {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase(); this.nodeType = 1; this.childNodes = []; this.parent = null; this.className = '';
    this.attrs = {}; this.dataset = {}; this.listeners = {}; this.style = {}; this.hidden = false; this.type = '';
  }
  get children() { return this.childNodes.filter((c) => c.nodeType === 1); }
  get parentElement() { return this.parent; }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(t) { for (const c of this.childNodes) c.parent = null; this.childNodes = []; if (String(t)) put(this, 0, [new FakeText(t)]); }
  append(...kids) { put(this, this.childNodes.length, kids.map(node)); }
  replaceChildren(...kids) { for (const c of this.childNodes) c.parent = null; this.childNodes = []; this.append(...kids); }
  replaceWith(...kids) { const p = this.parent; const i = p.childNodes.indexOf(this); detach(this); put(p, i, kids.map(node)); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  dispatch(type) { for (const fn of (this.listeners[type] || []).slice()) fn({ type, target: this, preventDefault() {}, stopPropagation() {} }); }
  all() { return [this, ...this.children.flatMap((c) => c.all())]; }
  querySelectorAll(sel) { return this.all().slice(1).filter((e) => matches(e, sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  closest(sel) { for (let x = this; x && x.nodeType === 1; x = x.parent) if (matches(x, sel)) return x; return null; }
  getBoundingClientRect() { return { left: 0, top: 300, right: 800, bottom: 336, width: 800, height: 36 }; }
  get offsetHeight() { return 90; }
}
const el = (tag, cls, text) => { const e = new FakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (n) => el('i', `codicon codicon-${n}`);

global.window = { innerWidth: 1200, innerHeight: 800 };

/* The page's inFolder (media/chat.js), made from its source for a page whose body names `cwd` as its folders. */
function pageInFolder(document) {
  const a = PAGE.indexOf('  const CWDS = ');
  const b = PAGE.indexOf('  const BUSY_PLACEHOLDER', a);
  assert.ok(a >= 0 && b > a, 'the page has its folders and inFolder');
  return new Function('document', `${PAGE.slice(a, b)}\nreturn inFolder;`)(document);
}

/* The comments' card a reply with a comment on `file` gets on a page whose folders are `cwd` (one per line, as the
   page's body names them): the row's name and the place its hover card shows. */
function shown(cwd, file) {
  global.document = { body: el('body'), addEventListener() {} };
  global.document.body.dataset.cwd = cwd;
  const inFolder = pageInFolder(global.document);
  const cm = M.create({ el, icon, api: { postMessage() {} }, inFolder: (t) => inFolder(t) });
  const said = cm.takeComments(`Found one:\n::code-comment{title="[P1] The total leaves out refunds" body="Refunds are not taken off." file="${file.replace(/\\/g, '\\\\')}" start=2 end=2 priority=1}`);
  const md = el('div', 'md');
  for (const part of said.split(/\n\n+/)) md.append(el('p', '', part));
  global.document.body.append(md);
  cm.fileLinks(md);
  const row = md.querySelector('button.cx-comment');
  assert.ok(row, `a row for ${file}`);
  row.dispatch('mouseenter');
  const hover = global.document.body.querySelector('.cx-comment-hover');
  return { label: row.getAttribute('aria-label'), where: hover.querySelector('.cx-comment-hover-where').textContent,
    row: row.querySelector('.cx-comment-path').textContent };
}

test('a comment on a file in a Windows folder named with the other case of drive letter is where it is in the folder, with forward slashes', () => {
  const s = shown('d:\\a\\_temp\\agent-tower-chat-ui-x\\ws', 'D:\\a\\_temp\\agent-tower-chat-ui-x\\ws\\expenses\\budgets.py');
  assert.equal(s.label, 'View The total leaves out refunds in expenses/budgets.py:2');
  assert.equal(s.row, 'expenses/budgets.py:2');
  assert.equal(s.where, 'expenses/budgets.py:2');
});

test('a comment on a file in a Windows folder of the same case is relative to it with forward slashes, as Codex\'s page writes it', () => {
  assert.equal(shown('D:\\a\\_temp\\ws', 'D:\\a\\_temp\\ws\\expenses\\budgets.py').where, 'expenses/budgets.py:2');
  assert.equal(shown('C:\\Users\\u\\Proj', 'c:\\users\\U\\proj\\src\\Main.py').where, 'src/Main.py:2', 'any case anywhere in a Windows path');
  assert.equal(shown('C:\\Users\\u\\proj\\', 'C:/Users/u/proj/src/a.py').where, 'src/a.py:2', 'a folder with a slash at its end, a file with forward slashes');
  assert.equal(shown('\\\\server\\share\\proj', '\\\\SERVER\\share\\proj\\a.py').where, 'a.py:2', 'a folder on a share');
});

test('of the page\'s folders the one a comment\'s file is in counts, its real path too', () => {
  const both = 'C:\\Users\\RUNNER~1\\ws\nC:\\Users\\runneradmin\\ws';
  assert.equal(shown(both, 'c:\\users\\runneradmin\\ws\\src\\a.py').where, 'src/a.py:2');
  assert.equal(shown(both, 'C:\\Users\\RUNNER~1\\ws\\b.py').where, 'b.py:2');
  assert.equal(shown('/work\n/work/inner', '/work/inner/c.py').where, 'c.py:2', 'the longest folder it is in');
});

test('a comment on a file outside the folder shows the file in full, a Windows one with forward slashes', () => {
  assert.equal(shown('D:\\a\\ws', 'C:\\other\\x.py').where, 'C:/other/x.py:2');
  assert.equal(shown('/home/u/ws', '/home/u/other/x.py').where, '/home/u/other/x.py:2');
  assert.equal(shown('/home/u/ws', '/home/u/WS/x.py').where, '/home/u/WS/x.py:2', 'a POSIX path keeps its case: /home/u/WS is another folder');
});

test('on Linux and macOS a comment in the folder is relative to it, and one given relative stays as it is', () => {
  const s = shown('/home/u/ws', '/home/u/ws/expenses/budgets.py');
  assert.equal(s.label, 'View The total leaves out refunds in expenses/budgets.py:2');
  assert.equal(s.where, 'expenses/budgets.py:2');
  assert.equal(shown('/home/u/ws', 'expenses/budgets.py').where, 'expenses/budgets.py:2');
});

test('commentPath gives the same places with no page', () => {
  assert.equal(typeof M.commentPath, 'function');
  assert.equal(M.commentPath('D:\\a\\ws\\expenses\\budgets.py', ['d:\\a\\ws']), 'expenses/budgets.py');
  assert.equal(M.commentPath('/w/expenses/budgets.py', ['/w']), 'expenses/budgets.py');
  assert.equal(M.commentPath('ws/expenses/budgets.py', ['/tmp/ws']), 'expenses/budgets.py', 'a relative path that starts with the folder\'s name');
  assert.equal(M.commentPath('C:\\x\\y.py', []), 'C:\\x\\y.py', 'no folder');
  assert.equal(M.commentPath('', ['/w']), '');
});

test('with no folder a comment shows its file as it was written', () => {
  assert.equal(shown('', '/w/expenses/budgets.py').where, '/w/expenses/budgets.py:2');
  assert.equal(shown('', 'D:\\w\\budgets.py').where, 'D:\\w\\budgets.py:2');
});
