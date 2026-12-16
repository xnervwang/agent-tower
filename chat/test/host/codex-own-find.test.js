// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Ctrl+F in a Codex chat tab, which opens the page's Find in session bar in place of VS Code's find box as in
 * the other agents' tabs: the one key binding, Find in Conversation, and the 'find' the page gets. A page says nothing
 * of a find bar of its own and the extension keeps no context key for one: every page has the bar.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { findBarTab } = require('../../src/host/find-bar-tab');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');

test('Ctrl+F runs Find in Conversation in a Codex tab as in the other agents\' tabs', () => {
  /* Where the keyboard can be is find-bar-key.test.js's. */
  const keys = PKG.contributes.keybindings.filter((k) => k.command === 'agentTower.chat.findInConversation');
  assert.deepEqual(keys, [{ command: 'agentTower.chat.findInConversation', key: 'ctrl+f', mac: 'cmd+f',
    when: "isWorkspaceTrusted && activeCustomEditorId == 'agentTower.chat.chat' && agentTower.chat.findBarTabInFront && !editorTextFocus && !sideBarFocus && !panelFocus && !auxiliaryBarFocus" }]);
  assert.equal(findBarTab('th_1', [{ panel: {}, conversation: { id: 'th_1', engine: 'codex' } }]), true, 'a Codex tab in front sets the key the binding waits on');
  assert.equal(PKG.contributes.menus.commandPalette.find((m) => m.command === 'agentTower.chat.findInConversation').when, 'false', 'not in the Command Palette');
  assert.match(INDEX, /registerCommand\(`\$\{brand\.prefix\}\.findInConversation`, \(arg\) => \{ const c = pageMeant\(arg\); if \(c\) c\.pageKey\(\{ type: 'find' \}\); return !!c; \}\)/);
});

test('the page gets find, once it is ready; a page that says it has a find bar of its own is not listened to', () => {
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }),
    listModels: async () => [], respond: () => {}, now: () => 1000 });
  try {
    chat.pageKey({ type: 'find' });
    panel.fromPage({ type: 'ready' });
    assert.ok(panel.posted.some((m) => m.type === 'find'), 'a find asked before the page was ready waits for it');
    assert.doesNotThrow(() => panel.fromPage({ type: 'ownFind' }));
  } finally { panel.dispose(); }
  assert.doesNotMatch(PANEL, /ownFind|OwnFind/, 'the panel has no word for a find bar of the page\'s own');
  assert.doesNotMatch(INDEX, /codexOwnFind|onOwnFind/, 'nor the extension a context key for one');
});
