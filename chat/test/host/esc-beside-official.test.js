// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Cmd+Esc (Ctrl+Esc on Linux, Alt+Y on Windows) beside Claude Code's own panel. VS Code sets no context key
 * that tells one webview from another while it has the keyboard, so the extension keeps which of its pages has it
 * (src/host/page-keys.js): each chat page and the sidebar's home page say when they take the keyboard and let it go.
 * A key pressed where none of the extension's other keys is meant while Claude Code's panel shows a chat comes last
 * in package.json, so it wins, also over Claude Code's own way back, which goes to the first editor group whatever is
 * there, an Agent Tower tab too: with none of the extension's pages holding the keyboard it came from that panel, which
 * becomes the chat used last while the key goes to a file editor as from a page, so the key pressed there goes back
 * to the panel through its own key;
 * from a page of the extension's it is the extension's own way back. A Claude Code page that takes the keyboard is the
 * chat used last, the sidebar's too, and a group whose tab in front is Claude Code's panel makes that panel the one.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createPageKeys } = require('../../src/host/page-keys');

const ROOT = path.join(__dirname, '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const CHAT_JS = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const SIDEBAR = fs.readFileSync(path.join(ROOT, 'src', 'host', 'chat-sidebar.js'), 'utf8');
const KEYS = ['cmd+escape', 'cmd+escape', 'ctrl+escape', 'alt+y'];
const keysOf = (k) => [k.key, k.mac, k.linux, k.win];
const bindings = PKG.contributes.keybindings;

test('the page that took the keyboard last holds it until it lets it go; another letting go late changes nothing', () => {
  const k = createPageKeys();
  const a = {}, b = {};
  assert.equal(k.holder(), null);
  k.took(a);
  assert.equal(k.holder(), a);
  k.took(b);
  k.left(a);
  assert.equal(k.holder(), b, 'the first page\'s blur after the second page\'s focus');
  k.left(b);
  assert.equal(k.holder(), null);
});

test('the key where no other is meant while Claude Code\'s panel shows a chat comes after every other Cmd+Esc key', () => {
  const at = bindings.findIndex((k) => k.command === 'agentTower.chat.blurInput' && k.args && k.args.otherChat === true);
  assert.ok(at >= 0, 'there is one');
  const k = bindings[at];
  assert.deepEqual(keysOf(k), KEYS);
  assert.equal(k.when, 'isWorkspaceTrusted && claude-vscode.sideBarActive && !editorTextFocus && !terminalFocus && !listFocus && !textInputFocus && !inputBoxFocus && !inWelcome && (!activeEditorGroupEmpty || !editorAreaFocus)');
  const last = Math.max(...bindings.map((x, i) => (keysOf(x).join() === KEYS.join() ? i : -1)));
  assert.equal(last, at, 'VS Code takes the last binding that matches');
});

test('from where no page of the extension holds the keyboard, Claude Code\'s panel is the chat used last, and the way to the editor is the extension\'s', () => {
  const at = INDEX.indexOf('vscode.commands.registerCommand(`${brand.prefix}.blurInput`');
  assert.ok(at > 0);
  const body = INDEX.slice(at, INDEX.indexOf('vscode.commands.registerCommand(`${brand.prefix}.insertAtMention`', at));
  assert.match(body, /async \(arg\) => \{\n\s*if \(arg && arg\.otherChat === true && !pageKeys\.holder\(\)\) otherChatLast\(true\);\n\s*const to = blurTarget\(/);
  /* The panel's own way back goes to the first editor group, which may hold a chat tab whose page, taking the
     keyboard, would make itself the chat used last. */
  assert.doesNotMatch(body, /claude-vscode\.blur/);
});

test('each chat page and the sidebar\'s home page say when they take the keyboard and let it go', () => {
  assert.match(CHAT_JS, /window\.addEventListener\('focus', \(\) => api\.postMessage\(\{ type: 'pageFocused' \}\)\);\n\s*window\.addEventListener\('blur', \(\) => api\.postMessage\(\{ type: 'pageBlurred' \}\)\);/);
  assert.match(SIDEBAR, /window\.addEventListener\('focus', \(\) => vscode\.postMessage\(\{ type: 'pageFocused' \}\)\);\nwindow\.addEventListener\('blur', \(\) => vscode\.postMessage\(\{ type: 'pageBlurred' \}\)\);/);
  assert.match(SIDEBAR, /else if \(m\.type === 'pageFocused'\) \{ setAhead\(true\); if \(keys\) keys\.took\(HOME\); \}\n\s*else if \(m\.type === 'pageBlurred'\) \{ if \(keys\) keys\.left\(HOME\); \}/);
  assert.match(INDEX, /if \(m\.type === 'pageBlurred'\) \{ pageKeys\.left\(chat\); return; \}\n\s*pageKeys\.took\(chat\);\n\s*otherChatLast\(false\);\n\s*if \(conv\.engine === 'claude'\) \{ frontId = entry\.id; noteAddTarget\(\); \}/);
  assert.match(INDEX, /panel\.onDidDispose\(\(\) => \{ offKeys\.dispose\(\); pageKeys\.left\(chat\); \}\);/);
});

test('a group whose tab in front is Claude Code\'s panel taking the focus makes that panel the chat used last', () => {
  assert.match(INDEX, /const otherTabAhead = \(\) => \{\n\s*const t = activeTab\(\);\n\s*if \(t && t\.input instanceof vscode\.TabInputWebview && OTHER_CHAT\.test\(String\(t\.input\.viewType \|\| ''\)\)\) otherChatLast\(true\);\n\s*\};\n\s*subs\.push\(vscode\.window\.tabGroups\.onDidChangeTabs\(otherTabAhead\)\);\n\s*if \(typeof vscode\.window\.tabGroups\.onDidChangeTabGroups === 'function'\) subs\.push\(vscode\.window\.tabGroups\.onDidChangeTabGroups\(otherTabAhead\)\);/);
});
