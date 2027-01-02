// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The keys of the pages' boxes other than the message box, and three keys Claude Code's panel keeps from VS Code
 * (media/enter-keys.js and the files that use it):
 *   Alt+Enter     a new line in every other box of several lines, which then does nothing else with the key: the side
 *                 question box, a plan comment in the plan's tab, a command changed on a request card, the box that
 *                 edits a message on a Codex page, and the dialogs' boxes (Report a problem, a memory, a hook's or an
 *                 MCP server's fields of several lines, a custom style's instructions)
 *   Ctrl+O        off a Mac, once a page has taken it, it goes no further, where VS Code would open a file; a Claude
 *                 Code or an OpenCode page takes it with the focus in a box too
 *   Ctrl+F, P     on a Mac, in a field that takes typing on a Claude Code or an OpenCode page and on their home page,
 *                 the field's own and kept from VS Code; a Codex page leaves them to VS Code
 * The window step box-other-keys presses them on each page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const EK = require('../../media/enter-keys.js');
const EDIT = require('../../media/edit-keys.js');
const C = require('../../media/composer.js');
const SQ = require('../../media/side-question.js');
const PN = require('../../media/plan-notes.js');
const CE = require('../../media/claude-command-edit.js');
const sidebar = require('../../src/host/chat-sidebar.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const PAGE = chatText.script();
const EXTRAS = read('media', 'claude-extras.js');

/* A keydown event, Enter with no modifier unless `o` says otherwise, that records what was done with it. */
function key(o = {}) {
  const e = { key: 'Enter', keyCode: 13, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, isComposing: false, timeStamp: 0,
    defaultPrevented: false, stopped: false, ...o };
  e.preventDefault = () => { e.defaultPrevented = true; };
  e.stopPropagation = () => { e.stopped = true; };
  return e;
}
const altEnter = (o = {}) => key({ altKey: true, ...o });
const ctrl = (letter, o = {}) => key({ key: letter, keyCode: letter.toUpperCase().charCodeAt(0), ctrlKey: true, ...o });

/* ---------- a stand-in page ---------- */

class El {
  constructor(doc, tag) {
    this.ownerDocument = doc;
    this.tagName = String(tag).toUpperCase();
    this.childNodes = [];
    this.parentNode = null;
    this.attrs = {};
    this.listeners = {};
    this.className = '';
    this.hidden = false;
    this.disabled = false;
    this.style = {};
    this.dataset = {};
    this.text = '';
    this.scrollHeight = 40;
    this.scrollTop = 0;
    if (this.tagName === 'TEXTAREA' || this.tagName === 'INPUT') { this.value = ''; this.selectionStart = 0; this.selectionEnd = 0; }
    const self = this;
    this.classList = { contains: (c) => self.className.split(/\s+/).includes(c), add() {}, remove() {}, toggle() {} };
  }
  get isContentEditable() { return 'contenteditable' in this.attrs; }
  get textContent() { return this.text + this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(t) { this.childNodes = []; this.text = String(t); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  hasAttribute(k) { return k in this.attrs; }
  removeAttribute(k) { delete this.attrs[k]; }
  toggleAttribute(k, on) { const v = on === undefined ? !(k in this.attrs) : !!on; if (v) this.attrs[k] = ''; else delete this.attrs[k]; return v; }
  append(...nodes) { for (const n of nodes) { const c = typeof n === 'string' ? this.ownerDocument.createTextNode(n) : n; c.parentNode = this; this.childNodes.push(c); } }
  replaceChildren(...nodes) { this.childNodes = []; this.text = ''; this.append(...nodes); }
  insertBefore(n) { n.parentNode = this; this.childNodes.unshift(n); return n; }
  after(n) { const p = this.parentNode; n.parentNode = p; p.childNodes.splice(p.childNodes.indexOf(this) + 1, 0, n); }
  before(n) { const p = this.parentNode; n.parentNode = p; p.childNodes.splice(p.childNodes.indexOf(this), 0, n); }
  remove() { if (this.parentNode) this.parentNode.childNodes = this.parentNode.childNodes.filter((c) => c !== this); this.parentNode = null; }
  contains(n) { for (let at = n; at; at = at.parentNode) if (at === this) return true; return false; }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  focus() { this.ownerDocument.activeElement = this; }
  select() {}
  setSelectionRange(s, e) { this.selectionStart = s; this.selectionEnd = e; }
  dispatchEvent() { return true; }
  getBoundingClientRect() { return { top: 0, left: 0, bottom: 0, right: 0, width: 300, height: 20 }; }
  get offsetWidth() { return 100; }
  all(match, out = []) { for (const c of this.childNodes) { if (match(c)) out.push(c); if (c.all) c.all(match, out); } return out; }
  /* Fires `e` (a keydown from key()) at this element's listeners for `type`, with this element as its target. */
  fire(type, e = key()) { e.target = this; for (const fn of this.listeners[type] || []) fn(e); return e; }
}
/* A document whose editing puts a line break in at the caret of the box with the focus, as a browser does. */
function page() {
  const doc = {
    activeElement: null,
    cmds: [],
    listeners: [],
    createElement: (tag) => new El(doc, tag),
    createTextNode: (t) => { const n = new El(doc, '#text'); n.text = String(t); return n; },
    addEventListener(type, fn, capture) { this.listeners.push({ type, fn, capture: capture === true }); },
    getSelection: () => ({ isCollapsed: true, rangeCount: 0, anchorNode: null, removeAllRanges() {}, collapse() {}, selectAllChildren() {}, toString: () => '' }),
    execCommand(cmd) {
      doc.cmds.push(cmd);
      const b = doc.activeElement;
      if (cmd !== 'insertLineBreak' || !b) return false;
      if (typeof b.value === 'string') {
        b.value = `${b.value.slice(0, b.selectionStart)}\n${b.value.slice(b.selectionEnd)}`;
        b.selectionStart = b.selectionEnd = b.selectionStart + 1;
      } else {
        b.text += '\n';
      }
      return true;
    },
  };
  doc.defaultView = { getSelection: doc.getSelection, setTimeout: (fn) => fn() };
  doc.body = new El(doc, 'body');
  return doc;
}
const byClass = (root, cls) => root.all((n) => (n.className || '').split(/\s+/).includes(cls));
/* `box` holding `value`, the caret at its end and the focus in it. */
function typed(box, value) {
  box.value = value;
  box.selectionStart = box.selectionEnd = value.length;
  box.focus();
  return box;
}

/* ---------- media/enter-keys.js ---------- */

test('a box of several lines takes Alt+Enter as a new line and nothing else, and lets every other key be', () => {
  const doc = page();
  const box = typed(new El(doc, 'textarea'), 'one');
  const e = altEnter();
  assert.equal(EK.altEnterIn(e, box, doc), true);
  assert.equal(box.value, 'one\n');
  assert.deepEqual(doc.cmds, ['insertLineBreak'], 'through the browser\'s editing, so that Undo takes it back');
  assert.equal(e.defaultPrevented, true);
  assert.equal(e.stopped, false, 'it goes on to VS Code, as the message box\'s does');
  for (const other of [key(), altEnter({ shiftKey: true }), altEnter({ ctrlKey: true }), altEnter({ metaKey: true }), altEnter({ isComposing: true }), altEnter({ keyCode: 229 }), key({ key: 'a', altKey: true })]) {
    const b = typed(new El(doc, 'textarea'), 'one');
    assert.equal(EK.altEnterIn(other, b, doc), false);
    assert.equal(b.value, 'one');
    assert.equal(other.defaultPrevented, false);
  }
  assert.equal(EK.altEnterIn(altEnter(), null, doc), false, 'no box, nothing done');
});

test('a box whose text is edited in place takes the new line at the caret when the browser refuses the command', () => {
  const doc = page();
  doc.execCommand = () => false;
  const box = new El(doc, 'div');
  box.setAttribute('contenteditable', 'plaintext-only');
  const words = doc.createTextNode('ab');
  box.append(words);
  const put = [];
  const range = { commonAncestorContainer: words, deleteContents() {}, insertNode(n) { put.push(n.text); box.append(n); }, setStartAfter() {}, collapse() {} };
  const added = [];
  doc.getSelection = () => ({ rangeCount: 1, getRangeAt: () => range, removeAllRanges() {}, addRange(r) { added.push(r); } });
  let inputs = 0;
  box.dispatchEvent = () => { inputs += 1; return true; };
  assert.equal(EK.newLineIn(box, doc), true);
  assert.deepEqual(put, ['\n']);
  assert.equal(box.textContent, 'ab\n');
  assert.deepEqual(added, [range], 'the caret after it');
  assert.equal(inputs, 1, 'the box\'s input listeners told');
  /* A selection outside the box: nothing goes in. */
  const elsewhere = new El(doc, 'div');
  doc.getSelection = () => ({ rangeCount: 1, getRangeAt: () => ({ ...range, commonAncestorContainer: elsewhere }), removeAllRanges() {}, addRange() {} });
  assert.equal(EK.newLineIn(box, doc), false);
});

test('off a Mac a Ctrl+J or Ctrl+O the page took goes no further, but as the second key of a chord', () => {
  const taken = (letter, o = {}) => { const e = ctrl(letter, o); e.preventDefault(); return e; };
  assert.equal(EK.takenStaysHere(taken('o'), false, false), true, 'VS Code\'s Open File');
  assert.equal(EK.takenStaysHere(taken('j'), false, false), true, 'VS Code\'s Toggle Panel');
  assert.equal(EK.takenStaysHere(taken('O'), false, false), true);
  assert.equal(EK.takenStaysHere(taken('\u0449', { keyCode: 79 }), false, false), true, 'by its key code where a layout gives another letter');
  assert.equal(EK.takenStaysHere(ctrl('o'), false, false), false, 'one the page did not take goes on');
  assert.equal(EK.takenStaysHere(taken('o'), true, false), false, 'on a Mac it goes on, as the panel lets it');
  assert.equal(EK.takenStaysHere(taken('o'), false, true), false, 'the second key of a chord goes on');
  assert.equal(EK.takenStaysHere(taken('o', { shiftKey: true }), false, false), false);
  assert.equal(EK.takenStaysHere(taken('o', { altKey: true }), false, false), false);
  assert.equal(EK.takenStaysHere(taken('p'), false, false), false, 'only Ctrl+J and Ctrl+O');
  assert.equal(EK.takenStaysHere(null, false, false), false);
});

test('on a Mac Ctrl+F and Ctrl+P in a field that takes typing are the field\'s, by their key codes; Ctrl+Y is VS Code\'s', () => {
  const doc = page();
  const area = new El(doc, 'textarea');
  const input = new El(doc, 'input');
  const edited = new El(doc, 'div');
  edited.setAttribute('contenteditable', 'plaintext-only');
  const body = doc.body;
  for (const field of [area, input, edited]) {
    assert.equal(EK.macFieldKey(ctrl('f'), true, field), true, field.tagName);
    assert.equal(EK.macFieldKey(ctrl('p'), true, field), true, field.tagName);
  }
  assert.equal(EK.macFieldKey(ctrl('\u0430', { keyCode: 70 }), true, area), true, 'by the key code, whatever the layout gives');
  assert.equal(EK.macFieldKey(ctrl('y'), true, area), false, 'Ctrl+Y goes on, as the panel lets it');
  assert.equal(EK.macFieldKey(ctrl('f'), true, body), false, 'with the focus out of a field');
  assert.equal(EK.macFieldKey(ctrl('f'), false, area), false, 'off a Mac');
  assert.equal(EK.macFieldKey(ctrl('f', { metaKey: true }), true, area), false, 'Cmd+F is VS Code\'s Find');
  assert.equal(EK.macFieldKey(ctrl('f', { shiftKey: true }), true, area), false);
  assert.equal(EK.macFieldKey(ctrl('f', { altKey: true }), true, area), false);
  assert.equal(EK.macFieldKey(key({ key: 'f', keyCode: 70 }), true, area), false, 'without Ctrl');
  assert.equal(EK.takesTyping(null), false);
});

/* ---------- the boxes ---------- */

test('the side question box: Alt+Enter starts a new line and asks nothing, Enter asks', () => {
  const doc = page();
  const was = global.document;
  global.document = doc;
  try {
    const posted = [];
    const el = (tag, cls, text) => { const n = doc.createElement(tag); n.className = cls || ''; if (text != null) n.textContent = text; return n; };
    const dock = el('div', 'dock');
    const sq = SQ.create({ api: { postMessage: (m) => posted.push(m) }, el, icon: (name) => el('i', `codicon codicon-${name}`), dock, render: (t, md) => { t.textContent = md; } });
    sq.open();
    const area = typed(byClass(sq.box, 'side-q-input')[0], 'Why?');
    const e = area.fire('keydown', altEnter());
    assert.equal(area.value, 'Why?\n');
    assert.equal(e.defaultPrevented, true);
    assert.deepEqual(posted, [], 'nothing asked');
    assert.equal(sq.isOpen(), true);
    area.fire('keydown', key());
    assert.deepEqual(posted.map((m) => [m.type, m.question]), [['sideQuestion', 'Why?']], 'Enter asks what the box holds');
  } finally { global.document = was; }
});

test('a plan comment: in the plan tab\'s box of several lines Alt+Enter starts a new line and adds nothing; the plan card\'s one line leaves it to Enter', () => {
  const doc = page();
  const holder = new El(doc, 'div');
  const body = new El(doc, 'div');
  holder.append(body);
  const added = [];
  PN.attach(body, holder, { multiline: true, onAdd: (n) => added.push(n) });
  const field = typed(byClass(holder, 'plan-note-input')[0], 'Do it later');
  assert.equal(field.tagName, 'TEXTAREA');
  const e = field.fire('keydown', altEnter());
  assert.equal(field.value, 'Do it later\n');
  assert.equal(e.defaultPrevented, true);
  assert.equal(e.stopped, false, 'it goes on, the box keeping it as a new line');
  assert.deepEqual(added, []);
  const enter = field.fire('keydown', key());
  assert.equal(enter.stopped, true, 'Enter is the box\'s Add');
  /* The plan card's box of one line: no new line, Alt+Enter is Enter there. */
  const holder2 = new El(doc, 'div');
  const body2 = new El(doc, 'div');
  holder2.append(body2);
  PN.attach(body2, holder2, { multiline: false });
  const line = typed(byClass(holder2, 'plan-note-input')[0], 'Do it later');
  assert.equal(line.tagName, 'INPUT');
  const one = line.fire('keydown', altEnter());
  assert.equal(line.value, 'Do it later');
  assert.equal(one.stopped, true, 'taken as its Enter');
});

test('a command changed on a request card: Alt+Enter starts a new line in the box, but in one with hidden characters, which takes no typing', () => {
  const doc = page();
  const entry = { what: new El(doc, 'div'), label: new El(doc, 'span'), el: new El(doc, 'div') };
  entry.el.append(entry.what);
  doc.body.append(entry.el);
  CE.paint(entry, { requestId: 'req-ae1', req: { tool: 'Bash', command: 'ls -la' }, open: true, label: entry.label });
  assert.equal(entry.what.getAttribute('contenteditable'), 'plaintext-only');
  entry.what.focus();
  const e = entry.what.fire('keydown', altEnter());
  assert.equal(e.defaultPrevented, true);
  assert.deepEqual(doc.cmds, ['insertLineBreak']);
  assert.equal(entry.what.textContent, '\n');
  const hidden = { what: new El(doc, 'div'), label: new El(doc, 'span'), el: new El(doc, 'div') };
  hidden.el.append(hidden.what);
  doc.body.append(hidden.el);
  CE.paint(hidden, { requestId: 'req-ae2', req: { tool: 'Bash', command: 'echo \u202Eab' }, open: true, label: hidden.label });
  hidden.what.focus();
  const h = hidden.what.fire('keydown', altEnter());
  assert.equal(h.defaultPrevented, false);
  assert.deepEqual(doc.cmds, ['insertLineBreak'], 'nothing more typed');
});

test('Edit message on a Codex page: Alt+Enter starts a new line and sends nothing, Enter sends the edit', () => {
  const at = PAGE.indexOf('  const EDIT_WORDS = Object.freeze({');
  const end = PAGE.indexOf('  function editFailed(m) {', at);
  assert.ok(at > 0 && end > at && PAGE.indexOf('  function openEdit(entry) {', at) < end, 'the page\'s openEdit, and the words of its box before it');
  const doc = page();
  const el = (tag, cls, text) => { const n = doc.createElement(tag); n.className = cls || ''; if (text != null) n.textContent = text; return n; };
  const posted = [];
  const openEdit = new Function('el', 'icon', 'AGENT', 'api', 'showRewind', 'EK', 'EDIT', 'EDIT_MAC', 'LOOK', 'document', `${PAGE.slice(at, end)}\nreturn openEdit;`)(
    el, () => el('span', 'codicon'), 'Codex', { postMessage: (m) => posted.push(m) }, () => {}, EK, EDIT, false, 'codex', doc);
  const entry = { item: { id: 'msg-ae1', text: 'Plan it' }, box: new El(doc, 'div') };
  doc.body.append(entry.box);
  openEdit(entry);
  const area = entry.editing.area;
  typed(area, 'Plan it');
  const e = area.fire('keydown', altEnter());
  assert.equal(area.value, 'Plan it\n');
  assert.equal(e.defaultPrevented, true);
  assert.deepEqual(posted, [], 'nothing sent');
  assert.ok(entry.editing, 'the box stays open');
  assert.equal(area.fire('keydown', ctrl('z')).stopped, false, 'Undo goes on, to the page\'s editing keys (media/edit-keys.js)');
  assert.equal(area.fire('keydown', ctrl('c')).stopped, false, 'and Copy to VS Code');
  assert.equal(area.fire('keydown', key({ key: '1', keyCode: 49 })).stopped, true, 'a key the page would take stays with the box');
  area.fire('keydown', key());
  assert.deepEqual(posted, [{ type: 'editMessage', itemId: 'msg-ae1', text: 'Plan it\n' }]);
});

test('the dialogs\' boxes of several lines take Alt+Enter first: Report a problem, a memory, a form\'s fields of several lines and a custom style\'s instructions', () => {
  assert.match(EXTRAS, /const altEnterIn = \(e, area\) => \{ const keys = enterKeys\(\); return !!keys && keys\.altEnterIn\(e, area, area\.ownerDocument\); \};/);
  assert.match(EXTRAS, /const area = el\('textarea', 'cl-input cl-feedback-text'\);[\s\S]{0,600}?area\.addEventListener\('keydown', \(e\) => \{\n\s*if \(altEnterIn\(e, area\)\) return;\n\s*if \(e\.key === 'Enter' && \(e\.ctrlKey \|\| e\.metaKey\)/,
    'Report a problem: before its Ctrl+Enter sends');
  assert.match(EXTRAS, /const area = el\('textarea', 'cl-input cl-memory-text'\);[\s\S]{0,700}?area\.addEventListener\('keydown', \(e\) => \{ altEnterIn\(e, area\); \}\);\n\s*out\.push\(area\);/, 'a memory being edited');
  assert.match(EXTRAS, /const input = el\(multi \? 'textarea' : 'input', `cl-input cl-hook-input\$\{multi \? ' multi' : ''\}`\);[\s\S]{0,700}?if \(multi\) input\.addEventListener\('keydown', \(e\) => \{ altEnterIn\(e, input\); \}\);/,
    'a hook\'s or an MCP server\'s field of several lines, and only those');
  assert.match(EXTRAS, /const keyed = \(input, multi\) => \{\n\s*input\.addEventListener\('keydown', \(e\) => \{\n\s*if \(multi && altEnterIn\(e, input\)\) return;\n\s*if \(e\.key !== 'Enter'/, 'a custom style\'s instructions, before its Ctrl+Enter goes on');
  assert.match(EXTRAS, /keyed\(area, true\)/);
  const extras = require('../../media/claude-extras.js');
  assert.ok(extras, 'the file still loads where the tests require it');
});

/* ---------- the page's keys ---------- */

test('the page keeps a taken Ctrl+J or Ctrl+O from VS Code after its own listener takes them, and a Mac\'s Ctrl+F and Ctrl+P but on a Codex page', () => {
  const own = PAGE.indexOf("  document.addEventListener('keydown', (e) => {\n    if (e.defaultPrevented || e.isComposing) return;\n    if (e.key === 'Escape' && !e.ctrlKey && !e.metaKey) {");
  const kept = PAGE.indexOf("  document.addEventListener('keydown', (e) => { if (EK.takenStaysHere(e, MAC_PAGE, chordSecond)) e.stopPropagation(); });");
  const field = PAGE.indexOf("  if (LOOK === 'panel') document.addEventListener('keydown', (e) => { if (EK.macFieldKey(e, MAC_PAGE, document.activeElement)) e.stopPropagation(); });");
  const thoughts = PAGE.indexOf('const thoughtsAnywhere = LOOK === \'panel\';');
  assert.ok(own > 0 && thoughts > own, 'Ctrl+O is taken in the page\'s own listener');
  assert.ok(kept > thoughts, 'which comes first, so that the one keeping it from VS Code sees it taken');
  assert.ok(field > kept);
  assert.match(PAGE, /\n\s*const MAC_PAGE = \/Mac\/\.test\(navigator\.platform \|\| ''\);\n\s*document\.addEventListener\('keydown', \(e\) => \{ if \(EK\.takenStaysHere/);
  /* Both bubble from the box to the document, as the panel's do, after the boxes' own listeners. */
  assert.ok(!PAGE.slice(kept, field + 200).includes('}, true);'));
});

/* The home page's script, from the page drawn by emptyPage, run on `box`; Codex's home page with `codex`, on a Mac with `mac`. */
function home({ codex = false, mac = false } = {}) {
  const html = sidebar.emptyPage('n', null, 1);
  const at = html.indexOf('let boxKeys = ');
  const end = html.indexOf("\nconst recent = document.getElementById('recent')", at);
  assert.ok(at > 0 && end > at, 'the home page\'s box keys');
  const d = page();
  if (codex) { d.body.dataset.agent = 'Codex'; d.body.dataset.look = 'codex'; }
  const box = typed(new El(d, 'textarea'), 'one two');
  const win = { listeners: [], addEventListener(type, fn) { this.listeners.push({ type, fn }); } };
  new Function('window', 'document', 'box', 'C', 'EK', 'MAC', 'CX', 'go', html.slice(at, end))(win, d, box, C, EK, mac, { menuOpen: () => false }, () => {});
  /* A key in the box, as it bubbles: the box's listener, then the document's. */
  const press = (e) => { box.fire('keydown', e); for (const l of d.listeners) if (l.type === 'keydown') l.fn(e); return e; };
  return { box, d, press };
}

test('the home page keeps a Mac\'s Ctrl+F and Ctrl+P in its box from VS Code, but Codex\'s home page', () => {
  const h = home({ mac: true });
  assert.equal(h.press(ctrl('f')).stopped, true);
  assert.equal(h.press(ctrl('p')).stopped, true);
  assert.equal(h.press(ctrl('y')).stopped, false);
  assert.equal(home({ mac: true, codex: true }).press(ctrl('f')).stopped, false, 'Codex\'s leaves them to VS Code');
  assert.equal(home({ mac: false }).press(ctrl('f')).stopped, false, 'off a Mac they are VS Code\'s Find and Print');
});

test('the plan\'s tab loads the keys\' file before its comments\' file', () => {
  const html = read('src', 'host', 'plan-preview.js');
  const keys = html.indexOf("<script src=\"${media('enter-keys.js')}\"></script>");
  const notes = html.indexOf("<script src=\"${media('plan-notes.js')}\"></script>");
  assert.ok(keys > 0 && notes > keys);
});
