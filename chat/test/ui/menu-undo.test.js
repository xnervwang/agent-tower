// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Undo and Redo from VS Code's Edit menu and the Command Palette while a chat tab is in front (src/host/menu-undo.js,
 * media/edit-history.js). VS Code gives the undo and redo commands to the active custom editor's own history ahead of
 * the focused webview, and a chat tab's holds nothing; so while one is in front the extension's own commands undo and
 * redo go first, ask the pages shown whether the focus is theirs, and leave the command to VS Code (default:undo,
 * default:redo) when none has it. The page carries the command out as VS Code does in a webview with the focus. The
 * chat tab stays a read-only custom editor, which VS Code never shows with unsaved changes.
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

/* A chat page as menu-undo.js sees it: what it was posted, and a webview whose messages answer(m) delivers. */
function fakePage({ visible = true } = {}) {
  const fns = new Set();
  const posted = [];
  const webview = { onDidReceiveMessage: (fn) => { fns.add(fn); return { dispose: () => fns.delete(fn) }; } };
  return { posted, webview, panel: { visible }, post: (m) => posted.push(m), answer: (m) => { for (const f of [...fns]) f(m); }, listeners: () => fns.size };
}
const tick = () => new Promise((r) => setImmediate(r));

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

test('a chat tab in front when the window opens has them from the start', () => {
  const f = fakeVscode();
  f.vscode.window.tabGroups.activeTabGroup.activeTab = { input: f.chat() };
  const mu = MU.create({ vscode: f.vscode, viewType: VIEW });
  assert.equal(typeof f.ours('undo'), 'function');
  mu.dispose();
});

test('Undo asks every page shown, and the one with the focus takes it: VS Code\'s own command does not run', async () => {
  const f = fakeVscode();
  const mu = MU.create({ vscode: f.vscode, viewType: VIEW });
  const a = fakePage(), b = fakePage();
  mu.page(a); mu.page(b);
  f.front(f.chat());
  const ran = f.ours('undo')({ from: 'menu' });
  await tick();
  assert.equal(a.posted.length, 1);
  assert.equal(a.posted[0].type, 'editHistory');
  assert.equal(a.posted[0].command, 'undo');
  assert.deepEqual(b.posted, a.posted);
  b.answer({ type: 'editHistoryDone', id: a.posted[0].id, mine: true });
  assert.equal(await ran, undefined);
  a.answer({ type: 'editHistoryDone', id: a.posted[0].id, mine: false });
  assert.deepEqual(f.executed, []);
  const redo = f.ours('redo')();
  await tick();
  assert.equal(a.posted[1].command, 'redo');
  a.answer({ type: 'editHistoryDone', id: a.posted[1].id, mine: true });
  await redo;
  assert.deepEqual(f.executed, []);
  mu.dispose();
});

test('with the focus on none of the pages, VS Code\'s own command runs, with the arguments the command came with', async () => {
  const f = fakeVscode();
  const mu = MU.create({ vscode: f.vscode, viewType: VIEW });
  const a = fakePage(), b = fakePage();
  mu.page(a); mu.page(b);
  f.front(f.chat());
  const ran = f.ours('undo')({ from: 'menu' });
  await tick();
  a.answer({ type: 'editHistoryDone', id: a.posted[0].id, mine: false });
  await tick();
  assert.deepEqual(f.executed, [], 'one page has not answered yet');
  b.answer({ type: 'editHistoryDone', id: b.posted[0].id, mine: false });
  assert.equal(await ran, 'VS Code\'s default:undo');
  assert.deepEqual(f.executed, [['default:undo', { from: 'menu' }]]);
  const redo = f.ours('redo')();
  await tick();
  for (const p of [a, b]) p.answer({ type: 'editHistoryDone', id: p.posted[1].id, mine: false });
  await redo;
  assert.deepEqual(f.executed[1], ['default:redo']);
  mu.dispose();
});

test('a page that does not answer in time counts as a no, and an answer to another ask changes nothing', async () => {
  const f = fakeVscode();
  const mu = MU.create({ vscode: f.vscode, viewType: VIEW, answerMs: 30 });
  const a = fakePage();
  mu.page(a);
  f.front(f.chat());
  const ran = f.ours('undo')();
  await tick();
  a.answer({ type: 'editHistoryDone', id: a.posted[0].id + 1, mine: true });
  await ran;
  assert.deepEqual(f.executed, [['default:undo']]);
  a.answer({ type: 'editHistoryDone', id: a.posted[0].id, mine: true });
  assert.equal(f.executed.length, 1);
  mu.dispose();
});

test('a page behind another tab is not asked, nor a closed one; with no page to ask VS Code\'s own command runs at once', async () => {
  const f = fakeVscode();
  const mu = MU.create({ vscode: f.vscode, viewType: VIEW });
  const hidden = fakePage({ visible: false });
  const closed = fakePage();
  mu.page(hidden);
  const off = mu.page(closed);
  off();
  assert.equal(closed.listeners(), 0, 'the closed page\'s messages are no longer heard');
  f.front(f.chat());
  await f.ours('undo')();
  assert.deepEqual(hidden.posted, []);
  assert.deepEqual(closed.posted, []);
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
   activeElement, a selection, execCommand() calls and the listeners attach() adds. */
function fakeWindow({ focused = false, held = false, parentThrows = false, collapsed = true } = {}) {
  const listeners = { message: [], focusin: [] };
  const commands = [];
  const doc = {
    focused,
    hasFocus() { return this.focused; },
    activeElement: null,
    getSelection: () => ({ isCollapsed: collapsed }),
    execCommand: (c) => { commands.push(c); return true; },
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
  };
  doc.body = { tagName: 'BODY' };
  doc.documentElement = { tagName: 'HTML' };
  doc.activeElement = doc.body;
  const win = { document: doc, addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); } };
  if (parentThrows) Object.defineProperty(win, 'parent', { get() { return { get document() { throw new Error('blocked'); } }; } });
  else win.parent = { document: { hasFocus: () => held } };
  const element = (tag, events) => ({ tagName: tag, isConnected: true, ownerDocument: doc, focus(o) { events.push(['focus', tag, o]); doc.activeElement = this; } });
  return { win, doc, listeners, commands, element, send: (data) => { for (const f of listeners.message) f({ data }); }, focusIn: (el) => { doc.activeElement = el; for (const f of listeners.focusin) f({}); } };
}

test('the focus is the page\'s while its frame has it, or the frame of VS Code that holds the page does', () => {
  assert.equal(EH.focusedHere(fakeWindow({ focused: true }).win), true);
  assert.equal(EH.focusedHere(fakeWindow({ held: true }).win), true, 'the menu or the palette gave it back to the frame that holds the page');
  assert.equal(EH.focusedHere(fakeWindow({}).win), false, 'somewhere else in VS Code');
  assert.equal(EH.focusedHere(fakeWindow({ parentThrows: true }).win), false, 'the holding frame out of reach');
  const top = fakeWindow({});
  top.win.parent = top.win;
  assert.equal(EH.focusedHere(top.win), false, 'a page that is its own top frame');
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

test('asked while the focus is its own, the page undoes and redoes in its box and says so', () => {
  const w = fakeWindow({ focused: true });
  const posted = [];
  EH.attach({ win: w.win, doc: w.doc, post: (m) => posted.push(m) });
  const events = [];
  const box = w.element('TEXTAREA', events);
  w.focusIn(box);
  w.send({ type: 'editHistory', id: 4, command: 'undo' });
  w.send({ type: 'editHistory', id: 5, command: 'redo' });
  assert.deepEqual(w.commands, ['undo', 'redo']);
  assert.deepEqual(posted, [{ type: 'editHistoryDone', id: 4, mine: true }, { type: 'editHistoryDone', id: 5, mine: true }]);
  assert.deepEqual(events, [], 'the box had the focus already');
});

test('asked while the focus is elsewhere in VS Code, the page does nothing and says no', () => {
  const w = fakeWindow({});
  const posted = [];
  EH.attach({ win: w.win, doc: w.doc, post: (m) => posted.push(m) });
  w.focusIn(w.element('TEXTAREA', []));
  w.send({ type: 'editHistory', id: 1, command: 'undo' });
  assert.deepEqual(w.commands, []);
  assert.deepEqual(posted, [{ type: 'editHistoryDone', id: 1, mine: false }]);
});

test('the page runs undo and redo alone, and answers only the host\'s ask', () => {
  const w = fakeWindow({ focused: true });
  const posted = [];
  EH.attach({ win: w.win, doc: w.doc, post: (m) => posted.push(m) });
  w.send({ type: 'editHistory', id: 2, command: 'delete' });
  w.send({ type: 'reset' });
  w.send(null);
  assert.deepEqual(w.commands, []);
  assert.deepEqual(posted, [{ type: 'editHistoryDone', id: 2, mine: false }]);
});

test('with nothing focused on the page, the element focused last takes the focus back before the command runs', () => {
  const w = fakeWindow({ focused: true });
  EH.attach({ win: w.win, doc: w.doc, post: () => {} });
  const events = [];
  const box = w.element('TEXTAREA', events);
  w.focusIn(box);
  w.focusIn(w.doc.body);
  const order = [];
  w.doc.execCommand = (c) => { order.push(['run', c]); return true; };
  box.focus = (o) => { order.push(['focus', o]); w.doc.activeElement = box; };
  w.send({ type: 'editHistory', id: 9, command: 'undo' });
  assert.deepEqual(order, [['focus', { preventScroll: true }], ['run', 'undo']]);
});

test('closing the menu or the palette left the focus with VS Code\'s frame: the box with the focus takes it into the page\'s frame too', () => {
  const w = fakeWindow({ held: true });
  EH.attach({ win: w.win, doc: w.doc, post: () => {} });
  const events = [];
  const box = w.element('TEXTAREA', events);
  w.focusIn(box);
  w.send({ type: 'editHistory', id: 3, command: 'undo' });
  assert.deepEqual(events, [['focus', 'TEXTAREA', { preventScroll: true }]]);
  assert.deepEqual(w.commands, ['undo']);
  const btn = fakeWindow({ held: true });
  EH.attach({ win: btn.win, doc: btn.doc, post: () => {} });
  const pressed = [];
  btn.focusIn(btn.element('BUTTON', pressed));
  btn.send({ type: 'editHistory', id: 1, command: 'undo' });
  assert.deepEqual(pressed, [], 'a button keeps the focus where it is');
  assert.deepEqual(btn.commands, ['undo']);
});

/* ---------- how the page and the host are wired ---------- */

test('every chat page loads edit-history.js before chat.js, which attaches it with the page\'s own VS Code API', () => {
  const names = pageFiles.SCRIPTS.map((e) => `${e[0]}/${e[1]}`);
  const at = names.indexOf('media/edit-history.js');
  assert.ok(at >= 0, 'listed');
  assert.ok(at < names.indexOf('media/chat.js'), 'before chat.js');
  const page = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
  assert.match(page, /window\.EditHistory\.attach\(\{ win: window, doc: document, post: \(m\) => api\.postMessage\(m\) \}\)/);
});

test('the window\'s chat pages answer the menus\' Undo and Redo while they are open', () => {
  const host = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
  assert.match(host, /require\('\.\/src\/host\/menu-undo'\)\.create\(\{ vscode, viewType: ap\.VIEW_TYPE, log \}\)/);
  assert.match(host, /subs\.push\(menuUndo\)/);
  assert.match(host, /panel\.onDidDispose\(menuUndo\.page\(\{ post: \(m\) => chat\.post\(m\), webview: panel\.webview, panel \}\)\)/);
});
