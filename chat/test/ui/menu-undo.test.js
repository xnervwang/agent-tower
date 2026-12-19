// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Undo and Redo from VS Code's Edit menu and the Command Palette while a chat tab is in front (src/host/menu-undo.js,
 * media/edit-history.js). VS Code gives the undo and redo commands to the active custom editor's own history ahead of
 * the focused webview, and a chat tab's holds nothing; so while one is in front the extension's own commands undo and
 * redo go first, tell the pages shown, and run VS Code's own command too (default:undo, default:redo). The page the
 * focus is in, or comes back to as the menu or the palette closes, carries the command out as VS Code does in a
 * webview with the focus. The chat tab stays a read-only custom editor, which VS Code never shows with unsaved changes.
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

/* A chat page as menu-undo.js sees it: what it was posted. */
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

test('a chat tab in front when the window opens has them from the start', () => {
  const f = fakeVscode();
  f.vscode.window.tabGroups.activeTabGroup.activeTab = { input: f.chat() };
  const mu = MU.create({ vscode: f.vscode, viewType: VIEW });
  assert.equal(typeof f.ours('undo'), 'function');
  mu.dispose();
});

test('Undo and Redo tell every page shown, and run VS Code\'s own command with the arguments they came with', async () => {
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

test('a page behind another tab is not told, nor a closed one', async () => {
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

test('a page that cannot be told leaves the others and VS Code\'s own command to run', async () => {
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
  /* The frame that holds the page taking the focus as VS Code gives it, or letting it go, as its events say. */
  const hold = (type) => { for (const f of [...(upListeners[type] || [])]) f({}); };
  return { win, doc, parent, listeners, upListeners, focusCalls, commands, element, fire, hold, send: (data) => fire('message', data), focusIn: (el) => { doc.activeElement = el; fire('focusin'); } };
}
/* Attaches the page's side to `w`, and resolves with what came of the next command: [command, ran]. */
const attached = (w, waitMs = 200) => {
  let heard = null;
  const next = () => new Promise((r) => { heard = r; });
  EH.attach({ win: w.win, doc: w.doc, waitMs, done: (command, ran) => heard && heard([command, ran]) });
  return next;
};

test('the focus is the page\'s while its frame has it, or the frame of VS Code that holds the page does', () => {
  assert.equal(EH.focusedHere(fakeWindow({ focused: true }).win), true);
  assert.equal(EH.focusedHere(fakeWindow({ held: true }).win), true, 'the frame that holds the page');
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

test('told while the focus is its own, the page undoes and redoes in its box, in the order told', async () => {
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

test('the focus coming back as the menu or the palette closes: the page carries the command out then', async () => {
  for (const how of ['frame', 'held']) {
    const w = fakeWindow({});
    const next = attached(w, 1000);
    const events = [];
    w.focusIn(w.element('TEXTAREA', events));
    const got = next();
    w.send({ type: 'editHistory', command: 'undo' });
    await new Promise((r) => setTimeout(r, 30));
    assert.deepEqual(w.commands, [], `${how}: not before the focus is back`);
    if (how === 'frame') { w.doc.focused = true; w.fire('focus'); } else w.parent.document.held = true;
    assert.deepEqual(await got, ['undo', true], how);
    assert.deepEqual(w.commands, ['undo'], how);
    assert.deepEqual(w.listeners.focus, [], `${how}: the page stops listening for it`);
  }
});

test('the focus staying elsewhere in VS Code, or a press on the page meanwhile, and the page does nothing', async () => {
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

test('VS Code giving the focus to the holding frame and not moving it on: the page takes the focus itself and carries the command out', async () => {
  const w = fakeWindow({});
  const next = attached(w, 1000);
  const box = w.element('TEXTAREA', []);
  w.focusIn(box);
  w.focusIn(w.doc.body);
  const order = [];
  w.doc.execCommand = (c) => { order.push(['run', c, w.doc.focused]); return true; };
  box.focus = () => { order.push(['box', w.doc.focused]); w.doc.activeElement = box; };
  w.hold('focus');
  const got = next();
  w.send({ type: 'editHistory', command: 'undo' });
  assert.deepEqual(await got, ['undo', true]);
  assert.deepEqual(w.focusCalls, ['window'], "the page's own window takes the focus, as VS Code would have moved it on");
  assert.deepEqual(order, [['box', true], ['run', 'undo', true]]);
});

test('the holding frame taking the focus while the page waits counts too; the focus leaving the webview does not', async () => {
  const w = fakeWindow({});
  const next = attached(w, 1000);
  w.focusIn(w.element('TEXTAREA', []));
  const got = next();
  w.send({ type: 'editHistory', command: 'redo' });
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(w.commands, []);
  w.hold('focus');
  assert.deepEqual(await got, ['redo', true]);
  const away = fakeWindow({});
  const later = attached(away, 80);
  away.focusIn(away.element('TEXTAREA', []));
  away.hold('focus');
  away.hold('blur');
  const none = later();
  away.send({ type: 'editHistory', command: 'undo' });
  assert.deepEqual(await none, ['undo', false], 'the holding frame lost the focus to another part of VS Code first');
  assert.deepEqual(away.commands, []);
  assert.deepEqual(away.focusCalls, []);
});

test('the holding frame is followed through its own focus and blur events, from what it says at the start', () => {
  const w = fakeWindow({ held: true });
  const h = EH.holdingFrame(w.win);
  assert.equal(h.held(), true);
  w.hold('blur');
  assert.equal(h.held(), false);
  w.hold('focus');
  assert.equal(h.held(), true);
  h.dispose();
  assert.deepEqual([w.upListeners.focus, w.upListeners.blur], [[], []]);
  const top = fakeWindow({});
  top.win.parent = top.win;
  assert.equal(EH.holdingFrame(top.win).held(), false, 'a page that is its own top frame');
  assert.equal(EH.holdingFrame(fakeWindow({ parentThrows: true }).win).held(), false, 'the holding frame out of reach');
});

test('the page runs undo and redo alone', async () => {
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

test('with the focus back in VS Code\'s frame alone, the page\'s window takes it, or else the box with the focus does', async () => {
  const w = fakeWindow({ held: true });
  const next = attached(w);
  const events = [];
  w.focusIn(w.element('TEXTAREA', events));
  const got = next();
  w.send({ type: 'editHistory', command: 'undo' });
  await got;
  assert.deepEqual(w.focusCalls, ['window']);
  assert.deepEqual(events, [], 'the box keeps the focus inside the page as it was');
  assert.deepEqual(w.commands, ['undo']);
  const refused = fakeWindow({ held: true });
  refused.win.focusable = false;
  const after = attached(refused);
  const typed = [];
  refused.focusIn(refused.element('TEXTAREA', typed));
  const ran = after();
  refused.send({ type: 'editHistory', command: 'undo' });
  await ran;
  assert.deepEqual(typed, [['focus', 'TEXTAREA', { preventScroll: true }]], 'the window could not take it: the box asks for it');
  assert.deepEqual(refused.commands, ['undo']);
  const btn = fakeWindow({ held: true });
  btn.win.focusable = false;
  const third = attached(btn);
  const pressed = [];
  btn.focusIn(btn.element('BUTTON', pressed));
  const done = third();
  btn.send({ type: 'editHistory', command: 'undo' });
  await done;
  assert.deepEqual(pressed, [], 'a button keeps the focus where it is');
  assert.deepEqual(btn.commands, ['undo']);
});

/* ---------- how the page and the host are wired ---------- */

test('every chat page loads edit-history.js before chat.js, which attaches it', () => {
  const names = pageFiles.SCRIPTS.map((e) => `${e[0]}/${e[1]}`);
  const at = names.indexOf('media/edit-history.js');
  assert.ok(at >= 0, 'listed');
  assert.ok(at < names.indexOf('media/chat.js'), 'before chat.js');
  assert.ok(at < names.indexOf('media/kit.js'), 'out of the run from kit.js to chat.js, which other checks read as one');
  const page = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
  assert.match(page, /if \(window\.EditHistory\) window\.EditHistory\.attach\(\{ win: window, doc: document \}\);/);
});

test('the window\'s chat pages are told of the menus\' Undo and Redo while they are open', () => {
  const host = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
  assert.match(host, /require\('\.\/src\/host\/menu-undo'\)\.create\(\{ vscode, viewType: ap\.VIEW_TYPE, log \}\)/);
  assert.match(host, /subs\.push\(menuUndo\)/);
  assert.match(host, /panel\.onDidDispose\(menuUndo\.page\(\{ post: \(m\) => chat\.post\(m\), panel \}\)\)/);
});
