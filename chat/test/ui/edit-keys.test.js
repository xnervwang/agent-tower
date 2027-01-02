// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The editing keys and the right-click menu of the boxes on Agent Tower's pages (media/edit-keys.js), and the extension
 * side that carries the menu's Undo, Redo and Select All back to the page (src/edit-menu.js): the keys each system's
 * VS Code binds, Cmd on macOS and Ctrl on Linux and Windows; install() taking Select All, Undo and Redo in any box and
 * leaving Cut, Copy and Paste to VS Code; the box named in the menu's context; the item picked carried out in the box
 * the menu opened on. The window step field-edit-keys presses the same keys in the boxes of three kinds of webview.
 * Then, on a page with the browser's one history of edits for all its boxes (historyPage), Undo and Redo act in the box
 * that has the focus alone: nothing in a box just opened, its own edits and no further in one edited, none of the last
 * time it was open in a box that opens again as the same element, and the browser's own Undo from a key refused when
 * it would edit another box.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const K = require('../../media/edit-keys.js');
const C = require('../../media/composer.js');
const editMenu = require('../../../src/edit-menu.js');

const key = (o) => ({ key: 'a', keyCode: 65, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, isComposing: false, ...o });
const letter = (l, o) => key({ key: l, keyCode: l.toUpperCase().charCodeAt(0), ...o });
/* The six editing keys of each system, as the task of each names them, with what each is. */
const SYSTEMS = {
  darwin: { mac: true, keys: [['Cmd+A', letter('a', { metaKey: true }), 'selectAll'], ['Cmd+Z', letter('z', { metaKey: true }), 'undo'],
    ['Cmd+Shift+Z', letter('Z', { metaKey: true, shiftKey: true, keyCode: 90 }), 'redo'], ['Cmd+X', letter('x', { metaKey: true }), 'cut'],
    ['Cmd+C', letter('c', { metaKey: true }), 'copy'], ['Cmd+V', letter('v', { metaKey: true }), 'paste']] },
  linux: { mac: false, keys: [['Ctrl+A', letter('a', { ctrlKey: true }), 'selectAll'], ['Ctrl+Z', letter('z', { ctrlKey: true }), 'undo'],
    ['Ctrl+Y', letter('y', { ctrlKey: true }), 'redo'], ['Ctrl+Shift+Z', letter('Z', { ctrlKey: true, shiftKey: true, keyCode: 90 }), 'redo'],
    ['Ctrl+X', letter('x', { ctrlKey: true }), 'cut'], ['Ctrl+C', letter('c', { ctrlKey: true }), 'copy'], ['Ctrl+V', letter('v', { ctrlKey: true }), 'paste']] },
};
SYSTEMS.win32 = SYSTEMS.linux;

test('each system\'s six editing keys are what VS Code binds them to, and a box that keeps its keys lets each go on', () => {
  for (const [system, { mac, keys }] of Object.entries(SYSTEMS)) {
    for (const [name, e, action] of keys) {
      assert.equal(K.editKey(e, mac, false), action, `${system}: ${name}`);
      assert.equal(K.goesOn(e, mac, false), true, `${system}: ${name} goes on`);
    }
  }
});

test('the other system\'s keys, other modifiers and keys typed while an input method composes are no editing keys', () => {
  const none = [
    ['Ctrl+A on a Mac, the start of the line', letter('a', { ctrlKey: true }), true],
    ['Ctrl+Z on a Mac', letter('z', { ctrlKey: true }), true],
    ['Cmd+C off a Mac', letter('c', { metaKey: true }), false],
    ['Cmd+Y on a Mac but on a Codex page', letter('y', { metaKey: true }), true],
    ['Ctrl+Shift+Y', letter('Y', { ctrlKey: true, shiftKey: true, keyCode: 89 }), false],
    ['Ctrl+Shift+V, which pastes without its style off a Mac', letter('V', { ctrlKey: true, shiftKey: true, keyCode: 86 }), false],
    ['Ctrl+Shift+A', letter('A', { ctrlKey: true, shiftKey: true, keyCode: 65 }), false],
    ['Ctrl+Alt+Z', letter('z', { ctrlKey: true, altKey: true }), false],
    ['Ctrl and Cmd with C', letter('c', { ctrlKey: true, metaKey: true }), false],
    ['Ctrl+C while an input method composes', letter('c', { ctrlKey: true, isComposing: true }), false],
    ['Ctrl+Z with key code 229', letter('z', { ctrlKey: true, keyCode: 229 }), false],
    ['a plain a', letter('a'), false],
    ['Ctrl+B', letter('b', { ctrlKey: true }), false],
  ];
  for (const [name, e, mac] of none) {
    assert.equal(K.editKey(e, mac, false), '', name);
    assert.equal(K.goesOn(e, mac, false), false, `${name} stays with the box`);
  }
  assert.equal(K.editKey(null, false), '');
  assert.equal(K.editKey(letter('y', { metaKey: true }), true, true), 'redo', 'Cmd+Y redoes on a Codex page on a Mac, as Codex\'s composer does');
  assert.equal(K.editKey(key({ key: 'z', keyCode: 0, ctrlKey: true }), false), 'undo', 'by the key when no key code comes');
  assert.equal(K.editKey(key({ key: 'я', keyCode: 90, ctrlKey: true }), false), 'undo', 'by the key code on a layout with no Latin letters');
});

test('the message box reads Select All and Undo and Redo as every box does: composer.js gives the same answers', () => {
  for (const { mac, keys } of Object.values(SYSTEMS)) {
    for (const [, e] of keys) {
      assert.equal(C.selectAllKey(e, mac), K.selectAllKey(e, mac));
      for (const codex of [false, true]) assert.equal(C.historyKey(e, mac, codex), K.historyKey(e, mac, codex));
    }
  }
});

/* A minimal DOM: elements with their tag, type, attributes, focus and selection; a document and its window that keep
   their listeners and hand an event to them in the order added, stopping at stopPropagation. */
function page() {
  const listeners = { doc: {}, win: {} };
  const on = (m) => (type, fn) => { (m[type] = m[type] || []).push(fn); };
  const selection = { chosen: null, selectAllChildren(el) { this.chosen = el; } };
  const doc = {
    activeElement: null, focused: true, commands: [],
    addEventListener: on(listeners.doc), hasFocus() { return this.focused; }, getSelection: () => selection,
    execCommand(c) { this.commands.push(c); return true; },
  };
  doc.defaultView = { addEventListener: on(listeners.win) };
  const el = (tag, o = {}) => {
    const attrs = {};
    const x = { tagName: tag, type: o.type, disabled: !!o.disabled, isContentEditable: !!o.editable, parentElement: o.parent || null, ownerDocument: doc, isConnected: true,
      selected: 0, setAttribute: (k, v) => { attrs[k] = String(v); }, getAttribute: (k) => (k in attrs ? attrs[k] : null), contains: (t) => t === x,
      focus() { doc.activeElement = x; }, select() { x.selected += 1; } };
    return x;
  };
  const fire = (where, type, target, init = {}) => {
    const e = { type, target, defaultPrevented: false, stopped: false, ...init,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; } };
    for (const fn of listeners[where][type] || []) { fn(e); if (e.stopped) break; }
    return e;
  };
  return { doc, el, fire, selection };
}

test('the boxes: inputs that take text, textareas, and text edited in place, by its outermost element edited in place', () => {
  const { el } = page();
  for (const type of ['text', 'search', 'url', 'email', 'password', 'number', undefined]) assert.ok(K.fieldOf(el('INPUT', { type })), String(type));
  for (const type of ['checkbox', 'radio', 'button', 'file', 'range']) assert.equal(K.fieldOf(el('INPUT', { type })), null, type);
  assert.equal(K.fieldOf(el('INPUT', { type: 'text', disabled: true })), null, 'a disabled input');
  assert.ok(K.fieldOf(el('TEXTAREA')));
  const name = el('SPAN', { editable: true, parent: el('DIV') });
  const inner = el('B', { editable: true, parent: name });
  assert.equal(K.fieldOf(inner), name, 'a word inside a name edited in place is in that name');
  assert.equal(K.fieldOf(el('DIV')), null);
  assert.equal(K.fieldOf(null), null);
});

test('install(): Select All selects the box\'s words only and Undo and Redo go through the browser, and none goes on to VS Code', () => {
  for (const [system, { mac, keys }] of Object.entries(SYSTEMS)) {
    const { doc, el, fire, selection } = page();
    assert.equal(K.install(doc, { mac }), true);
    assert.equal(K.install(doc, { mac }), false, 'once a page');
    const input = el('INPUT', { type: 'text' });
    const name = el('SPAN', { editable: true });
    for (const [label, e, action] of keys) {
      for (const box of [input, name]) {
        doc.commands = [];
        selection.chosen = null;
        const before = input.selected;
        const ev = fire('doc', 'keydown', box, e);
        const taken = ['selectAll', 'undo', 'redo'].includes(action);
        assert.equal(ev.defaultPrevented && ev.stopped, taken, `${system} ${label}: ${taken ? 'taken on the page' : 'left to VS Code'}`);
        if (action === 'selectAll') assert.ok(box === input ? input.selected === before + 1 : selection.chosen === name, `${system} ${label}: the box's words selected`);
        assert.deepEqual(doc.commands, action === 'undo' || action === 'redo' ? [action] : [], `${system} ${label}: the browser's editing`);
      }
    }
  }
});

test('install() leaves alone a key a box took itself, and keys outside a box', () => {
  const { doc, el, fire } = page();
  K.install(doc, { mac: false });
  const z = letter('z', { ctrlKey: true });
  const taken = fire('doc', 'keydown', el('TEXTAREA'), { ...z, defaultPrevented: true });
  assert.equal(taken.stopped, false);
  assert.deepEqual(doc.commands, []);
  const out = fire('doc', 'keydown', el('DIV'), z);
  assert.equal(out.defaultPrevented || out.stopped, false, 'Undo outside a box is VS Code\'s');
  const check = fire('doc', 'keydown', el('INPUT', { type: 'checkbox' }), letter('a', { ctrlKey: true }));
  assert.equal(check.defaultPrevented, false);
});

test('the right-click menu: a box is named in its context with VS Code\'s Cut, Copy and Paste kept, and the extension side is told', () => {
  const { doc, el, fire } = page();
  const told = [];
  K.install(doc, { mac: false, post: (m) => told.push(m) });
  const name = el('SPAN', { editable: true });
  const e = fire('doc', 'contextmenu', name);
  assert.equal(e.defaultPrevented, false, 'VS Code draws the menu');
  assert.deepEqual(JSON.parse(name.getAttribute('data-vscode-context')), { [K.MENU_KEY]: true, preventDefaultContextMenuItems: false });
  assert.deepEqual(told, [{ type: K.MENU_MESSAGE }]);
  const row = el('DIV');
  fire('doc', 'contextmenu', row, { defaultPrevented: true });
  assert.equal(row.getAttribute('data-vscode-context'), null, 'a menu the page draws itself is left as it is');
  assert.equal(told.length, 1);
});

test('an item picked from the menu is carried out in the box it opened on, through the page\'s own way first', () => {
  const { doc, el, fire, selection } = page();
  const own = [];
  const box = el('TEXTAREA');
  const other = el('INPUT', { type: 'text' });
  K.install(doc, { mac: true, own: (field, action) => { own.push([field === box, action]); return field === box && action === 'undo'; } });
  fire('doc', 'contextmenu', other);
  fire('win', 'message', null, { data: { type: K.COMMAND_MESSAGE, command: 'redo' } });
  assert.deepEqual(doc.commands, ['redo'], 'Redo in the box the menu opened on');
  assert.equal(doc.activeElement, other, 'with the box given the keyboard back');
  fire('win', 'message', null, { data: { type: K.COMMAND_MESSAGE, command: 'selectAll' } });
  assert.equal(other.selected, 1);
  fire('doc', 'contextmenu', box);
  fire('win', 'message', null, { data: { type: K.COMMAND_MESSAGE, command: 'undo' } });
  assert.deepEqual(doc.commands, ['redo'], 'the page\'s own Undo took it');
  assert.deepEqual(own.at(-1), [true, 'undo']);
  fire('win', 'message', null, { data: { type: K.COMMAND_MESSAGE, command: 'cut' } });
  fire('win', 'message', null, { data: { type: 'other', command: 'undo' } });
  assert.deepEqual(doc.commands, ['redo'], 'Cut is VS Code\'s, and other messages are not the menu\'s');
  assert.equal(selection.chosen, null);
});

test('a box keeps its editing open through the blurs its own menu gives it, until the page takes a key or a press, and has the keyboard back with the page', () => {
  const { doc, el, fire } = page();
  K.install(doc, { mac: false });
  const name = el('SPAN', { editable: true });
  const other = el('SPAN', { editable: true });
  name.focus();
  fire('doc', 'contextmenu', name);
  assert.equal(K.menuHolds(name), true, 'from the right click on it');
  assert.equal(K.menuHolds(other), false, 'another box');
  doc.activeElement = null;
  doc.focused = false;
  assert.equal(K.menuHolds(name), true, 'while VS Code\'s menu has the keyboard');
  fire('win', 'focus', null);
  assert.equal(doc.activeElement, name, 'the page has the keyboard back: the box has it');
  assert.equal(K.menuHolds(name), true, 'and it still holds, as VS Code can take the keyboard once more after an item');
  doc.activeElement = null;
  fire('win', 'focus', null);
  assert.equal(doc.activeElement, name, 'the box has it back again');
  fire('doc', 'keydown', name, letter('b'));
  assert.equal(K.menuHolds(name), false, 'over at the next key');
  fire('doc', 'contextmenu', name);
  doc.activeElement = null;
  const row = el('DIV');
  fire('doc', 'pointerdown', row);
  assert.equal(K.menuHolds(name), false, 'over at a press elsewhere on the page');
  assert.equal(doc.activeElement, name, 'which gives the box the keyboard first, for the press to take it away as a press does');
  fire('doc', 'contextmenu', name);
  doc.activeElement = row;
  fire('doc', 'pointerdown', name);
  assert.equal(K.menuHolds(name), false, 'over at a press in the box');
  assert.equal(doc.activeElement, row, 'which the press gives the keyboard itself');
  doc.activeElement = null;
  fire('win', 'focus', null);
  assert.equal(doc.activeElement, null, 'with nothing held, the page\'s keyboard is left to the page');
  fire('doc', 'contextmenu', el('DIV'));
  assert.equal(K.menuHolds(name), false, 'a right click outside a box');
  assert.equal(K.menuHolds(null), false);
});

test('the extension side sends the item picked to the webview whose box opened its menu last, and to no other', async () => {
  const webview = (name) => {
    const heard = [];
    const sent = [];
    return { name, sent, onDidReceiveMessage: (fn) => { heard.push(fn); return { dispose() { heard.length = 0; } }; }, tell: (m) => heard.forEach((fn) => fn(m)),
      postMessage: async (m) => { sent.push(m); return true; } };
  };
  editMenu.reset();
  const a = webview('a');
  const b = webview('b');
  const da = editMenu.watch(a);
  editMenu.watch(b);
  assert.equal(await editMenu.run('editUndo'), false, 'no box has opened its menu');
  a.tell({ type: 'other' });
  assert.equal(await editMenu.run('editUndo'), false);
  a.tell({ type: editMenu.MENU_MESSAGE });
  assert.equal(await editMenu.run('editUndo'), true);
  b.tell({ type: editMenu.MENU_MESSAGE });
  assert.equal(await editMenu.run('editSelectAll'), true);
  assert.equal(await editMenu.run('editRedo'), true);
  assert.deepEqual(a.sent, [{ type: editMenu.COMMAND_MESSAGE, command: 'undo' }]);
  assert.deepEqual(b.sent, [{ type: editMenu.COMMAND_MESSAGE, command: 'selectAll' }, { type: editMenu.COMMAND_MESSAGE, command: 'redo' }]);
  assert.equal(await editMenu.run('editCut'), false, 'Cut, Copy and Paste are VS Code\'s');
  a.tell({ type: editMenu.MENU_MESSAGE });
  da.dispose();
  assert.equal(await editMenu.run('editUndo'), false, 'a webview gone is forgotten');
  assert.equal(editMenu.MENU_MESSAGE, K.MENU_MESSAGE);
  assert.equal(editMenu.COMMAND_MESSAGE, K.COMMAND_MESSAGE);
  assert.deepEqual(Object.values(editMenu.COMMANDS).sort(), [...K.ACTIONS].sort());
  editMenu.reset();
});

/*
 * A page with the browser's one history of edits for the whole page, as Chromium keeps it (seen in a headless
 * Chromium): an edit of a box is a step; Undo takes back the page's last step wherever it was and Redo does it again,
 * the box of the step taking the focus (a blur and a focus) and then hearing an input event of its kind. A step of a box
 * that is read-only (an input or a textarea by readOnly, text edited in place by contenteditable="false") still moves
 * between Undo and Redo and its box still hears the input event, but its words and the focus stay as they are. The
 * steps of a box taken out of the page go with it. Events go to the window's capturing listeners, the document's,
 * the target's own, then the document's and the window's others, stopping at stopPropagation and
 * stopImmediatePropagation; the browser's own Undo and Redo from a key ask first with a beforeinput event at the step's
 * box (ask).
 */
function historyPage() {
  const L = { win: { cap: {}, bub: {} }, doc: { cap: {}, bub: {} } };
  const add = (m) => (type, fn, capture) => { const o = capture ? m.cap : m.bub; (o[type] = o[type] || []).push(fn); };
  const drop = (m) => (type, fn, capture) => { const o = capture ? m.cap : m.bub; o[type] = (o[type] || []).filter((f) => f !== fn); };
  const steps = [];
  const redone = [];
  const heard = [];
  const doc = {
    activeElement: null,
    addEventListener: add(L.doc), removeEventListener: drop(L.doc),
    queryCommandEnabled: (c) => (c === 'undo' ? steps.length > 0 : c === 'redo' ? redone.length > 0 : false),
    getSelection: () => null,
    execCommand(c) { return c === 'undo' ? step(steps, redone, 'historyUndo', 'before') : c === 'redo' ? step(redone, steps, 'historyRedo', 'after') : false; },
  };
  const win = { addEventListener: add(L.win), removeEventListener: drop(L.win) };
  doc.defaultView = win;
  function fire(target, type, init = {}) {
    const e = { type, target, defaultPrevented: false, stopped: false, gone: false, ...init,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, stopImmediatePropagation() { this.stopped = true; this.gone = true; } };
    const runAll = (fns) => { for (const fn of [...(fns || [])]) { if (e.gone) return; fn(e); } };
    for (const fns of [L.win.cap[type], L.doc.cap[type], target && target.own[type], L.doc.bub[type], L.win.bub[type]]) { runAll(fns); if (e.stopped) break; }
    if (target && !e.stopped) heard.push(`${type} ${target.id}${e.inputType ? ` ${e.inputType}` : ''}`);
    return e;
  }
  const editable = (el) => (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' ? !el.readOnly : el.getAttribute('contenteditable') !== 'false');
  function focusOn(el) {
    if (doc.activeElement === el) return;
    const was = doc.activeElement;
    doc.activeElement = el;
    if (was) fire(was, 'blur');
    fire(el, 'focus');
  }
  function step(from, to, inputType, side) {
    const s = from.pop();
    if (!s) return false;
    if (editable(s.el)) { s.el.words = s[side]; focusOn(s.el); }
    fire(s.el, 'input', { inputType });
    to.push(s);
    return true;
  }
  /* The element the boxes are in: a box put back in it is in the page again. */
  const holder = { insertBefore(el) { el.isConnected = true; el.parentNode = holder; } };
  function box(id, tag, words = '') {
    const attrs = tag === 'SPAN' ? { contenteditable: 'plaintext-only' } : {};
    const x = { id, tagName: tag, type: tag === 'INPUT' ? 'text' : undefined, readOnly: false, disabled: false, isConnected: true, parentElement: null, ownerDocument: doc,
      parentNode: holder, nextSibling: null, remove() { remove(x); x.parentNode = null; },
      own: {}, words, selectionStart: 0, selectionEnd: 0, selectionDirection: 'none',
      get value() { return this.words; }, get textContent() { return this.words; },
      get isContentEditable() { return tag === 'SPAN' && attrs.contenteditable !== 'false'; },
      hasAttribute: (k) => k in attrs, getAttribute: (k) => (k in attrs ? attrs[k] : null), setAttribute: (k, v) => { attrs[k] = String(v); },
      addEventListener(type, fn) { (x.own[type] = x.own[type] || []).push(fn); },
      contains: (t) => t === x, focus() { focusOn(x); }, setSelectionRange(a, b, d) { x.selectionStart = a; x.selectionEnd = b; x.selectionDirection = d; } };
    return x;
  }
  /* Words typed in box `el`: a step of the page's history, which takes the Redo steps away. */
  function type(el, words) {
    focusOn(el);
    steps.push({ el, before: el.words, after: words });
    redone.length = 0;
    el.words = words;
    fire(el, 'input', { inputType: 'insertText' });
  }
  /* Box `el` taken out of the page, and its steps with it. */
  function remove(el) {
    el.isConnected = false;
    for (const list of [steps, redone]) for (let i = list.length - 1; i >= 0; i--) if (list[i].el === el) list.splice(i, 1);
    if (doc.activeElement === el) doc.activeElement = null;
  }
  /* The browser's own Undo or Redo from a key: asked first, at the box of the step it would take. */
  function ask(command) {
    const s = (command === 'undo' ? steps : redone).at(-1);
    if (!s) return false;
    const e = fire(s.el, 'beforeinput', { inputType: command === 'undo' ? 'historyUndo' : 'historyRedo', cancelable: true });
    return e.defaultPrevented ? false : doc.execCommand(command);
  }
  return { doc, win, fire, box, type, remove, ask, heard, steps, redone };
}

/* A page of three boxes, the message box with words typed in it. */
function pageWithMessage() {
  const p = historyPage();
  K.install(p.doc, { mac: false });
  const message = p.box('message', 'TEXTAREA');
  const find = p.box('find', 'INPUT');
  p.type(message, 'a draft');
  return { ...p, message, find };
}

test('Undo and Redo in a box just opened, with no edit of its own, change nothing: not the message box\'s words, not the focus', () => {
  for (const how of ['the key', 'the menu']) {
    const p = pageWithMessage();
    const title = p.box('title', 'INPUT', 'Untitled');
    let closed = 0;
    title.addEventListener('blur', () => { closed += 1; });
    title.focus();
    title.setSelectionRange(0, 8, 'forward');
    p.heard.length = 0;
    for (const [command, combo] of [['undo', letter('z', { ctrlKey: true })], ['redo', letter('y', { ctrlKey: true })], ['undo', letter('z', { ctrlKey: true })]]) {
      if (how === 'the key') p.fire(title, 'keydown', combo);
      else {
        p.fire(title, 'contextmenu');
        p.fire(null, 'message', { data: { type: K.COMMAND_MESSAGE, command } });
      }
      assert.equal(p.message.value, 'a draft', `${how}, ${command}: the message box keeps its words`);
      assert.equal(p.doc.activeElement, title, `${how}, ${command}: the focus stays in the box`);
      assert.equal(closed, 0, `${how}, ${command}: the box has no blur, so it stays open`);
      assert.deepEqual([title.selectionStart, title.selectionEnd], [0, 8], `${how}, ${command}: its selection is as it was`);
    }
    assert.deepEqual(p.heard.filter((x) => !/^(keydown|contextmenu|message)/.test(x)), [], `${how}: the page hears nothing of the message box's step`);
    assert.equal(p.steps.length, 1, `${how}: the message box's step is still in the page's history`);
    assert.equal(p.redone.length, 0, `${how}: and none is left for Redo`);
    p.message.focus();
    assert.equal(K.history(p.message, 'undo', p.doc), true, 'the message box\'s own Undo takes its words back');
    assert.equal(p.message.value, '');
  }
});

test('Undo and Redo in a box take back and do again its own edits, and stop there', () => {
  const p = pageWithMessage();
  const title = p.box('title', 'INPUT', 'Untitled');
  title.focus();
  p.type(title, 'renamed');
  assert.equal(K.history(title, 'undo', p.doc), true);
  assert.equal(title.value, 'Untitled');
  assert.equal(K.history(title, 'undo', p.doc), false, 'nothing of its own is left to take back');
  assert.equal(p.message.value, 'a draft');
  assert.equal(p.doc.activeElement, title);
  assert.equal(K.history(title, 'redo', p.doc), true);
  assert.equal(title.value, 'renamed');
  assert.equal(K.history(title, 'redo', p.doc), false);
  assert.equal(K.history(title, 'undo', p.doc), true, 'its own step is there to take back again');
  p.remove(title);
  p.message.focus();
  assert.equal(K.history(p.message, 'redo', p.doc), false, 'a box taken out of the page leaves no step to do again');
  assert.equal(K.history(p.message, 'undo', p.doc), true);
  assert.equal(p.message.value, '');
});

test('the message box\'s Undo takes back nothing of another box, and that box\'s words and steps stay as they were', () => {
  const p = pageWithMessage();
  p.type(p.find, 'needle');
  p.message.focus();
  p.heard.length = 0;
  assert.equal(K.history(p.message, 'undo', p.doc), false);
  assert.equal(p.find.value, 'needle');
  assert.equal(p.message.value, 'a draft');
  assert.equal(p.doc.activeElement, p.message);
  assert.deepEqual(p.heard, []);
  p.find.focus();
  assert.equal(K.history(p.find, 'undo', p.doc), true, 'the other box takes its own step back itself');
  assert.equal(p.find.value, '');
});

test('text edited in place is read-only while another box takes a step, and editable again after', () => {
  const p = historyPage();
  K.install(p.doc, { mac: false });
  const name = p.box('name', 'SPAN', 'alpha beta');
  const search = p.box('search', 'INPUT');
  p.type(name, 'renamed');
  search.focus();
  assert.equal(K.history(search, 'undo', p.doc), false);
  assert.equal(name.textContent, 'renamed');
  assert.equal(name.getAttribute('contenteditable'), 'plaintext-only');
  assert.equal(search.readOnly, false);
  name.focus();
  assert.equal(K.history(name, 'undo', p.doc), true);
  assert.equal(name.textContent, 'alpha beta');
});

test('a box that opens again as the same element takes back only what is typed from then on (fresh)', () => {
  const p = pageWithMessage();
  p.type(p.find, 'needle');
  p.message.focus();
  assert.equal(K.fresh(p.find), true, 'the Find bar opened again');
  p.find.focus();
  assert.equal(K.history(p.find, 'undo', p.doc), false, 'nothing of the last time it was open is taken back');
  assert.equal(p.find.value, 'needle');
  p.type(p.find, 'needles');
  assert.equal(K.history(p.find, 'undo', p.doc), true, 'what is typed now is');
  assert.equal(p.find.value, 'needle');
  assert.equal(K.history(p.find, 'undo', p.doc), false);
  assert.equal(K.fresh(p.find), false, 'not while it has the focus');
  p.message.focus();
  assert.equal(K.history(p.message, 'undo', p.doc), true, 'the message box keeps its own steps');
  assert.equal(p.message.value, '');
  assert.equal(K.fresh(null), false);
});

test('the browser\'s own Undo and Redo from a key edit the box that has the focus or none', () => {
  const p = pageWithMessage();
  const sketch = p.box('sketch', 'TEXTAREA');
  sketch.focus();
  assert.equal(p.ask('undo'), false, 'refused: the step is the message box\'s');
  assert.equal(p.message.value, 'a draft');
  assert.equal(p.doc.activeElement, sketch);
  p.type(sketch, 'words');
  assert.equal(p.ask('undo'), true, 'the box\'s own step');
  assert.equal(sketch.value, '');
  assert.equal(p.ask('undo'), false);
  assert.equal(p.ask('redo'), true);
  assert.equal(sketch.value, 'words');
  p.remove(sketch);
  p.doc.activeElement = null;
  assert.equal(p.ask('undo'), true, 'with no box focused, as the browser does');
  assert.equal(p.message.value, '');
});
