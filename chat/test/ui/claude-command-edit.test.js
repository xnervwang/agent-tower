// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A command on a Claude Code request card that the user can change before allowing it (media/claude-command-edit.js,
 * media/claude-command-edit.css, their wiring in media/chat.js, media/claude-command-cap.js and src/ui/page-files.js),
 * as the Claude Code panel's new look lets one be changed: a Bash or PowerShell command's box takes typed text and
 * reads back as the command an allow sends; a changed box is laid out as typed; the second answer stays only while its
 * grant covers the changed command, and the answers after it move up a number; a command with characters that turn the
 * direction of the text cannot be changed and says why; the row under a long command puts the caret in the box.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const MODULE = path.join(ROOT, 'media', 'claude-command-edit.js');
const E = require(MODULE);
const CAP = require(path.join(ROOT, 'media', 'claude-command-cap.js'));
const LINES = require(path.join(ROOT, 'media', 'command-lines.js'));
const chatText = require('./page-text');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-command-edit.css'), 'utf8');
const PAGE = chatText.script();
const CAP_SRC = fs.readFileSync(path.join(ROOT, 'media', 'claude-command-cap.js'), 'utf8');

/* ---------- a stand-in page ---------- */

const kebab = (k) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
class Node {
  constructor(doc) { this.ownerDocument = doc; this.parentNode = null; this.childNodes = []; }
  get previousSibling() { const p = this.parentNode; const i = p ? p.childNodes.indexOf(this) : -1; return i > 0 ? p.childNodes[i - 1] : null; }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
}
class Text extends Node {
  constructor(doc, t) { super(doc); this.nodeType = 3; this.nodeName = '#text'; this.nodeValue = String(t); }
  get data() { return this.nodeValue; }
  get textContent() { return this.nodeValue; }
}
class El extends Node {
  constructor(doc, tag) {
    super(doc);
    this.nodeType = 1;
    this.nodeName = this.tagName = tag.toUpperCase();
    this.attrs = new Map();
    this.listeners = new Map();
    this.hidden = false;
    this.className = '';
    this.id = '';
    const el = this;
    this.dataset = new Proxy({}, {
      get: (_, k) => (typeof k === 'string' && el.attrs.has(`data-${kebab(k)}`) ? el.attrs.get(`data-${kebab(k)}`) : undefined),
      set: (_, k, v) => { el.attrs.set(`data-${kebab(k)}`, String(v)); return true; },
      deleteProperty: (_, k) => { el.attrs.delete(`data-${kebab(k)}`); return true; },
    });
  }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  hasAttribute(k) { return this.attrs.has(k); }
  removeAttribute(k) { this.attrs.delete(k); }
  toggleAttribute(k, on) { const v = on === undefined ? !this.attrs.has(k) : !!on; if (v) this.attrs.set(k, ''); else this.attrs.delete(k); return v; }
  set tabIndex(n) { this.attrs.set('tabindex', String(n)); }
  get tabIndex() { return this.attrs.has('tabindex') ? Number(this.attrs.get('tabindex')) : -1; }
  get isContentEditable() { return this.attrs.has('contenteditable') || (!!this.parentNode && this.parentNode.isContentEditable === true); }
  append(...nodes) { for (const n of nodes) { const x = typeof n === 'string' ? new Text(this.ownerDocument, n) : n; x.parentNode = this; this.childNodes.push(x); } }
  replaceChildren(...nodes) { for (const n of this.childNodes) n.parentNode = null; this.childNodes = []; this.append(...nodes); }
  remove() { if (this.parentNode) this.parentNode.childNodes = this.parentNode.childNodes.filter((n) => n !== this); this.parentNode = null; }
  before(n) { const p = this.parentNode; n.parentNode = p; p.childNodes.splice(p.childNodes.indexOf(this), 0, n); }
  after(n) { const p = this.parentNode; n.parentNode = p; p.childNodes.splice(p.childNodes.indexOf(this) + 1, 0, n); }
  get children() { return this.childNodes.filter((n) => n instanceof El); }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
  set textContent(t) { this.replaceChildren(new Text(this.ownerDocument, t)); }
  querySelector(sel) {
    const cls = sel.replace(/^\./, '');
    const walk = (n) => { for (const c of n.children) { if (c.className.split(' ').includes(cls)) return c; const f = walk(c); if (f) return f; } return null; };
    return walk(this);
  }
  addEventListener(type, fn) { if (!this.listeners.has(type)) this.listeners.set(type, []); this.listeners.get(type).push(fn); }
  fire(type, props = {}) {
    const ev = { type, target: this, defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, ...props };
    for (const fn of this.listeners.get(type) || []) fn(ev);
    return ev;
  }
}
function page() {
  const listeners = new Map();
  const sel = { isCollapsed: true, anchorNode: null, anchorOffset: 0, all: null,
    collapse(n, o) { this.anchorNode = n; this.anchorOffset = o; this.isCollapsed = true; this.all = null; },
    selectAllChildren(n) { this.all = n; this.isCollapsed = false; } };
  const doc = {
    activeElement: null,
    createElement: (tag) => new El(doc, tag),
    createTextNode: (t) => new Text(doc, t),
    getSelection: () => sel,
    addEventListener: (type, fn) => { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
    fire: (type) => { for (const fn of listeners.get(type) || []) fn({ type }); },
    /* Every node under `root` in document order, its text only for SHOW_TEXT (4). */
    createTreeWalker(root, what) {
      const all = [];
      const visit = (n) => { for (const c of n.childNodes) { if (what !== 4 || c.nodeType === 3) all.push(c); if (c.childNodes) visit(c); } };
      visit(root);
      let i = -1;
      return { nextNode: () => (++i < all.length ? all[i] : null) };
    },
  };
  doc.body = new El(doc, 'body');
  doc.body.classList = { contains: () => false };
  doc.documentElement = new El(doc, 'html');
  return { doc, sel };
}
/* A request card as chat.js builds one: its question, its command box, its boxes, its description, its three answers and the box for other words. */
function card(p) {
  const { doc } = p;
  const el = doc.createElement('div');
  el.className = 'permission';
  const heading = doc.createElement('div');
  const label = doc.createElement('span');
  label.className = 'perm-label';
  label.append('Allow this bash command?');
  heading.append(label);
  const what = doc.createElement('div');
  what.className = 'perm-what mono';
  const boxes = doc.createElement('div');
  const desc = doc.createElement('div');
  desc.append('List the files');
  const button = (decision, key) => { const b = doc.createElement('button'); b.dataset.decision = decision; b.dataset.key = key; return b; };
  const decide = [button('allowOnce', '1'), button('allowSession', '2'), button('deny', '3')];
  const denyRow = doc.createElement('label');
  const key = doc.createElement('span');
  key.className = 'perm-key';
  key.append('4');
  denyRow.append(key);
  el.append(heading, what, boxes, desc);
  doc.body.append(el);
  return { el, heading, label, what, boxes, desc, decide, denyRow };
}
const BASH = (command, extra = {}) => ({ tool: 'Bash', command, ...extra });
/* A box filled as chat.js fills it: the lines of CommandLines with what command() gives. */
function filled(p, requestId, req, opts = {}) {
  const c = card(p);
  const text = E.command(requestId, req, false);
  LINES.fill(c.what, text);
  const changes = [];
  E.paint(c, { requestId, req, open: true, label: c.label, changed: () => changes.push(E.changedOf(requestId, req)), ...opts });
  return { ...c, changes };
}
/* Types into box `box`: its text as `text` and an input event, as the browser does after the user typed. */
function type(box, text) {
  const line = box.firstChild;
  line.replaceChildren(box.ownerDocument.createTextNode(text));
  return box.fire('input');
}

/* ---------- reading the box back ---------- */

test('the box reads back as the command: a line break between its lines, the empty ones kept, and what was typed in a line', () => {
  const p = page();
  const b = p.doc.createElement('div');
  LINES.fill(b, 'cd notes && grep --max-count 2 x\n\necho done-now');
  assert.equal(E.textOf(b), 'cd notes && grep --max-count 2 x\n\necho done-now', 'the lines, their words and steps, and an empty line between');
  assert.deepEqual(b.children[1].childNodes.map((n) => n.nodeName), ['BR'], 'the empty line holds a break');
  LINES.fill(b, 'ls -la\n');
  assert.equal(E.textOf(b), 'ls -la\n', 'an empty last line');
  /* A line the browser broke with what the user typed, and a break that ends a line before the next. */
  const t = p.doc.createElement('div');
  const one = p.doc.createElement('div');
  one.append('echo one\necho two');
  const two = p.doc.createElement('div');
  two.append('echo three', p.doc.createElement('br'));
  const three = p.doc.createElement('div');
  three.append('echo four');
  t.append(one, two, three);
  assert.equal(E.textOf(t), 'echo one\necho two\necho three\necho four');
  /* One run of text, as the box is while the page is read out. */
  const r = p.doc.createElement('div');
  r.textContent = 'a && b\nc';
  assert.equal(E.textOf(r), 'a && b\nc');
});

test('a character that turns the direction of the text shows as «U+XXXX» in the box and on a grant, and none other does on a grant', () => {
  const chars = ['\u061C', '\u200E', '\u200F', '\u202A', '\u202B', '\u202C', '\u202D', '\u202E', '\u2066', '\u2067', '\u2068', '\u2069'];
  for (const c of chars) {
    const code = `«U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}»`;
    assert.equal(E.hasHidden(`ab${c}cd`), true, `U+${c.codePointAt(0).toString(16)}`);
    assert.equal(E.shown(`ab${c}cd`), `ab${code}cd`);
    assert.equal(E.command('req-d1', BASH(`ab${c}cd`), false), `ab${code}cd`);
  }
  for (const c of ['\u200B', '\u001B', '\u0007', '\u2028']) assert.equal(E.shown(`a${c}b`), `a${c}b`, `a grant keeps U+${c.codePointAt(0).toString(16)}`);
  assert.equal(E.shown('echo ok'), 'echo ok');
});

test('a zero width character or a control character out of place shows as «U+XXXX» in the box, and the box cannot be changed; a tab or a letter can', () => {
  for (const c of ['\u200B', '\u200C', '\u2060', '\uFEFF', '\u001B', '\u0007', '\u007F', '\u2028', '\u00AD']) {
    const code = `«U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}»`;
    assert.equal(E.hasHidden(`echo a${c}b`), true, `U+${c.codePointAt(0).toString(16)}`);
    assert.equal(E.command('req-z1', BASH(`echo a${c}b`), false), `echo a${code}b`);
  }
  for (const c of ['\u00A0', '\t', 'é']) assert.equal(E.hasHidden(`echo a${c}b`), false, `not U+${c.codePointAt(0).toString(16)}`);
  /* A joiner an emoji sequence uses is not hidden where it is. */
  assert.equal(E.hasHidden(`echo ${String.fromCodePoint(0x1f468, 0x200d, 0x1f469)}`), false);
  const c = filled(page(), 'req-z2', BASH('echo al\u200Bpha'));
  assert.equal(c.what.textContent, 'echo al«U+200B»pha');
  assert.deepEqual([c.what.hasAttribute('contenteditable'), c.what.getAttribute('aria-readonly'), !!c.cmdNote && !c.cmdNote.hidden], [false, 'true', true],
    'the box takes no typing, and the line under it says why');
});

/* ---------- whether the second answer's grant covers a changed command ---------- */

test('a rule covers a changed command as Claude Code\'s rules match one: a prefix, a wildcard, the whole tool, never the call\'s own command alone', () => {
  const c = (tool, content, original, changed) => E.ruleCovers(tool, content, original, changed);
  assert.equal(c('Bash', 'printf x > a.txt', 'printf x > a.txt', 'printf y > a.txt'), false, 'the rule of the call\'s own command');
  assert.equal(c('Bash', 'printf y > a.txt', 'printf x > a.txt', 'printf y > a.txt'), true, 'an exact rule for the changed command');
  assert.equal(c('Bash', 'npm test:*', 'npm test', 'npm test -- --grep alpha'), true, 'a prefix and a space');
  assert.equal(c('Bash', 'npm test:*', 'npm test -w', 'npm test'), true, 'the prefix alone');
  assert.equal(c('Bash', 'npm test:*', 'npm test', 'npm testing'), false, 'a longer word');
  assert.equal(c('Bash', 'npm test:*', 'npm test', 'npm test; rm -f x'), false, 'a character a rule other than an exact one does not take');
  assert.equal(c('Bash', 'npm test:*', 'npm test', '  npm test --watch  \n'), true, 'spaces and line breaks at its ends');
  assert.equal(c('Bash', 'git * --amend', 'git commit -m x', 'git commit --amend'), true, 'a wildcard');
  assert.equal(c('Bash', 'git * --amend', 'git commit -m x', 'git commit -m y'), false);
  assert.equal(c('Bash', 'npm run *', 'npm run a', 'npm run'), true, 'a trailing " *" matches the words alone');
  assert.equal(c('Bash', 'ls src/**/x.js', 'ls a', 'ls src/x.js'), true, 'two stars between slashes match no folder');
  assert.equal(c('Bash', 'ls src/**/x.js', 'ls a', 'ls src/a/b/x.js'), true, 'and some');
  assert.equal(c('Bash', 'echo \\* *', 'echo a', 'echo * b'), true, 'an escaped star is a star, in a rule with a star of its own');
  assert.equal(c('Bash', 'echo \\* *', 'echo a', 'echo a b'), false);
  assert.equal(c('Bash', 'echo \\*', 'echo a', 'echo *'), false, 'a rule whose only star is escaped is one command exactly');
  assert.equal(c('Bash', 'echo  a   *', 'x', 'echo a  b'), true, 'runs of spaces count as one');
  assert.equal(c('Bash', undefined, 'ls', 'ls -la'), true, 'the whole tool');
  assert.equal(c('PowerShell', 'Get-ChildItem:*', 'Get-ChildItem a', 'get-childitem b'), true, 'PowerShell whatever the case');
  assert.equal(c('Read', undefined, 'ls', 'ls -la'), false, 'a rule of another tool');
  assert.deepEqual([E.ruleOf('Bash(npm test:*)'), E.ruleOf('Bash'), E.ruleOf('mcp__x__y')], [{ tool: 'Bash', content: 'npm test:*' }, { tool: 'Bash', content: undefined }, { tool: 'mcp__x__y', content: undefined }]);
  assert.equal(E.trimmed('  ls \\  \n'), 'ls \\ ', 'a space a backslash keeps');
});

test('a grant covers a changed command while each of its rules does: a mode alone does, a folder does not', () => {
  assert.equal(E.grantCovers({ rules: ['Bash(printf x)'] }, 'printf x', 'printf x'), true, 'a command changed back is the call\'s own');
  assert.equal(E.grantCovers({ rules: ['Bash(printf x)'] }, 'printf x', 'printf y'), false);
  assert.equal(E.grantCovers({ rules: ['Bash(npm test:*)', 'Bash(ls:*)'] }, 'npm test', 'npm test -w'), false, 'every rule');
  assert.equal(E.grantCovers({ rules: ['Bash(npm test:*)'], directories: ['/w/out'] }, 'npm test', 'npm test -w'), false, 'a folder');
  assert.equal(E.grantCovers({ rules: [], mode: 'acceptEdits' }, 'a', 'b'), true, 'a mode');
  assert.equal(E.grantCovers(null, 'a', 'b'), true, 'nothing granted');
});

/* ---------- the box on the card ---------- */

test('a Bash or PowerShell command\'s box takes typed text, named by the question and described by the call\'s description', () => {
  const p = page();
  const c = filled(p, 'req-e1', BASH('ls -la'));
  assert.deepEqual(Object.fromEntries(c.what.attrs), {
    role: 'textbox', 'aria-multiline': 'true', spellcheck: 'false', 'aria-labelledby': c.label.id,
    contenteditable: 'plaintext-only', 'aria-describedby': c.desc.id,
  });
  assert.ok(c.label.id && c.desc.id, 'the question and the description get ids');
  assert.equal(c.what.isContentEditable, true);
  const ps = filled(p, 'req-e2', { tool: 'PowerShell', command: 'Get-ChildItem' });
  assert.equal(ps.what.getAttribute('contenteditable'), 'plaintext-only', 'a PowerShell command\'s too, whose box chat.js marks as PowerShell\'s');
  assert.equal(ps.what.dataset.shell, undefined, 'which mark this part leaves to chat.js');
  /* Not another tool, not an answered request, not a box that is hidden. */
  for (const [req, open] of [[{ tool: 'Read', command: 'x' }, true], [BASH('ls'), false]]) {
    const o = card(p);
    LINES.fill(o.what, 'ls');
    E.paint(o, { requestId: 'req-e3', req, open, label: o.label });
    assert.equal(o.what.hasAttribute('contenteditable'), false, `${req.tool} ${open}`);
  }
  assert.equal(E.command('req-e4', { tool: 'Read', command: 'x' }, false), null, 'a request whose command is not a shell\'s');
  assert.equal(E.command('req-e4', BASH('ls'), true), null, 'an answered one');
  assert.equal(E.command('req-e4', BASH('ls'), false), 'ls', 'the call\'s own command, as it is');
});

test('typing marks the box changed and keeps the command; an allow sends it while it is not the call\'s own', () => {
  const p = page();
  const req = BASH('printf x > a.txt && cat a.txt');
  const c = filled(p, 'req-t1', req);
  assert.equal(E.changedOf('req-t1', req), null, 'nothing changed yet');
  assert.equal(E.typing(c.what, 'req-t1'), false);
  type(c.what, 'printf y > a.txt && cat a.txt');
  assert.equal(c.what.hasAttribute('data-edited'), true);
  assert.equal(E.edited(c.what), true);
  assert.deepEqual(c.changes, ['printf y > a.txt && cat a.txt'], 'the card hears of it');
  assert.equal(E.changedOf('req-t1', req), 'printf y > a.txt && cat a.txt');
  assert.equal(E.typing(c.what, 'req-t1'), true, 'filling the box again would undo the typing');
  assert.equal(E.command('req-t1', req, false), 'printf y > a.txt && cat a.txt', 'a card drawn again shows the command as changed');
  type(c.what, req.command);
  assert.equal(E.changedOf('req-t1', req), null, 'changed back, it is the call\'s own again');
  assert.equal(c.what.hasAttribute('data-edited'), true, 'though the box stays marked, as the panel\'s does');
  /* A box drawn anew from what the user changed it to. */
  type(c.what, 'echo kept');
  const again = filled(p, 'req-t1', req);
  assert.equal(again.what.textContent, 'echo kept');
  assert.equal(again.what.hasAttribute('data-kept-edit'), true);
  assert.equal(E.changedOf('req-t1', req), 'echo kept');
  E.command('req-t1', req, true);
  assert.equal(E.changedOf('req-t1', req), null, 'answered, the request forgets it');
  /* An empty command is a change too. */
  const d = filled(p, 'req-t2', BASH('ls'));
  type(d.what, '');
  assert.equal(E.changedOf('req-t2', BASH('ls')), '');
});

test('Esc does nothing in the box, and the box of an answered card takes no typing', () => {
  const p = page();
  const c = filled(p, 'req-k1', BASH('ls'));
  assert.equal(c.what.fire('keydown', { key: 'Escape' }).defaultPrevented, true, 'the page\'s Esc does not decline the request');
  assert.equal(c.what.fire('keydown', { key: 'a', ctrlKey: true }).defaultPrevented, false, 'Ctrl+A is the browser\'s');
  E.settle(c);
  assert.equal(c.what.hasAttribute('contenteditable'), false, 'an answered card');
  type(c.what, 'rm -f x');
  assert.equal(E.changedOf('req-k1', BASH('ls')), null, 'typing in it does not count');
  E.paint(c, { requestId: 'req-k1', req: BASH('ls'), open: false });
  assert.deepEqual([...c.what.attrs.keys()].filter((k) => k !== 'data-edited'), [], 'plain again');
});

test('a command with hidden characters shows them and cannot be changed: the box takes the focus, Ctrl+A selects it, a line says why', () => {
  const p = page();
  const req = BASH('echo \'ab\u202Ecd\' > bidi.txt');
  assert.equal(E.command('req-h1', req, false), 'echo \'ab«U+202E»cd\' > bidi.txt');
  const c = filled(p, 'req-h1', req);
  assert.equal(c.what.hasAttribute('contenteditable'), false);
  assert.deepEqual([c.what.tabIndex, c.what.getAttribute('aria-readonly'), c.what.getAttribute('role')], [0, 'true', 'textbox']);
  assert.ok(c.el.childNodes.indexOf(c.what) < c.el.childNodes.indexOf(c.cmdNote) && c.el.childNodes.indexOf(c.cmdNote) < c.el.childNodes.indexOf(c.boxes), 'the line after the box, before what follows it');
  assert.deepEqual([c.cmdNote.className, c.cmdNote.hasAttribute('data-caution'), c.cmdNote.textContent],
    ['perm-cmd-note', true, 'This command has hidden characters, so it can’t be edited here. To change it, tell Claude what to do instead.']);
  assert.equal(c.what.getAttribute('aria-describedby'), `${c.cmdNote.id} ${c.desc.id}`, 'the line, then the description');
  const all = c.what.fire('keydown', { key: 'a', ctrlKey: true });
  assert.deepEqual([all.defaultPrevented, p.sel.all], [true, c.what], 'Ctrl+A selects the box\'s text');
  assert.equal(c.what.fire('keydown', { key: 'Escape' }).defaultPrevented, false, 'Esc is the page\'s');
  type(c.what, 'echo plain');
  assert.equal(E.changedOf('req-h1', req), null, 'what reaches it is not taken');
  /* The same card for a command without them: no line. */
  E.paint(c, { requestId: 'req-h1', req: BASH('echo plain'), open: true, label: c.label });
  assert.equal(c.cmdNote.hidden, true);
  assert.equal(c.what.getAttribute('contenteditable'), 'plaintext-only');
});

test('the caret put between two lines of the box goes into the line before it, or into the first', () => {
  const p = page();
  const c = filled(p, 'req-c1', BASH('echo a\n\necho b'));
  p.doc.activeElement = c.what;
  p.sel.collapse(c.what, 2);
  p.doc.fire('selectionchange');
  assert.deepEqual([p.sel.anchorNode, p.sel.anchorOffset], [c.what.children[1], 0], 'before the break of the empty line');
  p.sel.collapse(c.what, 1);
  c.what.fire('beforeinput');
  assert.deepEqual([p.sel.anchorNode, p.sel.anchorOffset], [c.what.children[0], 1], 'at the end of the line, before typing');
  p.sel.collapse(c.what, 0);
  p.doc.fire('selectionchange');
  assert.deepEqual([p.sel.anchorNode, p.sel.anchorOffset], [c.what.children[0], 0], 'into the first');
  const inside = c.what.children[2].firstChild;
  p.sel.collapse(inside, 3);
  p.doc.fire('selectionchange');
  assert.deepEqual([p.sel.anchorNode, p.sel.anchorOffset], [inside, 3], 'a caret in a line stays');
});

test('the second answer goes while its grant does not cover the changed command, and No and the box for other words move up', () => {
  const p = page();
  const exact = BASH('printf x', { allowSession: { rules: ['Bash(printf x)'], directories: [] } });
  const c = filled(p, 'req-a1', exact);
  const keys = () => [c.decide[1].hidden, c.decide[2].dataset.key, c.denyKey, c.denyRow.querySelector('.perm-key').textContent];
  assert.equal(E.answerKeys(c, 'req-a1', exact), false);
  assert.deepEqual(keys(), [false, '3', '4', '4'], 'as they were');
  type(c.what, 'printf y');
  assert.equal(E.answerKeys(c, 'req-a1', exact), true);
  assert.deepEqual(keys(), [true, '2', '3', '3'], 'as the panel numbers them');
  type(c.what, 'printf x');
  E.answerKeys(c, 'req-a1', exact);
  assert.deepEqual(keys(), [false, '3', '4', '4'], 'changed back');
  const prefix = BASH('npm test', { allowSession: { rules: ['Bash(npm test:*)'], directories: [] } });
  const d = filled(p, 'req-a2', prefix);
  type(d.what, 'npm test -- --watch');
  assert.equal(E.answerKeys(d, 'req-a2', prefix), false, 'a prefix that covers it keeps the answer');
});

/* ---------- the look ---------- */

/* The rules of `css`, comments out: [{ selector, decl }]. */
function rulesOf(css) {
  const out = [];
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of body.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decl = {};
    for (const d of m[2].split(';')) { const i = d.indexOf(':'); if (i > 0) decl[d.slice(0, i).trim()] = d.slice(i + 1).trim(); }
    out.push({ selector: m[1].trim().replace(/\s+/g, ' '), decl });
  }
  return out;
}
const RULES = rulesOf(CSS);
const P = 'body[data-look="panel"] .permission:not(.settled)';
const rule = (sel) => { const r = RULES.find((x) => x.selector === sel); assert.ok(r, `a rule for ${sel}`); return r.decl; };

test('the box\'s edge: the strong hairline under the pointer, a 1px ring of the accent with the focus, 2px in a high contrast theme', () => {
  assert.deepEqual(rule(`${P} .perm-what.mono[contenteditable]:hover`), { 'border-color': 'var(--at-hairline-strong)' });
  assert.deepEqual(rule(`${P} > .perm-what.mono[contenteditable]:hover + .cmd-row`),
    { 'border-right-color': 'var(--at-hairline-strong)', 'border-bottom-color': 'var(--at-hairline-strong)', 'border-left-color': 'var(--at-hairline-strong)' }, 'the row\'s sides and foot, not its top');
  assert.deepEqual(rule(`${P} .perm-what.mono[role="textbox"]:focus`), { 'border-color': 'var(--at-accent)', outline: '1px solid var(--at-accent)', 'outline-offset': '-1px' });
  assert.deepEqual(rule(`body.vscode-high-contrast[data-look="panel"] .permission:not(.settled) .perm-what.mono[role="textbox"]:focus`), { 'outline-width': '2px' });
  const ring = 'color-mix(in srgb, var(--at-accent) 99%, transparent)';
  assert.deepEqual(rule(`${P} > .perm-what.mono[role="textbox"]:focus + .cmd-row`),
    { 'border-right-color': ring, 'border-bottom-color': ring, 'border-left-color': ring });
  /* The ring's inner line on a row that is neither at the box's end nor under a sliver of it; those two rows keep their
     own shadow. */
  assert.deepEqual(rule(`${P} > .perm-what.mono[role="textbox"]:focus + .cmd-row:not([data-covers]):not([data-sliver])`),
    { 'box-shadow': 'inset 1px -1px var(--at-accent), inset -1px -1px var(--at-accent)' });
  assert.deepEqual(rule(`${P} > .perm-what.mono[role="textbox"]:focus + .cmd-row[data-sunk]::after`), { 'border-color': 'inherit' });
  assert.deepEqual(rule(`${P} > .perm-what.mono[role="textbox"]:focus + .cmd-row[data-below]::before`), { left: '1px', right: '1px' });
  assert.deepEqual(rule(`${P} > .perm-what.mono[role="textbox"]:focus + .cmd-row > .cmd-top-fade`), { inset: 'auto 1px calc(100% + var(--in-view) - 2px - var(--height))', 'border-radius': '6px 6px 0 0' });
});

test('a changed box lays its lines out as typed: 2ch past the "$", no arrow, nothing kept whole', () => {
  assert.deepEqual(rule(`${P} .perm-what.mono[data-edited]`), { 'padding-left': 'calc(8px + 2ch)', 'white-space': 'break-spaces' });
  assert.deepEqual(rule(`${P} .perm-what.mono[data-edited] > .cmd-line`), { position: 'static', 'padding-left': '0' });
  assert.deepEqual(rule(`${P} .perm-what.mono[data-edited] > .cmd-line::after`), { content: 'none' });
  assert.deepEqual(rule(`${P} .perm-what.mono[data-edited] > .cmd-chain`), { 'container-type': 'normal' });
  assert.deepEqual(rule(`${P} .perm-what.mono[data-edited] .cmd-word, ${P} .perm-what.mono[data-edited] > .cmd-chain > .cmd-step[data-up-to]`), { 'white-space': 'inherit' });
  assert.deepEqual(rule(`${P} .perm-what.mono[data-edited]:focus`), { 'scroll-padding-bottom': '.5em' });
  assert.deepEqual(rule(`${P} > .perm-what.mono[data-edited]:focus + .cmd-row[data-below]::before`), { height: '2px', 'mask-image': 'none' });
  assert.deepEqual(rule(`${P} > .perm-what.mono[data-edited]:focus + .cmd-row > .cmd-top-fade`), { display: 'none' });
  assert.deepEqual(rule(`${P} > .perm-what.mono[data-edited] + .cmd-row > .cmd-more`), { 'margin-left': '2px' });
  assert.deepEqual(rule(`${P} > .perm-what.mono[data-edited] + .cmd-row[data-goes-on] > .cmd-more::before`), { content: 'none' });
});

test('the key at the right of No says Tab leaves the box while the focus is in it; the line under a box that cannot be changed; the line over a changed call\'s box', () => {
  assert.deepEqual(rule(`${P}:has(> .perm-what.mono[contenteditable]:focus) .perm-actions > button[data-esc="Esc"]::after`), { content: '"Tab to leave the command"' });
  assert.deepEqual(rule(`${P} > .perm-cmd-note`), { margin: '0 0 6px', color: 'var(--at-ink-read)', 'font-size': 'var(--vscode-chat-font-size, 13px)', 'line-height': '1.45', 'text-wrap': 'pretty' });
  assert.deepEqual(rule('.tool > .tool-changed'), { 'font-size': 'var(--vscode-chat-font-size, 13px)', 'line-height': '1.5' });
  assert.deepEqual(rule('.tool > .tool-changed > .tool-changed-words'),
    { 'font-size': 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)', 'line-height': '1.5', color: 'var(--cc-quiet, var(--muted))' });
  assert.deepEqual(rule('.tool:not(.open) > .tool-changed, .tool > .tool-changed[hidden]'), { display: 'none' });
});

test('the sheet comes after the ones whose rules it replaces, and the script before chat.js', () => {
  assert.ok(at('claude-command-edit.css') > at('command-lines.css') && at('command-lines.css') > at('claude-command-cap.css'));
  assert.ok(at('claude-command-edit.js') > at('command-lines.js') && at('claude-command-edit.js') < at('chat.js'));
});

/* ---------- the wiring ---------- */

test('chat.js fills a Claude Code command\'s box with the command as the call has it, leaves a box being typed in, and makes it a text box', () => {
  assert.match(PAGE, /const CE = AGENT === 'Claude Code' && window\.ClaudeCommandEdit \? window\.ClaudeCommandEdit : null;/);
  assert.match(PAGE, /const typed = CE && lines\.mono && window\.CommandLines \? CE\.command\(item\.requestId, req, decided\) : null;/);
  assert.match(PAGE, /if \(typed !== null\) \{ if \(!CE\.typing\(entry\.what, item\.requestId\)\) window\.CommandLines\.fill\(entry\.what, typed\); \}/);
  assert.match(PAGE, /if \(CE\) CE\.paint\(entry, \{ requestId: item\.requestId, req, open: typed !== null && !entry\.sent, label: entry\.heading\.querySelector\('\.perm-label'\), changed: \(\) => commandChanged\(entry\) \}\);/);
  assert.match(PAGE, /if \(CE && !decided\) \{ commandKeys\(entry\); if \(RC && NEW_LOOK && !entry\.choiceKey\) paintLit\(entry\); \}\n\s+paintDeny\(entry\);/,
    'the answers numbered as the command now reads, after the second answer\'s words, and the lit one again');
  assert.doesNotMatch(PAGE, /log\.addEventListener\('click'[\s\S]{0,800}?input\.focus\(/, 'a click in the box leaves the focus there, as a click on any text field does: a click on the log moves no focus to the message box (log-focus.test.js)');
});

test('an allow sends the changed command, the box for other words takes its new number, and the call\'s row opens once the card shows another command', () => {
  assert.match(PAGE, /const command = decision !== 'deny' && CE \? CE\.changedOf\(entry\.item\.requestId, entry\.item\.request \|\| \{\}\) : null;/);
  assert.match(PAGE, /\.\.\.\(place \? \{ destination: place \} : \{\}\), \.\.\.\(command !== null \? \{ command \} : \{\}\), \.\.\.\(read \? \{ readToEnd: true \} : \{\}\),\n\s+\.\.\.\(esc \? \{ byEscape: true \} : \{\}\) \}\);/);
  assert.match(PAGE, /if \(entry && entry\.denyKey === '3' && \(e\.key === '3' \|\| e\.key === '4'\)\) \{ if \(e\.key === '3' && !entry\.denyBox\.hidden && !entry\.denyBox\.disabled\) \{ e\.preventDefault\(\); entry\.denyBox\.focus\(\); \} return; \}/,
    'the box for other words takes 3 once the second answer went, and 4 answers nothing');
  assert.match(PAGE, /if \(shut && waiting && !entry\.openedForEdit && CE && CE\.edited\(\(nodes\.get\(item\.permissionItem\) \|\| \{\}\)\.what\)\) \{ entry\.openedForEdit = true; setOpen\(entry, true\); \}/);
  assert.match(PAGE, /if \(CE\) changedLine\(entry, \/\^\(Bash\|PowerShell\)\$\/\.test\(String\(item\.name \|\| ''\)\) && item\.inputChanged === true\);/);
  assert.match(PAGE, /entry\.changedEl\.append\(el\('span', 'tool-changed-words', 'Claude’s request, before it was changed'\)\);/);
});

/* ---------- the row under a long command ---------- */

test('the row under a box the user can type in counts at least a line either way, and says More once the command was changed', () => {
  const r = (top, bottom) => ({ getBoundingClientRect: () => ({ top, bottom, height: bottom - top }) });
  const lines = [r(0, 18), r(18, 36), r(36, 54)];
  const base = { box: { top: 0, bottom: 60 }, area: { top: 0, bottom: 1000 }, lines, scroll: { top: 0, height: 60.5, client: 60 }, pad: [5, 5], line: 18 };
  /* Under a pixel past what shows: nothing counted, unless the user can type in the box. */
  const over = { ...base, scroll: { top: 0, height: 69, client: 60 } };
  assert.equal(CAP.rowState(over).below, 0);
  assert.equal(CAP.rowState({ ...over, editable: true }).below, 1);
  assert.equal(CAP.rowWords(CAP.rowState({ ...over, editable: true })).words, '1 more line');
  assert.equal(CAP.rowWords(CAP.rowState({ ...over, editable: true, edited: true })).words, 'More', 'changed, its lines are not counted');
  assert.equal(CAP.rowState(base).below, 0, 'a box with nothing past it');
});

test('the row puts the caret after the command in a box the user can type in, and Down and Up scroll a box that only takes the focus', () => {
  assert.match(CAP_SRC, /s\.row\.addEventListener\('mousedown', \(e\) => \{\n\s+if \(e\.button !== 0 \|\| s\.more\.contains\(e\.target\)\) return;\n\s+e\.preventDefault\(\);/);
  assert.match(CAP_SRC, /sel\.collapse\(last, last\.data\.trimEnd\(\)\.length\);\n\s+box\.scrollTop = box\.scrollHeight;\n\s+scrollBy\(s, box\.scrollHeight\);/);
  assert.match(CAP_SRC, /s\.row\.addEventListener\('click', \(e\) => \{\n\s+if \(e\.button === 0 && !s\.more\.contains\(e\.target\) && box\.getAttribute\('role'\) === 'textbox'\) e\.preventDefault\(\);/,
    'the click after the press leaves the focus in the box rather than in the message box');
  assert.match(CAP_SRC, /if \(e\.target !== box \|\| box\.isContentEditable \|\| s\.row\.hidden/);
  assert.match(CAP_SRC, /box\.addEventListener\('input', \(\) => \{ s\.text = textOf\(box\); update\(s\); \}\);/, 'what is typed is the command the row reads, as paint reads it');
  assert.match(CAP_SRC, /editable: s\.box\.isContentEditable === true, edited: s\.box\.hasAttribute\('data-edited'\)/);
});
