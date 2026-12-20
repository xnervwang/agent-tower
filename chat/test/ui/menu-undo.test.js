// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Undo and Redo from VS Code's Edit menu and the Command Palette while a chat tab is in front (src/host/menu-undo.js,
 * media/edit-history.js). VS Code gives the undo and redo commands to the active custom editor's own history ahead of
 * the focused webview, and a chat tab's history holds nothing; so while one is in front the extension's own commands
 * undo and redo go first, pass the command to the pages shown, and run VS Code's own command too (default:undo,
 * default:redo). The command is carried out by the page that has the focus, or gets it as the menu or the palette
 * closes, as VS Code does in a webview with the focus; when the focus stays in the VS Code frame around the page, the
 * page does nothing. The chat tab stays a read-only custom editor, which VS Code never shows with unsaved changes.
 * The window step menu-undo runs Undo and Redo from the Command Palette and the Edit menu on a Claude Code, a Codex and
 * an OpenCode page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MU = require('../../src/host/menu-undo.js');
const EH = require('../../media/edit-history.js');
const pageFiles = require('../../src/ui/page-files.js');
const VIEW = 'agentTower.chat.chat';

/* A stand-in for the parts of the vscode module menu-undo.js uses: the tab in front, and the command registry, in
   which the command registered last runs, as in VS Code. */
function fakeVscode({ refuse = false } = {}) {
  class TabInputCustom { constructor(viewType) { this.viewType = viewType; } }
  class TabInputText {}
  const emitter = () => {
    const fns = new Set();
    return { event: (fn) => { fns.add(fn); return { dispose: () => fns.delete(fn) }; }, fire: () => { for (const f of [...fns]) f({}); }, size: () => fns.size };
  };
  const tabs = emitter();
  const groups = emitter();
  const registry = new Map();
  const executed = [];
  const vscode = {
    TabInputCustom,
    TabInputText,
    window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: tabs.event, onDidChangeTabGroups: groups.event } },
    commands: {
      registerCommand(id, fn) {
        if (refuse) throw new Error(`command '${id}' already exists`);
        const list = registry.get(id) || [];
        registry.set(id, list);
        list.unshift(fn);
        return { dispose: () => { const i = list.indexOf(fn); if (i >= 0) list.splice(i, 1); } };
      },
      executeCommand(id, ...args) { executed.push([id, ...args]); return Promise.resolve(`VS Code's ${id}`); },
    },
  };
  const front = (input, viaGroups = false) => { vscode.window.tabGroups.activeTabGroup.activeTab = input ? { input } : null; (viaGroups ? groups : tabs).fire(); };
  const ours = (id) => (registry.get(id) || [])[0];
  return { vscode, front, ours, executed, tabs, groups, chat: () => new TabInputCustom(VIEW), other: () => new TabInputCustom('some.otherEditor'), text: () => new TabInputText() };
}

/* A chat page as menu-undo.js sees it: the messages posted to it. */
function fakePage({ visible = true } = {}) {
  const posted = [];
  return { posted, panel: { visible }, post: (m) => posted.push(m) };
}

test('while a chat tab is in front, undo and redo are the extension\'s own; with anything else in front they are VS Code\'s', () => {
  const f = fakeVscode();
  const mu = MU.create({ vscode: f.vscode, viewType: VIEW });
  assert.equal(f.ours('undo'), undefined, 'nothing in front');
  assert.equal(mu.front(), false);
  f.front(f.chat());
  assert.equal(typeof f.ours('undo'), 'function');
  assert.equal(typeof f.ours('redo'), 'function');
  assert.equal(mu.front(), true);
  f.front(f.chat());
  f.front(f.text());
  assert.equal(f.ours('undo'), undefined, 'a text editor in front');
  assert.equal(f.ours('redo'), undefined);
  f.front(f.other());
  assert.equal(f.ours('undo'), undefined, 'another extension\'s custom editor in front');
  f.front(f.chat(), true);
  assert.equal(typeof f.ours('undo'), 'function', 'a chat tab\'s group coming forward');
  mu.dispose();
  assert.equal(f.ours('undo'), undefined, 'gone with the extension');
  assert.equal(f.tabs.size() + f.groups.size(), 0);
});

test('a chat tab in front when the window opens has the extension\'s Undo and Redo from the start', () => {
  const f = fakeVscode();
  f.vscode.window.tabGroups.activeTabGroup.activeTab = { input: f.chat() };
  const mu = MU.create({ vscode: f.vscode, viewType: VIEW });
  assert.equal(typeof f.ours('undo'), 'function');
  mu.dispose();
});

test('Undo and Redo pass the command to every page shown, and run VS Code\'s own command with the arguments they came with', async () => {
  const f = fakeVscode();
  const mu = MU.create({ vscode: f.vscode, viewType: VIEW });
  const a = fakePage(), b = fakePage();
  mu.page(a); mu.page(b);
  f.front(f.chat());
  assert.equal(await f.ours('undo')({ from: 'menu' }), 'VS Code\'s default:undo');
  assert.deepEqual(a.posted, [{ type: 'editHistory', command: 'undo' }]);
  assert.deepEqual(b.posted, a.posted);
  await f.ours('redo')();
  assert.deepEqual(a.posted[1], { type: 'editHistory', command: 'redo' });
  assert.deepEqual(f.executed, [['default:undo', { from: 'menu' }], ['default:redo']],
    'VS Code\'s own, for the editor, input or view with the focus; with the focus in the chat tab, its empty history');
  mu.dispose();
});

test('a page behind another tab, or a closed one, gets no command', async () => {
  const f = fakeVscode();
  const mu = MU.create({ vscode: f.vscode, viewType: VIEW });
  const hidden = fakePage({ visible: false });
  const closed = fakePage();
  const shown = fakePage();
  mu.page(hidden);
  mu.page(shown);
  const off = mu.page(closed);
  off();
  f.front(f.chat());
  await f.ours('undo')();
  assert.deepEqual(hidden.posted, []);
  assert.deepEqual(closed.posted, []);
  assert.deepEqual(shown.posted, [{ type: 'editHistory', command: 'undo' }]);
  assert.deepEqual(f.executed, [['default:undo']]);
  mu.dispose();
});

test('a page the command cannot reach leaves the other pages and VS Code\'s own command to run', async () => {
  const f = fakeVscode();
  const mu = MU.create({ vscode: f.vscode, viewType: VIEW });
  mu.page({ post: () => { throw new Error('disposed'); }, panel: { visible: true } });
  const b = fakePage();
  mu.page(b);
  f.front(f.chat());
  await f.ours('undo')();
  assert.equal(b.posted.length, 1);
  assert.deepEqual(f.executed, [['default:undo']]);
  mu.dispose();
});

test('where the commands cannot be registered, they stay VS Code\'s, and the log says so once', () => {
  const f = fakeVscode({ refuse: true });
  const lines = [];
  const mu = MU.create({ vscode: f.vscode, viewType: VIEW, log: (l) => lines.push(l) });
  f.front(f.chat());
  f.front(f.text());
  f.front(f.chat());
  assert.equal(mu.front(), false);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /stay VS Code's/);
  mu.dispose();
});

test('the chat tab stays a read-only custom editor, so VS Code never shows it with unsaved changes', () => {
  let provider = null;
  const vscode = {
    window: {
      registerCustomEditorProvider: (type, p) => { provider = p; return { dispose() {} }; },
      registerWebviewViewProvider: () => ({ dispose() {} }),
    },
    workspace: { isTrusted: true },
    commands: { registerCommand: () => ({ dispose() {} }), executeCommand: () => Promise.resolve() },
  };
  require('../../src/host/trust-gate.js').createTrustGate({ vscode, viewType: VIEW, commands: [] });
  assert.ok(provider, 'the chat editor\'s provider');
  for (const k of ['onDidChangeCustomDocument', 'saveCustomDocument', 'saveCustomDocumentAs', 'revertCustomDocument', 'backupCustomDocument']) {
    assert.equal(k in provider, false, k);
  }
});

/* ---------- the page: media/edit-history.js ---------- */

/* A window and document for the page's side: hasFocus() of the page's frame and of the frame that holds it,
   activeElement, a selection, execCommand() calls and the listeners attach() adds, which fire(type) calls. */
function fakeWindow({ focused = false, held = false, parentThrows = false, collapsed = true } = {}) {
  const listeners = {};
  const on = (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); };
  const off = (type, fn) => { listeners[type] = (listeners[type] || []).filter((f) => f !== fn); };
  const commands = [];
  const doc = {
    focused,
    hasFocus() { return this.focused; },
    activeElement: null,
    getSelection: () => ({ isCollapsed: collapsed }),
    execCommand: (c) => { commands.push(c); return true; },
    addEventListener: on,
  };
  doc.body = { tagName: 'BODY' };
  doc.documentElement = { tagName: 'HTML' };
  doc.activeElement = doc.body;
  const upListeners = {};
  const parent = { document: { held, hasFocus() { return this.held; } },
    addEventListener: (type, fn) => { (upListeners[type] = upListeners[type] || []).push(fn); },
    removeEventListener: (type, fn) => { upListeners[type] = (upListeners[type] || []).filter((f) => f !== fn); } };
  const focusCalls = [];
  const win = { document: doc, addEventListener: on, removeEventListener: off,
    focus() { focusCalls.push('window'); if (this.focusable !== false) doc.focused = true; } };
  if (parentThrows) Object.defineProperty(win, 'parent', { get() { return { get document() { throw new Error('blocked'); } }; } });
  else win.parent = parent;
  const element = (tag, events) => ({ tagName: tag, isConnected: true, ownerDocument: doc, focus(o) { events.push(['focus', tag, o]); doc.activeElement = this; } });
  const fire = (type, data) => { for (const f of [...(listeners[type] || [])]) f({ data }); };
  /* The frame that holds the page: it takes the focus when VS Code gives it and lets it go when the frame's events say
     so. */
  const hold = (type) => { for (const f of [...(upListeners[type] || [])]) f({}); };
  return { win, doc, parent, listeners, upListeners, focusCalls, commands, element, fire, hold, send: (data) => fire('message', data), focusIn: (el) => { doc.activeElement = el; fire('focusin'); } };
}
/* Attaches the page's side to the fake window `w`, and resolves with the result of the next command: [command, ran]. */
const attached = (w, waitMs = 200) => {
  let heard = null;
  const next = () => new Promise((r) => { heard = r; });
  EH.attach({ win: w.win, doc: w.doc, waitMs, done: (command, ran) => heard && heard([command, ran]) });
  return next;
};

test('the focus is the page\'s while its frame has it; VS Code keeps the frame that holds the page out of the page\'s reach', () => {
  assert.equal(EH.focusedHere(fakeWindow({ focused: true }).win), true);
  assert.equal(EH.focusedHere(fakeWindow({ held: true }).win), false, 'the holding frame alone: from the page, the same as another part of VS Code');
  assert.equal(EH.focusedHere(fakeWindow({}).win), false, 'somewhere else in VS Code');
});

test('the element that had the focus last takes it again only where nothing has it and no words are selected', () => {
  const w = fakeWindow({});
  const events = [];
  const box = w.element('TEXTAREA', events);
  assert.equal(EH.refocusOf(w.doc, box), box);
  w.doc.activeElement = w.doc.documentElement;
  assert.equal(EH.refocusOf(w.doc, box), box);
  w.doc.activeElement = w.element('BUTTON', events);
  assert.equal(EH.refocusOf(w.doc, box), null, 'a button has the focus');
  const sel = fakeWindow({ collapsed: false });
  assert.equal(EH.refocusOf(sel.doc, sel.element('TEXTAREA', events)), null, 'words of a reply are selected');
  assert.equal(EH.refocusOf(w.doc, null), null);
  w.doc.activeElement = w.doc.body;
  assert.equal(EH.refocusOf(w.doc, { ...box, isConnected: false }), null, 'gone from the page');
  assert.equal(EH.refocusOf(w.doc, { ...box, ownerDocument: {} }), null, 'another document\'s');
});

test('given the commands while it has the focus, the page undoes and redoes in its box, in the order given', async () => {
  const w = fakeWindow({ focused: true });
  const next = attached(w);
  const events = [];
  w.focusIn(w.element('TEXTAREA', events));
  const one = next();
  w.send({ type: 'editHistory', command: 'undo' });
  assert.deepEqual(await one, ['undo', true]);
  const two = next();
  w.send({ type: 'editHistory', command: 'redo' });
  assert.deepEqual(await two, ['redo', true]);
  assert.deepEqual(w.commands, ['undo', 'redo']);
  assert.deepEqual(events, [], 'the box had the focus already');
});

test('the page carries the command out when the focus comes back as the menu or the palette closes', async () => {
  for (const how of ['frame']) {
    const w = fakeWindow({});
    const next = attached(w, 1000);
    const events = [];
    w.focusIn(w.element('TEXTAREA', events));
    const got = next();
    w.send({ type: 'editHistory', command: 'undo' });
    await new Promise((r) => setTimeout(r, 30));
    assert.deepEqual(w.commands, [], `${how}: not before the focus is back`);
    w.doc.focused = true;
    w.fire('focus');
    assert.deepEqual(await got, ['undo', true], how);
    assert.deepEqual(w.commands, ['undo'], how);
    assert.deepEqual(w.listeners.focus, [], `${how}: the page stops listening for it`);
  }
});

test('the page does nothing while the focus stays elsewhere in VS Code, or when the focus comes from a press on the page', async () => {
  const w = fakeWindow({});
  const next = attached(w, 60);
  w.focusIn(w.element('TEXTAREA', []));
  const away = next();
  w.send({ type: 'editHistory', command: 'undo' });
  assert.deepEqual(await away, ['undo', false]);
  const pressed = next();
  w.send({ type: 'editHistory', command: 'undo' });
  w.fire('pointerdown');
  w.doc.focused = true;
  w.fire('focus');
  assert.deepEqual(await pressed, ['undo', false], 'the user\'s own press brought the focus');
  assert.deepEqual(w.commands, []);
});

test('the page runs only undo and redo', async () => {
  const w = fakeWindow({ focused: true });
  const next = attached(w);
  const got = next();
  w.send({ type: 'editHistory', command: 'delete' });
  w.send({ type: 'reset' });
  w.send(null);
  w.send({ type: 'editHistory', command: 'undo' });
  assert.deepEqual(await got, ['undo', true]);
  assert.deepEqual(w.commands, ['undo']);
});

test('with nothing focused on the page, the element focused last takes the focus back before the command runs', async () => {
  const w = fakeWindow({ focused: true });
  const next = attached(w);
  const box = w.element('TEXTAREA', []);
  w.focusIn(box);
  w.focusIn(w.doc.body);
  const order = [];
  w.doc.execCommand = (c) => { order.push(['run', c]); return true; };
  box.focus = (o) => { order.push(['focus', o]); w.doc.activeElement = box; };
  const got = next();
  w.send({ type: 'editHistory', command: 'undo' });
  await got;
  assert.deepEqual(order, [['focus', { preventScroll: true }], ['run', 'undo']]);
});

test('the page does nothing while the focus stays in VS Code\'s frame around it and never moves into the page', async () => {
  const w = fakeWindow({ held: true });
  const next = attached(w, 60);
  const events = [];
  w.focusIn(w.element('TEXTAREA', events));
  const got = next();
  w.send({ type: 'editHistory', command: 'undo' });
  assert.deepEqual(await got, ['undo', false]);
  assert.deepEqual(w.commands, [], 'no Undo in the box while the keyboard could be in another box');
  assert.deepEqual([events, w.focusCalls], [[], []], 'and no focus taken');
});

/* ---------- how the page and the host are wired ---------- */

test('every chat page loads edit-history.js before chat.js, which attaches it', () => {
  const names = pageFiles.SCRIPTS.map((e) => `${e[0]}/${e[1]}`);
  const at = names.indexOf('media/edit-history.js');
  assert.ok(at >= 0, 'listed');
  assert.ok(at < names.indexOf('media/chat.js'), 'before chat.js');
  assert.ok(at < names.indexOf('media/kit.js'), 'outside the files from kit.js to chat.js, which other checks read as one run');
  const page = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
  assert.match(page, /if \(window\.EditHistory\) window\.EditHistory\.attach\(\{ win: window, doc: document \}\);/);
});

test('the window\'s chat pages are told of the menus\' Undo and Redo while the pages are open', () => {
  const host = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
  assert.match(host, /require\('\.\/src\/host\/menu-undo'\)\.create\(\{ vscode, viewType: ap\.VIEW_TYPE, log \}\)/);
  assert.match(host, /subs\.push\(menuUndo\)/);
  assert.match(host, /panel\.onDidDispose\(menuUndo\.page\(\{ post: \(m\) => chat\.post\(m\), panel \}\)\)/);
});
