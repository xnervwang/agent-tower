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
  /* The body's classes, and the observers of their changes, which classes() calls as the browser would. */
  const observers = [];
  const bodyClasses = new Set();
  doc.body = { classList: { contains: (c) => bodyClasses.has(c) } };
  const classes = (list) => { bodyClasses.clear(); for (const c of list) bodyClasses.add(c); for (const fn of observers) fn(); };
  function Observer(fn) { this.observe = (target, o) => { if (target === doc.body && o.attributeFilter.includes('class')) observers.push(fn); }; }
  doc.defaultView = { addEventListener: on(listeners.win), MutationObserver: Observer };
  const el = (tag, o = {}) => {
    const attrs = {};
    const x = { tagName: tag, type: o.type, disabled: !!o.disabled, isContentEditable: !!o.editable, parentElement: o.parent || null, ownerDocument: doc, isConnected: true,
      selected: 0, setAttribute: (k, v) => { attrs[k] = String(v); }, getAttribute: (k) => (k in attrs ? attrs[k] : null),
      focus() { doc.activeElement = x; }, select() { x.selected += 1; } };
    return x;
  };
  const fire = (where, type, target, init = {}) => {
    const e = { type, target, defaultPrevented: false, stopped: false, ...init,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; } };
    for (const fn of listeners[where][type] || []) { fn(e); if (e.stopped) break; }
    return e;
  };
  return { doc, el, fire, selection, classes };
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

test('a box keeps its editing open through the blur its own menu gives it, until the menu closes or the page has the keyboard back', () => {
  const { doc, el, fire, classes } = page();
  K.install(doc, { mac: false });
  const name = el('SPAN', { editable: true });
  const other = el('SPAN', { editable: true });
  fire('doc', 'contextmenu', name);
  assert.equal(K.menuHolds(name), true, 'from the right click on it');
  assert.equal(K.menuHolds(other), false, 'another box');
  classes(['vscode-dark']);
  assert.equal(K.menuHolds(name), true, 'another class of the body changing is not the menu closing');
  classes(['vscode-dark', K.MENU_OPEN]);
  doc.focused = false;
  assert.equal(K.menuHolds(name), true, 'while VS Code\'s menu is open, with the keyboard away from the page');
  classes(['vscode-dark']);
  assert.equal(K.menuHolds(name), false, 'over once the menu closes');
  fire('doc', 'contextmenu', name);
  fire('win', 'focus', null);
  assert.equal(K.menuHolds(name), false, 'over once the window gives the page the keyboard back');
  fire('doc', 'contextmenu', name);
  fire('doc', 'keydown', name, letter('b'));
  assert.equal(K.menuHolds(name), false, 'over at the next key');
  fire('doc', 'contextmenu', name);
  fire('doc', 'pointerdown', name);
  assert.equal(K.menuHolds(name), false, 'over at the next press');
  fire('doc', 'contextmenu', el('DIV'));
  assert.equal(K.menuHolds(name), false, 'a right click outside a box');
  assert.equal(K.menuHolds(el('SPAN', { editable: true })), false);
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
