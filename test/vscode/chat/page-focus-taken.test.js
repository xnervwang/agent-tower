// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The two window steps that read again what another part of the window taking the focus from a chat page spoils:
   box-edit-keys, whose key did its work but left the page without the focus, and claude-page-menu, whose right click's
   menu closed as it opened. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const LIB = path.join(__dirname, 'lib');
const KEYS = fs.readFileSync(path.join(LIB, 'box-edit-keys.js'), 'utf8');
const MENU = fs.readFileSync(path.join(LIB, 'claude-page-menu.js'), 'utf8');
const FOCUS_EDITOR = 'await call\\(\'await vscode\\.commands\\.executeCommand\\("workbench\\.action\\.focusActiveEditorGroup"\\); return true;\'\\)\\.catch\\(\\(\\) => \\{\\}\\);';

test('box-edit-keys reads a key again, the page\'s editor focused again, only when the key did its work and the page has lost the focus, and still needs the box to have it', () => {
  assert.match(KEYS, new RegExp(String.raw`await press\(key\);\n {6}let \{ r, held \} = await settle\(f, want, ms\);\n(?: {6}(?:/\*| {3})[^\n]*\n)+ {6}if \(held && !r\.focused && !\(await f\.evaluate\(\(\) => document\.hasFocus\(\)\)\.catch\(\(\) => true\)\)\) \{\n[^\n]*focusOwner\(page\)[^\n]*\n {8}${FOCUS_EDITOR}\n {8}\(\{ r, held \} = await settle\(f, \(x\) => want\(x\) && x\.focused, 3000\)\);\n {6}\}\n {6}check\(held && r\.focused,`));
});

test('claude-page-menu clicks once more, the page\'s editor focused again, whenever the first right click opens no menu, and logs where the window\'s focus was', () => {
  assert.match(MENU, new RegExp(String.raw`if \(shown \|\| i\) break;\n[\s\S]{0,900}console\.log\(\x60  note  claude-page-menu: a right click for "\$\{item\}" opened no menu; the window then: \$\{JSON\.stringify\(at\)\}\x60\);\n {8}await closeMenu\(\);\n {8}${FOCUS_EDITOR}\n {6}\}`));
  assert.match(MENU, /\n {8}at\.focusOn = await focusOwner\(page\);\n {8}console\.log\(/, 'the log says where the window\'s focus was, and whose');
  assert.doesNotMatch(MENU, /if \(at\.focused && !at\.layer\) break;/, 'no state of the window keeps the second click from being made');
});

/* A workbench whose focused element is `active`, built from { tag, cls, id, label, text, src, kids } nodes, and a page
   whose evaluate runs a function in it, as Playwright's does. */
function window(active) {
  const vm = require('vm');
  const node = (n, parent) => {
    const e = { tagName: n.tag.toUpperCase(), className: n.cls || '', id: n.id || '', textContent: n.text || '', src: n.src || '', parentElement: parent || null,
      getAttribute: (k) => (k === 'aria-label' ? n.label || null : null) };
    e.closest = (sel) => { for (let x = e; x; x = x.parentElement) if (sel.split(',').some((s) => x.className.split(' ').includes(s.trim().slice(1)))) return x; return null; };
    e.classList = { contains: (c) => e.className.split(' ').includes(c) };
    e.querySelector = (sel) => (n.source && sel === '.notification-list-item-source' ? { textContent: n.source } : null);
    return e;
  };
  let at = null;
  for (const n of active) at = node(n, at);
  const sandbox = { document: { activeElement: at, body: {} }, URL };
  vm.createContext(sandbox);
  return { evaluate: async (fn) => vm.runInContext(`(${fn.toString()})()`, sandbox) };
}

test('the log names whose element took the focus: the ids it is in, or the classes, a notification\'s source, a dialog\'s words, a webview\'s extension', async () => {
  const { focusOwner } = require('./lib/focus-owner');
  assert.equal(await focusOwner(window([{ tag: 'div', id: 'workbench.parts.statusbar' }, { tag: 'div', cls: 'statusbar-item', id: 'xnervwang.agent-tower.conversations' },
    { tag: 'a', cls: 'statusbar-item-label', label: 'Conversations 1' }])),
  'a.statusbar-item-label "Conversations 1", in #xnervwang.agent-tower.conversations < #workbench.parts.statusbar');
  assert.equal(await focusOwner(window([{ tag: 'div', cls: 'notification-toast', source: 'Source: Agent Tower' }, { tag: 'a', cls: 'monaco-button monaco-text-button', text: 'Install Codex' }])),
    'a.monaco-button.monaco-text-button "Install Codex", in .notification-toast, a notification from Source: Agent Tower');
  assert.equal(await focusOwner(window([{ tag: 'div', id: 'workbench.parts.sidebar' },
    { tag: 'iframe', cls: 'webview ready', src: 'vscode-webview://x/index.html?id=1&extensionId=xnervwang.agent-tower&purpose=webviewView' }])),
  'iframe.webview.ready, webview of xnervwang.agent-tower (webviewView), in #workbench.parts.sidebar');
  assert.equal(await focusOwner(window([{ tag: 'div', cls: 'monaco-workbench' }, { tag: 'div', cls: 'monaco-dialog-modal-block dimmed' },
    { tag: 'div', cls: 'monaco-dialog-box', text: 'Visual Studio Code Version: 1.147.0 Copy OK' }, { tag: 'div', cls: 'dialog-buttons' },
    { tag: 'a', cls: 'monaco-button monaco-text-button', text: 'Copy' }])),
  'a.monaco-button.monaco-text-button "Copy", in .dialog-buttons < .monaco-dialog-box < .monaco-dialog-modal-block, a dialog: "Visual Studio Code Version: 1.147.0 Copy OK"');
  assert.equal(await focusOwner({ evaluate: async () => { throw new Error('gone'); } }), '(not read: gone)');
});
