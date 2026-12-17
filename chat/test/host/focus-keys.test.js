// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Cmd+Esc (Ctrl+Esc on Linux, Alt+Y on Windows) and Cmd+Shift+Esc where the Claude Code panel has them: the
 * message box from an editor, the welcome page, an empty editor group, a list or a text box and the terminal, the
 * editor's selection going along as an @ reference; back to the editor from a chat tab and from the chat sidebar; a new
 * conversation's tab from anywhere. Each gives way to the Claude Code panel while it was in front last.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const KEYS = ['cmd+escape', 'cmd+escape', 'ctrl+escape', 'alt+y'];
const keysOf = (k) => [k.key, k.mac, k.linux, k.win];
const bindings = PKG.contributes.keybindings;
const ran = (k) => (k.command === 'runCommands' ? k.args.commands.map((c) => (typeof c === 'string' ? c : c.command)) : [k.command]);

test('Cmd+Esc goes to the message box from an editor, the welcome page or an empty group, a list or a text box, and the terminal', () => {
  const focus = bindings.filter((k) => ran(k).includes('agentTower.chat.focusInput'));
  assert.ok(focus.every((k) => keysOf(k).join() === KEYS.join()), 'the same keys as the Claude Code panel');
  const whens = focus.map((k) => k.when);
  assert.deepEqual(whens, [
    'isWorkspaceTrusted && editorTextFocus && !agentTower.chat.otherChatLast',
    'isWorkspaceTrusted && !agentTower.chat.otherChatLast && (inWelcome || editorAreaFocus && activeEditorGroupEmpty)',
    'isWorkspaceTrusted && !agentTower.chat.otherChatLast && !editorFocus && !inChat && (listFocus || textInputFocus || inputBoxFocus)',
    'isWorkspaceTrusted && !agentTower.chat.otherChatLast && terminalFocus',
  ]);
  assert.equal(focus[0].args, 'editor', 'from an editor it says so, for the selection');
  assert.equal(focus[3].command, 'runCommands', 'from the terminal through runCommands, which the terminal does not keep for its shell');
});

test('Cmd+Esc goes back to the editor from a chat tab and from the chat sidebar', () => {
  const blur = bindings.filter((k) => k.command === 'agentTower.chat.blurInput');
  assert.ok(blur.every((k) => keysOf(k).join() === KEYS.join()));
  assert.deepEqual(blur.map((k) => k.when), [
    "isWorkspaceTrusted && activeCustomEditorId == 'agentTower.chat.chat' && !editorTextFocus && !sideBarFocus && !panelFocus && !auxiliaryBarFocus",
    "isWorkspaceTrusted && (focusedView == 'agentTower.chat.sidebar' || focusedView == 'agentTower.chat.sidebarSecondary' || agentTower.chat.sidebarFocus && !editorTextFocus && !terminalFocus)",
    /* As the Claude Code panel's blur, whose only condition is !editorTextFocus: wherever none of the focusInput keys
       is meant (no text editor, terminal, list, text box, welcome page or empty group), as in the sidebar's page. */
    'isWorkspaceTrusted && !agentTower.chat.otherChatLast && !editorTextFocus && !terminalFocus && !listFocus && !textInputFocus && !inputBoxFocus && !inWelcome && !activeEditorGroupEmpty',
  ]);
  /* VS Code sets no focusedView while the sidebar's page has the focus: the page says when it takes and loses it, and
     the host sets agentTower.chat.sidebarFocus for the sidebar's. */
  const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
  assert.match(PAGE, /window\.addEventListener\('blur', \(\) => api\.postMessage\(\{ type: 'pageBlurred' \}\)\);/);
  assert.match(INDEX, /if \(m && \(m\.type === 'pageFocused' \|\| m\.type === 'pageBlurred'\) && panel\.inSidebar === true\) sidebarFocus\(m\.type === 'pageFocused'\);/);
  assert.match(INDEX, /executeCommand\('setContext', `\$\{brand\.prefix\}\.sidebarFocus`, !!on\)/);
  /* VS Code takes the last matching binding: the sidebar's message box also matches the list / text box one, which would
     keep the focus in the sidebar, so the sidebar's way back comes after every binding that focuses the message box. */
  const side = bindings.indexOf(blur[1]);
  const lastFocus = Math.max(...bindings.map((k, i) => (keysOf(k).join() === KEYS.join() && ran(k).includes('agentTower.chat.focusInput') ? i : -1)));
  assert.ok(side > lastFocus, 'the sidebar binding wins over the focusInput ones');
});

test('Cmd+Shift+Esc opens a new conversation tab from anywhere, the terminal too, unless the Claude Code panel was in front last', () => {
  const fresh = bindings.filter((k) => ran(k).includes('agentTower.chat.newConversationFromPage') && k.key === 'cmd+shift+escape');
  assert.deepEqual(fresh.map((k) => k.when), [
    "isWorkspaceTrusted && (activeCustomEditorId == 'agentTower.chat.chat' || !agentTower.chat.otherChatLast)",
    'isWorkspaceTrusted && !agentTower.chat.otherChatLast && terminalFocus && !isMac',
  ]);
  /* As the Claude Code panel's Open in New Tab key, it sets agentTower.chat.preferredLocation to panel. */
  assert.deepEqual(fresh[1].args.commands, [{ command: 'agentTower.chat.newConversationFromPage', args: { where: 'tab', setsPreferredLocation: true } }]);
});

test("from an editor with lines selected, Cmd+Esc puts them in the message box as an @ reference before it focuses the box", () => {
  assert.match(INDEX, /vscode\.commands\.registerCommand\(`\$\{brand\.prefix\}\.focusInput`, \(from\) => \{\n\s*const ed = from === 'editor' \? vscode\.window\.activeTextEditor : null;\n\s*const ref = ed && ed\.document && ed\.document\.uri\.scheme === 'file' && ed\.selection && !ed\.selection\.isEmpty \? refOf\(ed\.document\.uri\.fsPath, ed\) : null;\n\s*return toFrontChat\(\(c\) => \{ if \(ref\) c\.compose\(\{ refs: \[ref\] \}\); c\.focusInput\(\); \}\);/);
});
